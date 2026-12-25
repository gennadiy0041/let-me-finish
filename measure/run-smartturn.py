"""Part C: ask the open Smart Turn v3.2 model if a turn is finished, at a pause inside a sentence and at the real end.

The model hears the recording from its start up to the chosen pause plus 200 ms, and up to the end of speech plus 200 ms.
Nothing is cut out or glued. Two versions: as recorded (16 kHz), and phone sound (level set to -26 dBFS, 8 kHz, G.711 A-law, back to 16 kHz).
Preparation as in Pipecat's local_smart_turn_v3.py: the last 8 s, zeros in front if it is shorter, Pipecat's own feature file.

  python -I -X utf8 measure/run-smartturn.py --fleurs DIR --smartturn DIR --out measure/raw/smartturn.jsonl [--dry]
"""
import argparse, datetime, hashlib, importlib.util, json, os, platform
import numpy as np
import onnxruntime as ort

HERE = os.path.dirname(os.path.abspath(__file__))
SHA = {'smart-turn-v3.2-cpu.onnx': '2bb026316b14a660486a75b1733cd3fbab8c2fd0314dc9af7be49f8cca967e4f',
       '_whisper_features.py': '139b047d10dee42ad5b4894489012e515a882d8f5e2bffe8ad27b30728fc9968'}    # Pipecat commit 7d96b511
AFTER, SR = 0.2, 16000


def load(name, path):
    s = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(s); s.loader.exec_module(m)
    return m


def sha(path):
    with open(path, 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--fleurs', required=True); p.add_argument('--smartturn', required=True); p.add_argument('--out', required=True); p.add_argument('--dry', action='store_true')
    a = p.parse_args()
    for n, s in SHA.items():
        assert sha(os.path.join(a.smartturn, n)) == s, 'wrong checksum: ' + n
    build, feat = load('build', os.path.join(HERE, 'build-calls.py')), load('feat', os.path.join(a.smartturn, '_whisper_features.py'))
    o = ort.SessionOptions(); o.inter_op_num_threads = 1; o.intra_op_num_threads = 2
    s = ort.InferenceSession(os.path.join(a.smartturn, 'smart-turn-v3.2-cpu.onnx'), o, providers=['CPUExecutionProvider'])

    def finished(x):
        x = x[-8 * SR:].astype(np.float32)
        x = np.pad(x, (8 * SR - len(x), 0))
        return float(s.run(None, {'input_features': feat.compute_whisper_log_mel_features(x, do_normalize=True)[None]})[0].reshape(-1)[0])

    def by_phone(x, speech):
        x = x * 10 ** ((build.LEVEL_DB - build.db(build.rms(np.concatenate([x[round(b * SR):round(e * SR)] for b, e in speech])))) / 20)
        y, t = build.phone(x), np.arange(-100, 101)
        up = np.zeros(2 * len(y)); up[::2] = y
        h = np.sinc(2 * 3600 / SR * t) * np.kaiser(201, 8.0)
        return np.convolve(up, 2 * h / h.sum(), 'same')

    with open(os.path.join(HERE, 'clips.json'), encoding='utf-8') as f:
        langs = json.load(f)['languages']
    clips = [dict(c, lang=l) for l in langs for c in langs[l]['clips']]
    if a.dry:
        clips = [dict(c, lang=l, pause=max(([q[1], r[0]] for q, r in zip(c['speech'], c['speech'][1:])), key=lambda g: g[1] - g[0])) for l in langs for c in langs[l]['others'] if c['leftOut'].startswith('pause only')][1:6]
    rows = [dict(head=True, date=datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'), model='smart-turn-v3.2-cpu.onnx', modelSha256=SHA['smart-turn-v3.2-cpu.onnx'],
                 featuresSha256=SHA['_whisper_features.py'], python=platform.python_version(), numpy=np.__version__, onnxruntime=ort.__version__, scriptSha256=sha(os.path.abspath(__file__)))]
    for c in clips:
        x = np.asarray(build.choose.read_wav(os.path.join(a.fleurs, c['lang'], 'wav', c['file']))[0], np.float64)
        for version in ('recorded', 'phone'):
            for at, t in (('pause', c['pause'][0]), ('end', c['speech'][-1][1])):
                y = x[:round((t + AFTER) * SR)]
                rows.append(dict(lang=c['lang'], clip=c['file'], version=version, at=at, atS=t, heardS=round(len(y) / SR, 3), quietAfterMs=round(len(y) / SR * 1000 - t * 1000),
                                 finished=round(finished(by_phone(y, [q for q in c['speech'] if q[1] <= t + 1e-6]) if version == 'phone' else y), 4)))
    with open(a.out, 'w', encoding='utf-8', newline='\n') as f:
        f.writelines(json.dumps(r) + '\n' for r in rows)
    print(len(rows) - 1, 'lines')


if __name__ == '__main__':
    main()
