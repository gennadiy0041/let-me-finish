"""Choose the FLEURS clips for the measurement, by the rule of the product spec, section 8.

Rule:
  1. Take the clips in the order of the archive.
  2. One clip per sentence: only the first clip of each sentence is looked at.
  3. Silero VAD (v6.2.1, 16 kHz, default settings: threshold 0.5 / 0.35, speech 250 ms or longer,
     silence 100 ms or longer) finds the speech parts. Its last step, which adds 30 ms to each side of
     every part for listening, is switched off, so that 200 ms means 200 ms.
  4. Speech span = start of the first part to end of the last part. Keep the clip if it has an inner pause
     (gap between two parts) of 200 ms or more that lies completely between 20 and 90 percent of the span,
     with 1 s or more of speech before it and 1 s or more after it.
  5. If more than one pause fits, take the longest.
Every clip that is left out is counted with the first reason that applies.
Change made on 26 December 2026, before any measurement: the first try on the first 20 MB per language kept
the 30 ms on each side. That made the 200 ms rule a 260 ms rule and kept 69 of 184 clips.

Needs numpy and onnxruntime.
  python -I -X utf8 measure/choose-clips.py --fleurs DIR --model silero_vad.onnx --out measure/clips.json
"""
import argparse, csv, hashlib, json, os, re
import numpy as np
import onnxruntime as ort

LANGS = ['en_us', 'de_de', 'fr_fr', 'es_419', 'pl_pl']
SHA = '1a153a22f4509e292a94e67d6f9b85e8deb25b4988682b7e174c65279d8788e3'    # silero_vad.onnx, tag v6.2.1
SR, WIN = 16000, 512
MIN_PAUSE, FROM, TO, MIN_SPEECH = 0.2, 0.20, 0.90, 1.0


def read_wav(path):
    """Plain WAV files only: 16-bit or 32-bit float. Returns samples and sample rate."""
    with open(path, 'rb') as f:
        b = f.read()
    if b[:4] != b'RIFF' or b[8:12] != b'WAVE':
        raise ValueError('not a WAV file: ' + path)
    i, fmt = 12, None
    while i + 8 <= len(b):
        n = int.from_bytes(b[i + 4:i + 8], 'little')
        if b[i:i + 4] == b'fmt ':
            fmt = [int.from_bytes(b[i + 8 + k:i + 8 + k + z], 'little') for k, z in ((0, 2), (2, 2), (4, 4), (14, 2))]
        elif b[i:i + 4] == b'data':
            code, ch, sr, bits = fmt
            raw = b[i + 8:i + 8 + n]
            if (code, bits) == (3, 32):
                x = np.frombuffer(raw, '<f4')
            elif (code, bits) == (1, 16):
                x = np.frombuffer(raw, '<i2').astype(np.float32) / 32768
            else:
                raise ValueError(f'WAV format {code}/{bits} is not supported')
            return (x if ch == 1 else x.reshape(-1, ch)), sr
        i += 8 + n + n % 2
    raise ValueError('no sound in ' + path)


class Silero:
    """The official model file with the steps of get_speech_timestamps (Silero VAD, MIT), written for NumPy."""

    def __init__(self, path):
        with open(path, 'rb') as f:
            if hashlib.sha256(f.read()).hexdigest() != SHA:
                raise SystemExit('silero_vad.onnx: wrong checksum')
        o = ort.SessionOptions()
        o.inter_op_num_threads = o.intra_op_num_threads = 1
        self.s = ort.InferenceSession(path, o, providers=['CPUExecutionProvider'])

    def probs(self, x):
        x = np.r_[x, np.zeros(-len(x) % WIN, np.float32)].astype(np.float32)
        state, ctx, out = np.zeros((2, 1, 128), np.float32), np.zeros(64, np.float32), []
        for i in range(0, len(x), WIN):
            p, state = self.s.run(None, {'input': np.r_[ctx, x[i:i + WIN]][None], 'state': state, 'sr': np.array(SR, np.int64)})
            ctx = x[i + WIN - 64:i + WIN]
            out.append(float(p.reshape(-1)[0]))
        return out

    def speech(self, x):
        n, segs, start, tmp = len(x), [], None, 0
        for i, p in enumerate(self.probs(x)):
            t = WIN * i
            if p >= 0.5:
                tmp = 0
                if start is None:
                    start = t
                    continue
            if p < 0.35 and start is not None:      # 0.5 - 0.15
                tmp = tmp or t
                if t - tmp >= 0.1 * SR:
                    if tmp - start > 0.25 * SR:
                        segs.append([start, tmp])
                    start, tmp = None, 0
        if start is not None and n - start > 0.25 * SR:
            segs.append([start, n])
        return [[a / SR, b / SR] for a, b in segs]


