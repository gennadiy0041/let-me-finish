"""Check the sample calls in data-calls.js by numbers. Writes tools/calls-check.json.

  python -X utf8 tools/check-calls.py --work DIR --whisper MODEL_DIR
  --work     the folder that make-calls.py used (it holds the WAV copies)
  --whisper  a local faster-whisper model folder; leave it out to skip the transcripts
Needs numpy, scipy, playwright with Microsoft Edge, ffmpeg and (for transcripts) faster-whisper.
Nothing is loaded from the network: the page is a local file and all requests to other places are blocked.
"""
import argparse, base64, json, os, re, subprocess
import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RATES = (48000, 44100, 24000)      # sample rates a visitor's audio device may use
DIGIT = dict(zip('0123456789', 'zero one two three four five six seven eight nine'.split()))

PAGE = """async ({mp3, wav, rate}) => {
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
  const pack = b => [0, 1].map(k => { const u = new Uint8Array(b.getChannelData(k).buffer.slice(0)); let s = '';
    for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
  const ctx = new OfflineAudioContext(2, 1, rate);
  const a = await ctx.decodeAudioData(bytes(mp3)), b = await ctx.decodeAudioData(bytes(wav));
  const r = LMF.analyse(a.getChannelData(0), a.getChannelData(1), a.sampleRate);
  return {rate: a.sampleRate, channels: a.numberOfChannels, mp3: pack(a), wav: pack(b), result: r,
          common: LMFCommon.judge(r.caller, r.bot)};
}"""


def shift_ms(x, ref, sr):
    """How many ms x is later than ref (cross-correlation, up to 100 ms either way)."""
    m, n = sr // 10, min(len(x), len(ref))
    x, ref = x[:n], ref[:n]
    size = 1 << (2 * n - 1).bit_length()
    c = np.fft.irfft(np.fft.rfft(x, size) * np.conj(np.fft.rfft(ref, size)), size)
    c = np.r_[c[-m:], c[:m + 1]]
    return (int(np.argmax(c)) - m) * 1000 / sr


def pitch(x, sr):
    """Median pitch in Hz of the voiced 40 ms frames."""
    x, sr, out = resample_poly(x, 1, sr // 8000), 8000, []
    for i in range(0, len(x) - 640, 160):
        f = x[i:i + 320] - x[i:i + 320].mean()
        g = x[i:i + 640] - x[i:i + 640].mean()
        if np.sqrt(np.mean(f ** 2)) < 0.02:
            continue
        lag = np.arange(20, 134)     # 60 to 400 Hz
        c = np.array([np.dot(f, g[k:k + 320]) / (np.linalg.norm(f) * np.linalg.norm(g[k:k + 320]) + 1e-9) for k in lag])
        if c.max() > 0.6:
            out.append(sr / lag[np.argmax(c > 0.9 * c.max())])
    return float(np.median(out))


def words(t):
    t = re.sub(r'\d', lambda m: ' ' + DIGIT[m.group()] + ' ', t.lower().replace("didn't", 'did not').replace("i'm", 'i am').replace("i'll", 'i will'))
    return re.findall(r"[a-z']+", t)


def edits(a, b):
    d = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        p, d[0] = d[0], i
        for j, y in enumerate(b, 1):
            p, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, p + (x != y))
    return d[-1]


def lufs(x, sr):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-', '-af', 'ebur128', '-f', 'null', '-'],
                       input=x.astype('<f4').tobytes(), capture_output=True)
    return float(re.findall(r'I:\s+(-?[\d.]+) LUFS', r.stderr.decode('utf-8', 'replace'))[-1])


