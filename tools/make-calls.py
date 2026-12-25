"""Make the scripted sample calls of Let Me Finish.

Voices are synthetic: Kokoro-82M (weights Apache 2.0), run with the kokoro-onnx package.
The caller and the bot are spoken line by line. Each line is laid whole on its own channel,
so no word is cut. Pauses are exact, because we choose where the next line starts.
A quiet room noise runs under each channel for the whole call, also in the pauses.

Model files: huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX, revision 1939ad2a8e416c0acfeecc08a694d14ef25f2231,
onnx/model_quantized.onnx (92 MB), voices/af_heart.bin, voices/am_michael.bin. The checksums are checked below.
Run it with the Python of a virtual environment that has kokoro-onnx (0.6.1 was used):
  python -X utf8 tools/make-calls.py --models DIR --work DIR
  --models  folder with model_quantized.onnx, af_heart.bin, am_michael.bin
  --work    folder for temporary files (WAV copies for the checks go there)
Writes data-calls.js (audio as base64 MP3) and tools/calls-timing.json (true times).
Needs ffmpeg with libmp3lame on the PATH.
"""
import argparse, base64, hashlib, json, os, subprocess, wave
import numpy as np

SEED = 20261225
SR = 24000            # Kokoro speaks at 24 kHz
OUT_SR = 48000        # the MP3 is 48 kHz: an uncorrected encoder delay (1105 samples) is then only 23 ms
KBPS = 64
SPEECH_DB = -24.0     # RMS of speech on each channel, dBFS
NOISE_DB = {'caller': -60.0, 'bot': -68.0}   # room noise, RMS, dBFS
EDGE_DB = 35.0        # speech = 10 ms level not more than 35 dB under the loud parts of the line
JOIN_MS = 200         # gaps shorter than this inside a line are not counted as gaps

SHA = {'model_quantized.onnx': 'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478',
       'af_heart.bin': 'd583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b',
       'am_michael.bin': '1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1'}
VOICE = {'caller': ('af_heart', 0.90), 'bot': ('am_michael', 0.95)}

# who, text given to the voice model, captions (one per sentence or part)
LINES = {
    'hello':    ('bot', 'Hello, this is the customer service line. How can I help you today?',
                 ['Hello, this is the customer service line.', 'How can I help you today?']),
    'number1':  ('caller', 'Hi. My customer number is...', ['Hi. My customer number is']),
    'number2':  ('caller', 'four one seven, two two nine. It is about my bill.',
                 ['four one seven, two two nine.', 'It is about my bill.']),
    'sorry1':   ('bot', 'Sorry, I did not catch that. Please say your customer number again, or say main menu.',
                 ['Sorry, I did not catch that.', 'Please say your customer number again, or say main menu.']),
    'bill':     ('bot', 'Thank you. Let me open your last bill.', ['Thank you. Let me open your last bill.']),
    'support':  ('bot', 'Hello, this is technical support. How can I help you?',
                 ['Hello, this is technical support.', 'How can I help you?']),
    'internet': ('caller', 'My internet is not working.', ['My internet is not working.']),
    'when':     ('bot', 'I am sorry to hear that. When did the problem start?',
                 ['I am sorry to hear that.', 'When did the problem start?']),
    'monday1':  ('caller', 'The problem started...', ['The problem started']),
    'monday2':  ('caller', 'on Monday evening, after the storm. The light on the box is red.',
                 ['on Monday evening, after the storm.', 'The light on the box is red.']),
    'sorry2':   ('bot', 'Sorry, I did not catch that. Please say that again.',
                 ['Sorry, I did not catch that.', 'Please say that again.']),
    'check':    ('bot', 'Thank you. I will check your line now.', ['Thank you. I will check your line now.']),
}

PAUSE = 2000   # the caller's pause in the middle of a sentence, ms


def hear(wait):
    """One call for the first screen. The bot waits `wait` ms, then speaks."""
    s = [('hello', None, 500, 'opening'), ('number1', 'hello', 800, None), ('number2', 'number1', PAUSE, None)]
    if wait < PAUSE:
        s.insert(2, ('sorry1', 'number1', wait, 'cutin'))
    else:
        s.append(('bill', 'number2', wait, 'normal'))
    return s


def sample(wait):
    """One call for the test screen: the same caller, three bots."""
    s = [('support', None, 500, 'opening'), ('internet', 'support', 800, None), ('when', 'internet', wait, 'normal'),
         ('monday1', 'when', 800, None), ('monday2', 'monday1', PAUSE, None)]
    if wait < PAUSE:
        s.insert(4, ('sorry2', 'monday1', wait, 'cutin'))
    s.append(('check', 'monday2', wait, 'normal'))
    return s


