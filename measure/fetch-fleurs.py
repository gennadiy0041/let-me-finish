"""Fetch the first part of a FLEURS test archive and unpack the clips that are complete.

Data: google/fleurs, test split, CC BY 4.0 (Conneau et al., 2022, "FLEURS: Few-shot Learning
Evaluation of Universal Representations of Speech"). No account is needed and none is used.
Only the first MB of each archive are read. Running it again with a larger number continues the file.
The clips stay outside the repository.

  python -I -X utf8 measure/fetch-fleurs.py --out DIR --mb 20 [--lang en_us ...]
"""
import argparse, json, os, re, tarfile, urllib.request

REV = '70bb2e84b976b7e960aa89f1c648e09c59f894dd'     # version of the data set
URL = 'https://huggingface.co/datasets/google/fleurs/resolve/' + REV + '/data/{}/'
LANGS = ['en_us', 'de_de', 'fr_fr', 'es_419', 'pl_pl']
TOTAL_CAP = 170_000_000                               # bytes for everything together, never more


def get(url, first=None, last=None):
    h = {'User-Agent': 'python'}
    if last is not None:
        h['Range'] = f'bytes={first}-{last}'
    r = urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=60)
    if last is not None and r.status != 206:
        raise SystemExit('the server ignored the byte range, stopped')
    return r


def used(out):
    return sum(os.path.getsize(os.path.join(out, l, f)) for l in LANGS for f in ('part.tar.gz', 'test.tsv') if os.path.exists(os.path.join(out, l, f)))


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--out', required=True)
    p.add_argument('--mb', type=float, required=True)
    p.add_argument('--lang', nargs='*', default=LANGS, choices=LANGS)
    a = p.parse_args()
    for lang in a.lang:
        d = os.path.join(a.out, lang)
        wav = os.path.join(d, 'wav')
        os.makedirs(wav, exist_ok=True)
        tsv, part = os.path.join(d, 'test.tsv'), os.path.join(d, 'part.tar.gz')
        if not os.path.exists(tsv):
            with open(tsv, 'wb') as f:
                f.write(get(URL.format(lang) + 'test.tsv').read())
        have = os.path.getsize(part) if os.path.exists(part) else 0
        want = min(int(a.mb * 1e6), have + max(0, TOTAL_CAP - used(a.out)))
        if want > have:
            with get(URL.format(lang) + 'audio/test.tar.gz', have, want - 1) as r, open(part, 'ab') as f:
                while b := r.read(1 << 16):
                    f.write(b)
        order, end = [], 'whole archive'
        try:
            with tarfile.open(part, 'r|gz') as t:
                for m in t:
                    name = os.path.basename(m.name)
                    if not m.isfile() or not re.fullmatch(r'\d+\.wav', name) or m.size > 20_000_000:
                        continue
                    data = t.extractfile(m).read()
                    if len(data) != m.size:
                        raise EOFError
                    with open(os.path.join(wav, name), 'wb') as f:
                        f.write(data)
                    order.append(name)
        except (tarfile.ReadError, EOFError, OSError) as e:
            end = 'stopped early'
        with open(os.path.join(d, 'order.json'), 'w', encoding='utf-8') as f:
            json.dump(dict(revision=REV, lang=lang, bytesRead=os.path.getsize(part), end=end, order=order), f, indent=1)
        print(lang, os.path.getsize(part), 'bytes,', len(order), 'complete clips,', end, '| all together', used(a.out))


if __name__ == '__main__':
    main()
