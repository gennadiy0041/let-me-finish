"""Build the calls for parts A and B from real recorded speech (FLEURS), with the true times known.

For each of the 140 chosen clips: one cut-in call and one control call, in four versions of the sound.
Everything random comes from the seed. The sound stays outside the repository; raw/calls.jsonl keeps the true times
and the SHA-256 of every file. The steps and the reasons are in protocol.json.

  python -I -X utf8 measure/build-calls.py --fleurs DIR --sound DIR --out measure/raw/calls.jsonl [--dry]
"""
import argparse, hashlib, importlib.util, json, os, wave
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('choose', os.path.join(HERE, 'choose-clips.py'))
choose = importlib.util.module_from_spec(spec); spec.loader.exec_module(choose)

SEED, SR = 20261225, 16000
TIMES = [(w, p) for w in (500, 600) for p in (1000, 1500, 2000, 3000, 4000)] + [(1500, p) for p in (2000, 3000, 4000)] + [(3000, 4000)]
CELLS = [(w, p, b) for b in ('keeps', 'stops') for w, p in TIMES]                 # 28
KEEP_MS, STOP_AFTER_MS = 3000, 800
LEAD_S, EDGE_S, END_S, FADE = 0.5, 0.3, 1.0, 160                                   # FADE: 10 ms in samples
LEVEL_DB = -26.0                                                                   # speech level of both voices
VERSIONS = ('clean', 'phone', 'phone-20db', 'phone-10db')


def rms(x): return float(np.sqrt(np.mean((x - x.mean()) ** 2) + 1e-20))
def db(v): return 20 * np.log10(v + 1e-10)


def join(parts):
    """Parts one after another, each overlapping the next by 10 ms with a fade that keeps the loudness of noise."""
    out, f = parts[0].copy(), np.arange(FADE) / FADE
    for q in parts[1:]:
        out[-FADE:] = out[-FADE:] * np.sqrt(1 - f) + q[:FADE] * np.sqrt(f)
        out = np.r_[out, q[FADE:]]
    return out