# id, title, screen, bot wait in ms, script, what the caller does in the pause
CALLS = [
    ('hear-hurried', 'The call', 'hear', 600, hear(600), '[looks for the letter]'),
    ('hear-patient', 'The same call with a bot that waits', 'hear', 3000, hear(3000), '[looks for the letter]'),
    ('sample-hurried', 'Hurried bot (0.6 s)', 'test', 600, sample(600), '[tries to remember]'),
    ('sample-middle', 'Middle bot (1.5 s)', 'test', 1500, sample(1500), '[tries to remember]'),
    ('sample-patient', 'Patient bot (3 s)', 'test', 3000, sample(3000), '[tries to remember]'),
]


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()


def level(x):
    """10 ms RMS level in dB, one value per ms, each value belongs to the middle of its window."""
    w, h = SR // 100, SR // 1000
    c = np.cumsum(np.r_[0.0, x.astype(np.float64) ** 2])
    i = np.arange(0, len(x) - w, h)
    return 10 * np.log10((c[i + w] - c[i]) / w + 1e-12)


def speech(x):
    """True speech parts of one clean line, in samples: [[start, end], ...]."""
    lv = level(x)
    on = np.where(lv > np.percentile(lv, 95) - EDGE_DB)[0]
    cut = np.where(np.diff(on) > JOIN_MS)[0]
    ms = zip([on[0], *on[cut + 1]], [*on[cut], on[-1]])
    return [[(int(a) + 5) * SR // 1000, (int(b) + 5) * SR // 1000] for a, b in ms]


def gaps(x, n):
    """The n longest quiet gaps inside a line (for the caption times), in samples."""
    lv = level(x)
    on = np.where(lv > np.percentile(lv, 95) - EDGE_DB)[0]
    g = sorted(((int(on[i + 1] - on[i]), i) for i in range(len(on) - 1)), reverse=True)[:n]
    return sorted([(int(on[i]) + 5) * SR // 1000, (int(on[i + 1]) + 5) * SR // 1000] for _, i in g)


def make_lines(models, work):
    from kokoro_onnx import Kokoro
    for f, want in SHA.items():
        if sha256(os.path.join(models, f)) != want:
            raise SystemExit('wrong checksum: ' + f)
    npz = os.path.join(work, 'voices.npz')
    np.savez(npz, **{v: np.fromfile(os.path.join(models, v + '.bin'), np.float32).reshape(-1, 1, 256) for v, _ in VOICE.values()})
    k = Kokoro(os.path.join(models, 'model_quantized.onnx'), npz)
    out = {}
    for name, (who, text, caps) in LINES.items():
        voice, speed = VOICE[who]
        x, sr = k.create(text, voice, speed=speed, trim=False)
        assert sr == SR
        x = np.asarray(x, np.float64)
        x -= x.mean()
        seg = speech(x)
        rms = np.sqrt(np.mean(np.concatenate([x[a:b] for a, b in seg]) ** 2))
        x *= 10 ** (SPEECH_DB / 20) / rms
        g = gaps(x, len(caps) - 1)
        starts, ends = [seg[0][0], *[b for _, b in g]], [*[a for a, _ in g], seg[-1][1]]
        out[name] = dict(who=who, x=x, seg=seg, caps=[[a, b, t] for a, b, t in zip(starts, ends, caps)])
        print(f'{name:9s} {len(x) / SR:5.2f} s, speech {[[round(a / SR, 3), round(b / SR, 3)] for a, b in seg]}, '
              f'peak {20 * np.log10(np.abs(x).max()):.1f} dBFS')
    return out


def room(n, db, rng):
    """Quiet room noise: random noise, softer towards high frequencies, no hum."""
    f = np.fft.rfft(rng.standard_normal(n))
    hz = np.fft.rfftfreq(n, 1 / SR)
    x = np.fft.irfft(f * (np.clip(hz, 1, None) / 60) / (1 + (hz / 60) ** 2) ** 0.75, n)
    return x * 10 ** (db / 20) / np.sqrt(np.mean(x ** 2))


def up2(x):
    """24 kHz to 48 kHz without any time shift."""
    f = np.fft.rfft(x)
    return np.fft.irfft(np.r_[f, np.zeros(len(x) + 1 - len(f))], 2 * len(x)) * 2


def ms(samples):
    return round(samples * 1000 / SR, 1)


def build(lines, wait, script, note, rng):
    at, placed = {}, []      # end of speech of each line; (name, offset)
    for name, after, gap, kind in script:
        ln = lines[name]
        start = gap * SR // 1000 + (at[after] if after else 0)
        off = start - ln['seg'][0][0]
        assert off >= 0
        at[name] = off + ln['seg'][-1][1]
        placed.append((name, off, kind, after, gap))
    n = max(max(at.values()) + SR, max(off + len(lines[p]['x']) for p, off, *_ in placed))
    ch = {w: room(n, NOISE_DB[w], rng) for w in ('caller', 'bot')}
    truth = {'caller': [], 'bot': []}
    caps, starts = [], []
    for name, off, kind, after, gap in placed:
        ln = lines[name]
        ch[ln['who']][off:off + len(ln['x'])] += ln['x']
        truth[ln['who']] += [[ms(a + off), ms(b + off)] for a, b in ln['seg']]
        caps += [dict(who=ln['who'], start=ms(a + off), end=ms(b + off), text=t) for a, b, t in ln['caps']]
        if kind:
            starts.append(dict(at=ms(off + ln['seg'][0][0]), kind=kind, silenceMs=None if kind == 'opening' else gap))
        if gap == PAUSE and ln['who'] == 'caller':
            caps.append(dict(who='caller', kind='pause', start=ms(at[after]), end=ms(off + ln['seg'][0][0]), text=note))
    for c in truth.values():
        c.sort()
    # silence of one second or more, when nobody speaks: for the transcript
    both = sorted(truth['caller'] + truth['bot'])
    end = both[0][1]
    for a, b in both[1:]:
        if a - end >= 1000:
            caps.append(dict(who='both', kind='silence', start=end, end=a, text=f'[silence, {(a - end) / 1000:g} seconds]'))
        end = max(end, b)
    caps.sort(key=lambda c: (c['start'], c.get('kind') is not None))
    return np.stack([ch['caller'], ch['bot']]), truth, starts, caps, n


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    p = argparse.ArgumentParser()
    p.add_argument('--models', required=True)
    p.add_argument('--work', required=True)
    a = p.parse_args()
    os.makedirs(a.work, exist_ok=True)
    lines, rng, calls = make_lines(a.models, a.work), np.random.default_rng(SEED), []
    for cid, title, screen, wait, script, note in CALLS:
        x, truth, starts, caps, n = build(lines, wait, script, note, rng)
        y = np.stack([up2(c) for c in x])
        peak, both = np.abs(y).max(), np.abs(y.sum(0)).max()
        if both >= 0.98:
            raise SystemExit(f'{cid}: the two voices together would clip ({both:.2f})')
        with wave.open(os.path.join(a.work, cid + '.wav'), 'wb') as w:
            w.setnchannels(2), w.setsampwidth(2), w.setframerate(OUT_SR)
            w.writeframes(np.round(y.T * 32767).astype('<i2').tobytes())
        mp3 = os.path.join(a.work, cid + '.mp3')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(OUT_SR), '-ac', '2', '-i', '-', '-map_metadata', '-1',
                        '-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'libmp3lame', '-b:a', f'{KBPS}k', '-joint_stereo', '0',
                        '-compression_level', '0', '-id3v2_version', '0', '-write_xing', '1', mp3],
                       input=y.T.astype('<f4').tobytes(), check=True)
        with open(mp3, 'rb') as f:
            data = f.read()
        calls.append(dict(id=cid, title=title, screen=screen, botWaitMs=wait, pauseMs=PAUSE, durationMs=round(n * 1000 / SR),
                          sampleRate=OUT_SR, channels=['caller', 'bot'], truth=truth, botStarts=starts, captions=caps,
                          mp3=base64.b64encode(data).decode()))
        print(f'{cid}: {n / SR:.1f} s, {len(data)} bytes, peak {20 * np.log10(peak):.1f} dBFS, both voices added {20 * np.log10(both):.1f} dBFS')
    info = dict(label='Scripted call, synthetic voices',
                made='Kokoro-82M v1.0 voice model (weights Apache 2.0), voices af_heart (caller) and am_michael (bot), tools/make-calls.py',
                times='All times are in ms from the start of the audio. truth = speech placed by the script, not measured from the recording.')
    doc = dict(info, calls=calls)
    js = os.path.join(root, 'data-calls.js')
    with open(js, 'w', encoding='utf-8', newline='\n') as f:
        f.write('/* Made by tools/make-calls.py. Do not edit by hand. Scripted calls, synthetic voices. */\n'
                "(typeof window === 'undefined' ? globalThis : window).LMF_CALLS = " + json.dumps(doc, ensure_ascii=False) + ';\n')
    slim = dict(info, settings=dict(seed=SEED, speechDbfs=SPEECH_DB, noiseDbfs=NOISE_DB, edgeDb=EDGE_DB, joinMs=JOIN_MS, kbps=KBPS, sampleRate=OUT_SR,
                                    voices={w: dict(voice=v, speed=s) for w, (v, s) in VOICE.items()}, modelSha256=SHA),
                calls=[{k: v for k, v in c.items() if k != 'mp3'} | dict(mp3Sha256=hashlib.sha256(base64.b64decode(c['mp3'])).hexdigest()) for c in calls])
    with open(os.path.join(root, 'tools', 'calls-timing.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(slim, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print('data-calls.js:', os.path.getsize(js), 'bytes')


if __name__ == '__main__':
    main()
