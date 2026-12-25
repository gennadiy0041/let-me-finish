'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), { spawnSync } = require('node:child_process');
const A = require('../analyser.js'), { maker } = require('./signals.js');
require('../data-calls.js');
const CALLS = globalThis.LMF_CALLS.calls, SR = 8000;

function call(caller, bot, ms, o) {
  const m = maker(7, SR);
  o = o || {};
  return A.analyse(m.channel(ms, caller, { noise: o.noise || 0.0003 }), m.channel(ms, bot, {}), SR);
}
const near = (a, b, d, text) => assert.ok(Math.abs(a - b) <= d, (text || '') + ' ' + a + ' is not within ' + d + ' of ' + b);

test('a cut-in on a pause: kind, start and silence', () => {
  const r = call([[2000, 4000], [6000, 8000]], [[300, 1300], [4600, 7000]], 10000);
  assert.deepEqual(r.events.map(e => e.kind), ['opening', 'cutin']);
  near(r.events[1].botStart, 4600, 30, 'start');
  near(r.events[1].silenceMs, 600, 40, 'silence');
  assert.equal(r.pauses.length, 1);
  near(r.pauses[0].ms, 2000, 40, 'pause');
});
test('a normal reply, and a bot that starts over the caller', () => {
  const r = call([[1000, 3000], [7000, 10000]], [[3600, 5500], [8500, 11500]], 13000);
  assert.deepEqual(r.events.map(e => e.kind), ['normal', 'over']);
  assert.equal(r.events[1].silenceMs, 0);
});
test('the bot asks again before the caller speaks', () => {
  const r = call([[1000, 2000], [11000, 12000]], [[2600, 4000], [7000, 8500]], 13000);
  assert.deepEqual(r.events.map(e => e.kind), ['normal', 'reprompt']);
});
test('a pause the bot does not touch gives no cut-in but is measured', () => {
  const r = call([[500, 2000], [4000, 5000]], [[8000, 9500]], 11000);
  assert.deepEqual(r.events.map(e => e.kind), ['normal']);
  near(r.pauses[0].ms, 2000, 40);
});
test('known weakness: the bot finishes before the caller goes on', () => {
  const r = call([[500, 2000], [6000, 7000]], [[2500, 4500]], 9000);
  assert.deepEqual(r.events.map(e => e.kind), ['normal']);
  assert.equal(r.pauses.length, 0);
});
test('a gap in which a bot turn ends is a change of turn, not a pause', () => {
  // cut in at 2.6 s, the caller says two more words and gives up, the bot ends at 6 s, the caller speaks again at 7 s
  const r = call([[1000, 2000], [4000, 4900], [7000, 8000]], [[2600, 6000]], 10000);
  assert.deepEqual(r.events.map(e => e.kind), ['cutin']);
  assert.equal(r.pauses.length, 1, 'only the pause before the cut-in');
});
test('short sounds of the caller during a long bot turn are not pauses', () => {
  const r = call([[500, 1500], [4000, 4300], [8000, 8300], [12000, 13000]], [[6000, 11000]], 15000);
  assert.ok(!r.pauses.some(p => p.at > 6000), JSON.stringify(r.pauses));
});

test('noise: warn between 12 and 20 dB, refuse below 12 dB', () => {
  const parts = [[500, 3000], [5000, 8000]], bot = [[3600, 4500]];
  const verdict = noise => call(parts, bot, 10000, { noise }).quality.caller;
  assert.equal(verdict(0.0003).verdict, 'ok');
  assert.equal(verdict(0.022).verdict, 'warn');
  const bad = verdict(0.12);
  assert.equal(bad.verdict, 'refuse');
  assert.equal(bad.reason, 'noisy');
});
test('empty file and silent channel: no crash, refused as silent', () => {
  const none = A.analyse(new Float32Array(0), new Float32Array(0), SR);
  assert.deepEqual([none.events, none.pauses, none.durationMs], [[], [], 0]);
  assert.equal(none.quality.caller.reason, 'silent');
  const r = A.analyse(new Float32Array(SR * 5), maker(3, SR).channel(5000, [[500, 3000]]), SR);
  assert.equal(r.quality.caller.reason, 'silent');
  assert.equal(r.quality.bot.verdict, 'ok');
});
test('one recording saved as two equal channels is recognised', () => {
  const m = maker(5, SR), a = m.channel(5000, [[500, 3000]]), b = m.channel(5000, [[3500, 4500]]);
  assert.equal(A.sameSound(a, a.map(v => v * 0.4)), true);
  assert.equal(A.sameSound(a, b), false);
  assert.equal(A.sameSound(a, new Float32Array(a.length)), false);
});
test('the sample rate does not change the result', () => {
  const kinds = sr => { const m = maker(7, sr); return A.analyse(m.channel(10000, [[2000, 4000], [6000, 8000]]), m.channel(10000, [[300, 1300], [4600, 7000]]), sr).events.map(e => e.kind); };
  [8000, 16000, 44100, 48000].forEach(sr => assert.deepEqual(kinds(sr), ['opening', 'cutin'], sr + ' Hz'));
});