def judge(seg):
    """Returns (reason or None, pause or None)."""
    if not seg:
        return 'no speech found', None
    a, z = seg[0][0], seg[-1][1]
    fit, why = [], 'no inner pause of 200 ms or more'
    for i in range(1, len(seg)):
        p, q = seg[i - 1][1], seg[i][0]
        if q - p < MIN_PAUSE - 1e-9:
            continue
        before, after = sum(s[1] - s[0] for s in seg[:i]), sum(s[1] - s[0] for s in seg[i:])
        if p < a + FROM * (z - a) or q > a + TO * (z - a):
            why = 'pause only outside 20 to 90 percent' if why.startswith('no inner') else why
        elif before < MIN_SPEECH or after < MIN_SPEECH:
            why = 'less than 1 s of speech before or after the pause'
        else:
            fit.append([p, q])
    return (None, max(fit, key=lambda f: f[1] - f[0])) if fit else (why, None)


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--fleurs', required=True)
    p.add_argument('--model', required=True)
    p.add_argument('--out', required=True)
    a = p.parse_args()
    vad, doc = Silero(a.model), {}
    for lang in LANGS:
        d = os.path.join(a.fleurs, lang)
        with open(os.path.join(d, 'order.json'), encoding='utf-8') as f:
            src = json.load(f)
        with open(os.path.join(d, 'test.tsv'), encoding='utf-8', newline='') as f:
            meta = {r[1]: dict(sentence=int(r[0]), gender=r[6]) for r in csv.reader(f, delimiter='\t', quoting=csv.QUOTE_NONE)}
        seen, kept, left, why = set(), [], [], {}
        for name in src['order']:
            m = meta.get(name)
            row = dict(file=name, sentence=m and m['sentence'], gender=m and m['gender'])
            x, sr = read_wav(os.path.join(d, 'wav', name))
            row['seconds'] = round(len(x) / sr, 3)
            reason, pause = None, None
            if m is None:
                reason = 'not in the text list'
            elif sr != SR or x.ndim != 1:
                reason = 'wrong audio format'
            elif not np.isfinite(x).all():
                reason = 'broken audio'
            else:
                seg = vad.speech(x)
                row['speech'] = [[round(s, 3), round(e, 3)] for s, e in seg]
                if m['sentence'] in seen:
                    reason = 'same sentence as an earlier clip'
                else:
                    seen.add(m['sentence'])
                    reason, pause = judge(seg)
            if reason:
                why[reason] = why.get(reason, 0) + 1
                left.append(dict(row, leftOut=reason))
            else:
                kept.append(dict(row, pause=[round(t, 3) for t in pause]))
        doc[lang] = dict(bytesRead=src['bytesRead'], archiveEnd=src['end'], clipsLookedAt=len(src['order']), kept=len(kept), leftOut=len(left), reasons=why, clips=kept, others=left)
        ln = sorted(c['pause'][1] - c['pause'][0] for c in kept)
        print(f"{lang}: looked at {len(src['order'])}, kept {len(kept)}, left out {len(left)} {why}, median pause {ln[len(ln) // 2] if ln else 0:.2f} s, "
              f"kept women/men {sum(c['gender'] == 'FEMALE' for c in kept)}/{sum(c['gender'] == 'MALE' for c in kept)}")
    out = dict(source='google/fleurs, test split, CC BY 4.0', revision=src['revision'], detector='Silero VAD v6.2.1 (MIT), default settings, speech_pad_ms 0', modelSha256=SHA,
               rule=dict(minPauseS=MIN_PAUSE, pauseBetweenShareOfSpeech=[FROM, TO], minSpeechEachSideS=MIN_SPEECH, onePerSentence=True, order='archive order', pauseUsed='longest that fits'),
               times='Seconds from the start of the clip, in steps of 32 ms (the window of the detector).', languages=doc)
    text = json.dumps(out, ensure_ascii=False, indent=1)
    text = re.sub(r'\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]', r'[\1, \2]', text)
    with open(a.out, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text + '\n')


if __name__ == '__main__':
    main()
