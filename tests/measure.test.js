/* The counting script on made-up lines with known answers, and the checksums that protocol.json fixed before the run. */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const S = require('../measure/score.js'), root = path.join(__dirname, '..');

test('nothing in the measurement was changed after the plan was fixed', () => {
  const P = JSON.parse(fs.readFileSync(path.join(root, 'measure/protocol.json'), 'utf8'));
  Object.entries(P.sha256).forEach(([f, want]) => assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root, f))).digest('hex'), want, f));
});
test('percentiles and the Wilson interval against known values', () => {
  assert.equal(S.median([5, 1, 3]), 3);
  assert.equal(S.median([4, 1, 3, 2]), 2.5);
  assert.equal(S.nearestRank(Array.from({ length: 20 }, (_, i) => i + 1), 95), 19);
  const w = S.wilson(8, 10);                                        // 0.4902 to 0.9433
  assert.ok(Math.abs(w[0] - 0.4902) < 1e-4 && Math.abs(w[1] - 0.9433) < 1e-4, String(w));
  assert.deepEqual([S.median([]), S.nearestRank([], 95), S.wilson(0, 0)], [null, null, null]);
});
test('four made-up calls: found, missed by design, wrong on a control, refused', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmf-')), put = (f, rows) => fs.writeFileSync(path.join(dir, f), rows.map(r => JSON.stringify(r)).join('\n') + '\n');
  const call = (id, kind, pauseMs, talks) => ({ id, lang: 'xx', kind, waitMs: 500, pauseMs, bot: 'keeps', truth: { callerStopsMs: 1000, callerGoesOnMs: 1000 + pauseMs, botStartMs: 1500, botTalksWhenCallerGoesOn: talks } });
  const ok = { verdict: 'ok' }, line = (id, version, kind, silenceMs, refuse, common) => ({ id, version, quality: { caller: refuse ? { verdict: 'refuse' } : ok, bot: ok }, events: [{ botStart: 1510, kind, silenceMs }], pauses: [], common: common || [] });
  put('calls.jsonl', [call('a', 'cutin', 2000, true), call('b', 'cutin', 4000, false), call('c', 'control', 2000, null), call('d', 'cutin', 2000, true)]);
  const mine = v => [line('a', v, 'cutin', 540, false, [{ blamed: 'caller' }]), line('b', v, 'normal', 480), line('c', v, 'over', 0), line('d', v, 'cutin', 500, true)];
  put('ours.jsonl', [{ head: true }, ...mine('clean'), ...mine('phone')]);
  const no = { events: [] }, hit = { events: [{ type: 'talk_over', caller_start: 3.01 }] };
  put('deepeval.jsonl', [{ head: true }, { id: 'a', version: 'clean', agent: no, user: hit }, { id: 'b', version: 'clean', agent: no, user: no }, { id: 'c', version: 'clean', agent: no, user: no }, { id: 'd', version: 'clean', agent: no, user: no }]);
  const s = S.score(dir), b = s.partB.clean;
  fs.rmSync(dir, { recursive: true });
  assert.deepEqual([b.tp, b.fp, b.cutins, b.refused, b.precision], [1, 1, 3, 1, 0.5]);
  assert.deepEqual([b.recall, b.recallJudged, b.reachable.found, b.reachable.n], [1 / 3, 1 / 2, 1, 2]);
  assert.deepEqual([b.silence.n, b.silence.medianAbs, b.silence.maxAbs], [3, 40, 500], 'errors 40, -20 and -500; the refused call is left out');
  assert.equal(s.pass, false);
  assert.deepEqual([s.partA.clean.deepeval.cutins.caller, s.partA.clean.deepeval.cutins.nobody, s.partA.clean.deepeval.misplaced, s.partA.clean.reading.sameAsPackage], [1, 2, 0, 4]);
});