test('the tester has the last word: decisions change the counts and the what-if sums', () => {
  const r = call([[2000, 4000], [6000, 8000], [12000, 13000]], [[300, 1300], [4600, 7000], [8700, 10500], [13600, 15000]], 17000);
  assert.deepEqual(r.events.map(e => e.kind), ['opening', 'cutin', 'normal', 'normal']);
  const a = A.review(r);
  assert.deepEqual([a.cutIns, a.changed, a.unsure, a.waitFrom, a.waitCount], [1, 0, 0, 'replies', 2]);
  assert.equal(A.whatIf(a.waits, 600), 1);
  assert.equal(A.whatIf(a.waits, 3000), 0);
  const b = A.review(r, [null, 'not']);
  assert.deepEqual([b.cutIns, b.changed, A.whatIf(b.waits, 600)], [0, 1, 0]);
  assert.equal(A.review(r, [null, 'unsure']).unsure, 1);
  const c = A.review(r, [null, null, 'cutin']);                       // the caller went on only after the bot had finished
  assert.equal(c.cutIns, 2);
  assert.equal(A.whatIf(c.waits, 3000), 1);
  assert.equal(A.whatIf(c.waits, 4500), 0);
  const d = A.review(r, [null, null, null, 'cutin']);                 // the caller never went on: no wait is known to help
  assert.equal(A.whatIf(d.waits, 6000), 1);
});
test('a bot start over the caller stays in the count at every wait', () => {
  const r = call([[1000, 3000], [5500, 9000]], [[3600, 5000], [7000, 9500]], 11000);
  assert.equal(A.whatIf(A.review(r).waits, 6000), 1);
});
test('what-if sums on made-up pauses', () => {
  const w = [700, 300, 2200, 2600, 3500].map((ms, i) => ({ at: i, ms }));
  assert.deepEqual([500, 600, 1500, 3000, 4000].map(T => A.whatIf(w, T)), [4, 4, 3, 1, 0]);
  assert.equal(A.patientAfterOne(w, 600, 3000), 2);
  assert.equal(A.patientAfterOne([], 600, 3000), 0);
  assert.equal(A.whatIf([{ at: 0, ms: 2000 }], 2000), 1, 'a pause as long as the wait is a cut-in');
});

const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
function decode(b64) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-f', 'mp3', '-i', '-', '-f', 'f32le', '-'], { input: Buffer.from(b64, 'base64'), maxBuffer: 1 << 28 });
  const all = new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.length)), n = all.length / 2;
  return [0, 1].map(k => Float32Array.from({ length: n }, (_, i) => all[2 * i + k]));
}
const EXPECT = { 'hear-hurried': 1, 'hear-patient': 0, 'sample-hurried': 1, 'sample-middle': 1, 'sample-patient': 0 };
test('the five sample calls against their true times', { skip: !ffmpeg && 'ffmpeg is needed to decode the MP3 files' }, async t => {
  for (const c of CALLS) {
    await t.test(c.id, () => {
      const [l, r] = decode(c.mp3), res = A.analyse(l, r, c.sampleRate);
      assert.deepEqual(res.events.map(e => e.kind), c.botStarts.map(b => b.kind));
      res.events.forEach((e, i) => {
        near(e.botStart, c.botStarts[i].at, 30, 'start');
        if (c.botStarts[i].silenceMs != null) near(e.silenceMs, c.botStarts[i].silenceMs, 30, 'silence');
      });
      near(Math.max(...res.pauses.map(p => p.ms)), c.pauseMs, 30, 'pause');
      const v = A.review(res);
      assert.equal(v.cutIns, EXPECT[c.id]);
      near(v.waitMs, c.botWaitMs, 30, 'current wait');
      assert.equal(A.whatIf(v.waits, 3000), 0, 'a wait of 3 s removes the cut-ins');
    });
  }
});
