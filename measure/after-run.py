"""Two looks after the run. They are not part of the plan, they change no result, and nothing was tuned with them.

1. fill: how uneven is the quiet sound that build-calls.py put into each pause? One line per clip: the loudest 20 ms minus the middle one, in dB.
   Reason: our rule gave six wrong alarms, all in English clips.
2. midspeech: does Smart Turn say 'finished' when the sound stops in the middle of speech? The first 12 left-out clips of each language
   (all of them if there are fewer), cut in the middle of the longest speech part, and at the end of speech plus 200 ms. As recorded.

  python -I -X utf8 measure/after-run.py --fleurs DIR --smartturn DIR --out measure/raw/after-run.jsonl
"""
import argparse, importlib.util, json, os
import numpy as np
import onnxruntime as ort

HERE = os.path.dirname(os.path.abspath(__file__))


def load(name, path):
    s = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(s); s.loader.exec_module(m)
    return m


p = argparse.ArgumentParser()
p.add_argument('--fleurs', required=True); p.add_argument('--smartturn', required=True); p.add_argument('--out', required=True)
a = p.parse_args()
b, f = load('build', os.path.join(HERE, 'build-calls.py')), load('feat', os.path.join(a.smartturn, '_whisper_features.py'))
SR, rows = b.SR, []
with open(os.path.join(HERE, 'clips.json'), encoding='utf-8') as h:
    langs = json.load(h)['languages']
with open(os.path.join(HERE, 'raw', 'calls.jsonl'), encoding='utf-8') as h:
    calls = [json.loads(l) for l in h]
sound = lambda lang, name: np.asarray(b.choose.read_wav(os.path.join(a.fleurs, lang, 'wav', name))[0], np.float64)
kept = {c['file']: c for l in langs for c in langs[l]['clips']}
for r in calls:
    if r['kind'] == 'cutin':
        x, (s, e) = sound(r['lang'], r['clip']), (round(t * SR) for t in kept[r['clip']]['pause'])
        i, j = b.quiet_place(x, s, e)
        v = [b.db(b.rms(x[k:k + 320])) for k in range(i, j - 319, 320)]
        rows.append(dict(look='fill', id=r['id'][:-6], stretchMs=round((j - i) * 1000 / SR), loudestMinusMiddleDb=round(max(v) - float(np.median(v)), 1)))
o = ort.SessionOptions(); o.inter_op_num_threads = 1; o.intra_op_num_threads = 2
model = ort.InferenceSession(os.path.join(a.smartturn, 'smart-turn-v3.2-cpu.onnx'), o, providers=['CPUExecutionProvider'])


def finished(x):
    x = x[-8 * SR:].astype(np.float32)
    return round(float(model.run(None, {'input_features': f.compute_whisper_log_mel_features(np.pad(x, (8 * SR - len(x), 0)))[None]})[0].reshape(-1)[0]), 4)


for l in langs:
    for c in langs[l]['others'][:12]:
        s, e = max(c['speech'], key=lambda t: t[1] - t[0])
        x = sound(l, c['file'])
        rows.append(dict(look='midspeech', lang=l, clip=c['file'], middle=finished(x[:round((s + e) / 2 * SR)]), end=finished(x[:round((c['speech'][-1][1] + 0.2) * SR)])))
with open(a.out, 'w', encoding='utf-8', newline='\n') as h:
    h.writelines(json.dumps(r) + '\n' for r in rows)
print(len(rows), 'lines')