def in_edge(doc, work, analyser):
    from playwright.sync_api import sync_playwright
    out = {}
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge')
        page = b.new_page()
        page.route('**/*', lambda r: r.abort())
        page.set_content('<!doctype html><title>check</title>')
        for f in analyser:
            page.add_script_tag(content=open(f, encoding='utf-8').read())
        for c in doc['calls']:
            wav = base64.b64encode(open(os.path.join(work, c['id'] + '.wav'), 'rb').read()).decode()
            for rate in RATES:
                r = page.evaluate(PAGE, dict(mp3=c['mp3'], wav=wav, rate=rate))
                for k in ('mp3', 'wav'):
                    r[k] = np.stack([np.frombuffer(base64.b64decode(s), '<f4').astype(float) for s in r[k]])
                out[c['id'], rate] = r
        ver = b.version
        b.close()
    return out, ver


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--work', required=True)
    p.add_argument('--whisper')
    a = p.parse_args()
    src = open(os.path.join(ROOT, 'data-calls.js'), encoding='utf-8').read()
    doc = json.loads(src[src.index('LMF_CALLS = ') + 12:].rstrip().rstrip(';'))
    scripts = [next(f for f in (os.path.join(ROOT, n), os.path.join(ROOT, 'ref', n)) if os.path.exists(f)) for n in ('analyser.js', 'commonrule.js')]
    edge, ver = in_edge(doc, a.work, scripts)
    model = None
    if a.whisper:
        from faster_whisper import WhisperModel
        model = WhisperModel(a.whisper, device='cpu', compute_type='int8', cpu_threads=4)
    rep, bad = [], []

    def need(ok, text):
        if not ok:
            bad.append(text)

    for c in doc['calls']:
        cid, e = c['id'], edge[c['id'], 48000]
        y, truth = e['mp3'], c['truth']
        row = dict(id=cid, durationMs=c['durationMs'], channels={})
        # 1. time shift made by the MP3 encoder and decoder
        row['shiftMsEdge'] = {str(r): [round(shift_ms(edge[cid, r]['mp3'][k], edge[cid, r]['wav'][k], r), 2) for k in (0, 1)] for r in RATES}
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-flags2', '+skip_manual', '-f', 'mp3', '-i', '-', '-f', 'f32le', '-'], input=base64.b64decode(c['mp3']), capture_output=True, check=True).stdout
        raw = np.frombuffer(raw, '<f4').astype(float).reshape(-1, 2).T
        row['shiftMsIfDelayIsNotRemoved'] = [round(shift_ms(raw[k], e['wav'][k], 48000), 2) for k in (0, 1)]
        worst = max(abs(v) for l in [*row['shiftMsEdge'].values(), row['shiftMsIfDelayIsNotRemoved']] for v in l)
        need(worst <= 30, f'{cid}: time shift {worst} ms')
        # 2. loudness, noise, clipping
        need(np.abs(y.sum(0)).max() < 1, f'{cid}: clipping when both voices are added')
        row['peakBothDbfs'] = round(20 * np.log10(np.abs(y.sum(0)).max()), 1)
        t = np.arange(y.shape[1]) / 48.0
        for k, who in enumerate(('caller', 'bot')):
            on, near = np.zeros(len(t), bool), np.zeros(len(t), bool)
            for s, z in truth[who]:
                on |= (t >= s) & (t < z)
                near |= (t >= s - 300) & (t < z + 300)
            x = y[k]
            need(np.abs(x).max() < 1, f'{cid} {who}: clipping')
            row['channels'][who] = dict(lufs=lufs(x, 48000), speechDbfs=round(10 * np.log10(np.mean(x[on] ** 2)), 1), noiseDbfs=round(10 * np.log10(np.mean(x[~near] ** 2)), 1),
                                        peakDbfs=round(20 * np.log10(np.abs(x).max()), 1), samplesAtFullScale=int((np.abs(x) >= 0.999).sum()), pitchHz=round(pitch(x[on], 48000)))
            # 3. words
            if model:
                lines = ' '.join(q['text'] for q in c['captions'] if q['who'] == who and 'kind' not in q)
                seg, _ = model.transcribe(resample_poly(x, 1, 3).astype(np.float32), language='en', beam_size=5, condition_on_previous_text=False)
                heard = ' '.join(s.text.strip() for s in seg)
                n = edits(words(lines), words(heard))
                row['channels'][who].update(script=lines, heard=heard, words=len(words(lines)), wordErrors=n)
                need(n == 0, f'{cid} {who}: {n} word errors: {heard}')
        # 4. our analyser on the decoded MP3, against the true times
        row['analyser'] = {}
        for r in RATES:
            res = edge[cid, r]['result']
            err = []
            need(len(res['events']) == len(c['botStarts']), f"{cid} at {r} Hz: {len(res['events'])} bot starts found, {len(c['botStarts'])} made")
            for ev, tr in zip(res['events'], c['botStarts']):
                need(ev['kind'] == tr['kind'], f"{cid} at {r} Hz: {ev['kind']} instead of {tr['kind']}")
                err.append(dict(kind=ev['kind'], startErrMs=round(ev['botStart'] - tr['at'], 1), silenceMs=ev['silenceMs'],
                                silenceErrMs=None if tr['silenceMs'] is None else round(ev['silenceMs'] - tr['silenceMs'], 1)))
            row['analyser'][str(r)] = dict(cutIns=sum(x['kind'] in ('cutin', 'over') for x in res['events']), quality=res['quality'], events=err,
                                           pausesMs=[round(x['ms']) for x in res['pauses']], commonRuleBlames=[x['blamed'] for x in edge[cid, r]['common']])
        rep.append(row)
        print(json.dumps(row, ensure_ascii=False))
    out = dict(checkedWith='Microsoft Edge ' + ver, analyser=[os.path.relpath(s, ROOT).replace('\\', '/') for s in scripts],
               notTested='Firefox and Safari are not on this computer.', transcripts=os.path.basename(os.path.dirname(os.path.dirname(a.whisper.rstrip('/\\')))) if a.whisper else 'skipped',
               dataCallsBytes=os.path.getsize(os.path.join(ROOT, 'data-calls.js')), problems=bad, calls=rep)
    with open(os.path.join(ROOT, 'tools', 'calls-check.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print('PROBLEMS:' if bad else 'NO PROBLEMS', *bad, sep='\n')
    raise SystemExit(bool(bad))


if __name__ == '__main__':
    main()