def quiet_place(x, a, b):
    """The quietest stretch of the pause between samples a and b: 120 ms shorter than the pause, but 100 to 300 ms long."""
    n = min(max(b - a - 12 * SR // 100, SR // 10), 3 * SR // 10)
    i = min(range(a, b - n + 1, SR // 100), key=lambda i: rms(x[i:i + n]))
    return i, i + n


def quiet_sound(pool, n, rng):
    """n samples of the clip's own quiet sound: long pieces (two thirds of the pool) from random places, joined with 10 ms fades."""
    k, parts, have = len(pool) * 2 // 3, [], 0
    while have < n + FADE:
        i = int(rng.integers(0, len(pool) - k + 1))
        parts.append(pool[i:i + k]); have += k - FADE
    return join(parts)[:n]


def caller_channel(clip, pause_ms, x, rng):
    """The clip with its chosen pause made exactly pause_ms long. Returns the sound without an end, the quiet pool, and the speech parts in samples."""
    seg = [[round(t * SR) for t in s] for s in clip['speech']]
    p, q = (round(t * SR) for t in clip['pause'])
    x = x * 10 ** ((LEVEL_DB - db(rms(np.concatenate([x[a:b] for a, b in seg])))) / 20)
    i, j = quiet_place(x, p, q)
    pool, m, extra = x[i:j], (i + j) // 2, pause_ms * SR // 1000 - (q - p)
    first, last = max(0, seg[0][0] - int(EDGE_S * SR)), min(len(x), seg[-1][1] + int(EDGE_S * SR))
    if extra >= 2 * FADE:
        body = join([x[first:m + FADE], quiet_sound(pool, extra, rng), x[m - FADE:last]])
    elif extra < 0:
        a = m + extra // 2
        body = join([x[first:a + FADE], x[a - extra:last]])
    else:
        raise ValueError('the pause needs less than 20 ms more: ' + clip['file'])
    lead = int(LEAD_S * SR)
    out = join([quiet_sound(pool, lead + FADE, rng), body])
    shift = lambda t: t - first + lead + (extra if t >= q else 0)
    parts = [[shift(a), shift(b)] for a, b in seg]
    assert shift(q) - shift(p) == pause_ms * SR // 1000
    return out, pool, parts, shift(p), shift(q)


def bot_piece(clip, need):
    """First place in a clip where a speech part starts, gaps stay at 0.4 s or less, and the cut falls inside speech."""
    s = clip['speech']
    for i in range(len(s)):
        end = s[i][0] + need
        for j in range(i, len(s)):
            if j > i and s[j][0] - s[j - 1][1] > 0.4:
                break
            if s[j][0] + 0.1 <= end <= s[j][1] - 0.1:
                return s[i][0]
    return None


ALAW = np.array(sorted((lambda t, g: t + 8 if g == 0 else (t + 0x108) << (g - 1))((a & 15) << 4, a >> 4) for a in range(128)))
ALAW = np.r_[-ALAW[::-1], ALAW]                                                    # the 256 values of G.711 A-law


def phone(x, noise=None):
    """16 kHz to 8 kHz (low-pass at 3.6 kHz), noise if asked, then G.711 A-law."""
    t = np.arange(-100, 101)
    h = np.sinc(2 * 3600 / SR * t) * np.kaiser(201, 8.0); h /= h.sum()
    y = np.convolve(x, h, 'same')[::2]
    if noise is not None:
        y = y + noise[:len(y)]
    v = np.clip(y * 32768, -32768, 32767)
    return ALAW[np.searchsorted((ALAW[1:] + ALAW[:-1]) / 2, v)] / 32768


def save(path, left, right, sr):
    pcm = np.clip(np.rint(np.stack([left, right], 1) * 32768), -32768, 32767).astype('<i2').tobytes()
    with wave.open(path, 'wb') as f:
        f.setnchannels(2); f.setsampwidth(2); f.setframerate(sr); f.writeframes(pcm)
    with open(path, 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--fleurs', required=True); p.add_argument('--sound', required=True); p.add_argument('--out', required=True)
    p.add_argument('--dry', action='store_true', help='five clips that are not part of the measurement')
    a = p.parse_args()
    with open(os.path.join(HERE, 'clips.json'), encoding='utf-8') as f:
        langs = json.load(f)['languages']
    every = [dict(c, lang=l) for l in langs for c in langs[l]['clips'] + langs[l]['others']]
    sound = lambda c: np.asarray(choose.read_wav(os.path.join(a.fleurs, c['lang'], 'wav', c['file']))[0], np.float64)
    work = []
    if a.dry:
        for c in [c for c in every if c.get('leftOut', '').startswith('pause only')]:
            gaps = [[s[1], t[0]] for s, t in zip(c['speech'], c['speech'][1:])]
            work.append((dict(c, pause=max(gaps, key=lambda g: g[1] - g[0])), CELLS[(0, 9, 13, 20, 27, 5, 23)[len(work)]]))
        work = work[1:3] + work[4:]
    else:
        for k, l in enumerate(langs):
            order = np.random.default_rng([SEED, k]).permutation(len(langs[l]['clips']))
            work += [(dict(langs[l]['clips'][int(order[i])], lang=l), CELLS[i]) for i in range(len(CELLS))]
    for v in VERSIONS:
        os.makedirs(os.path.join(a.sound, v), exist_ok=True)
    used, lines = {}, []
    for n, (clip, (wait, pause, stop)) in enumerate(work):
        rng = np.random.default_rng([SEED, 1000 + n])
        length = KEEP_MS if stop == 'keeps' else pause - wait + STOP_AFTER_MS
        # another speaker: the other gender, the same language if it has such a clip, the clip used least so far
        other = [c for c in every if c['gender'] != clip['gender'] and bot_piece(c, length / 1000) is not None]
        near = [c for c in other if c['lang'] == clip['lang']] or other
        least = min(used.get(c['file'], 0) for c in near)
        near = [c for c in near if used.get(c['file'], 0) == least]
        bot = near[int(rng.integers(len(near)))]
        used[bot['file']] = least + 1
        y, s0 = sound(bot), round(bot_piece(bot, length / 1000) * SR)
        y = y * 10 ** ((LEVEL_DB - db(rms(np.concatenate([y[round(s * SR):round(e * SR)] for s, e in bot['speech']])))) / 20)
        piece = y[s0:s0 + length * SR // 1000].copy()
        ramp = np.linspace(0, 1, SR // 200); piece[:len(ramp)] *= ramp; piece[-len(ramp):] *= ramp[::-1]
        caller, pool, parts, stop_at, on_at = caller_channel(clip, pause, sound(clip), rng)
        for kind in ('cutin', 'control'):
            r2 = np.random.default_rng([SEED, 2000 + n, kind == 'control'])
            B = (stop_at if kind == 'cutin' else parts[-1][1]) + wait * SR // 1000
            total = max(parts[-1][1], B + len(piece)) + int(END_S * SR)
            total += total % 2
            left = join([caller, quiet_sound(pool, max(FADE, total - len(caller) + FADE), r2)])[:total]
            right = np.zeros(total); right[B:B + len(piece)] = piece
            speech8 = np.concatenate([phone(left)[s // 2:e // 2] for s, e in parts])
            white = r2.standard_normal(total // 2)
            ms = lambda t: round(t * 1000 / SR, 1)
            row = dict(id=f"{clip['lang']}-{n % len(CELLS):02d}-{kind}", lang=clip['lang'], kind=kind, waitMs=wait, pauseMs=pause, bot=stop,
                       clip=clip['file'], gender=clip['gender'], naturalPauseMs=round((clip['pause'][1] - clip['pause'][0]) * 1000),
                       botClip=bot['file'], botLang=bot['lang'], botGender=bot['gender'],
                       truth=dict(callerStopsMs=ms(stop_at), callerGoesOnMs=ms(on_at), callerEndsMs=ms(parts[-1][1]), botStartMs=ms(B), botEndMs=ms(B + len(piece)),
                                  botTalksWhenCallerGoesOn=(B + len(piece) > on_at) if kind == 'cutin' else None, caller=[[ms(s), ms(e)] for s, e in parts]),
                       fillDb=round(db(rms(left[stop_at + SR // 5:on_at - SR // 5])), 1), poolDb=round(db(rms(pool)), 1), peakDb=round(db(np.abs(left).max()), 1), sha256={})
            for v in VERSIONS:
                path = os.path.join(a.sound, v, row['id'] + '.wav')
                if v == 'clean':
                    row['sha256'][v] = save(path, left, right, SR)
                else:
                    snr = None if v == 'phone' else int(v[6:8])
                    row['sha256'][v] = save(path, phone(left, None if snr is None else white * rms(speech8) * 10 ** (-snr / 20)), phone(right), SR // 2)
            lines.append(row)
    with open(a.out, 'w', encoding='utf-8', newline='\n') as f:
        f.writelines(json.dumps(r, ensure_ascii=False) + '\n' for r in lines)
    print(len(lines), 'calls,', len(used), 'bot clips, used at most', max(used.values()), 'times')


if __name__ == '__main__':
    main()
