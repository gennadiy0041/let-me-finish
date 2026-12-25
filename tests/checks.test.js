/* The checks around the rule: quiet, leaking and swapped channels, short sounds. Made-up speech, and one sample call. */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), { spawnSync } = require('node:child_process');
const A = require('../analyser.js'), C = require('../checks.js'), { maker } = require('./signals.js');
require('../data-calls.js');
const CALLS = globalThis.LMF_CALLS.calls, SR = 8000;

const CALLER = [[4000, 6000], [8000, 9500], [15000, 17000], [25000, 27500]], BOT = [[300, 2800], [6600, 9000], [10500, 13500], [18000, 22000], [28500, 31000]], MS = 32000;
function pair(caller, bot, ms) {
  const m = maker(7, SR);
  return [m.channel(ms || MS, caller || CALLER), m.channel(ms || MS, bot || BOT)];
}
const plus = (x, y, db, lateMs) => { const g = Math.pow(10, db / 20), d = Math.round((lateMs || 0) * SR / 1000), o = Float32Array.from(x); for (let i = d; i < o.length; i++) o[i] += g * y[i - d]; return o; };
const quieter = (x, db) => { const g = Math.pow(10, db / 20); return Float32Array.from(x, v => Math.round(v * g * 32768) / 32768); };
const look = (x, y) => C.look(A, x, y, SR), cuts = r => r.res.events.filter(e => A.ruleSays(e.kind) === 'cutin');
const reasons = l => l.map(x => x.reason);

test('a good recording passes, and the result of the rule is untouched', () => {
  const [x, y] = pair(), r = look(x, y);
  assert.deepEqual([r.refuse, r.warn, r.short, r.gainDb], [[], [], [], { caller: 0, bot: 0 }]);
  assert.deepEqual(r.res, A.analyse(x, y, SR));
  assert.equal(cuts(r).length, 1);
  assert.equal(r.callerFirst, false);
});
/* A sample call as two channels at 16 kHz, or null if there is no ffmpeg on this computer. The page test checks the same calls in the browser. */
function sample(c) {
  const out = spawnSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-f', 'f32le', '-ar', '16000', '-ac', '2', 'pipe:1'], { input: Buffer.from(c.mp3, 'base64'), maxBuffer: 1 << 28 });
  if (out.error) return null;
  const a = new Float32Array(out.stdout.buffer.slice(out.stdout.byteOffset, out.stdout.byteOffset + (out.stdout.length >> 3 << 3))), n = a.length >> 1;
  return [0, 1].map(k => Float32Array.from({ length: n }, (_, i) => a[2 * i + k]));
}
test('all sample calls pass without a remark', t => {
  CALLS.filter(c => c.mp3).forEach(c => {
    const s = sample(c);
    if (!s) return t.skip('no ffmpeg');
    const r = C.look(A, s[0], s[1], 16000);
    assert.deepEqual([r.refuse, r.warn, r.short, r.callerFirst], [[], [], [], false], c.id);
  });
});
test('voices that leak into the other channel are never judged without a word', () => {
  const [x, y] = pair();
  [-20, -17, -14, -10, -6, -3].forEach(db => {
    const kinds = { both: [plus(x, y, db), plus(y, x, db)], 'bot into caller': [plus(x, y, db), y], 'caller into bot': [x, plus(y, x, db)], 'late echo': [plus(x, y, db, 120), y] };
    Object.entries(kinds).forEach(([name, [a, b]]) => {
      const r = look(a, b), told = reasons(r.refuse).includes('shared') || reasons(r.warn).includes('echo');
      assert.ok(told, name + ' at ' + db + ' dB: ' + cuts(r).length + ' cut-ins and no word about it');
    });
  });
  const strong = look(plus(x, y, -10), plus(y, x, -10));
  assert.deepEqual(reasons(strong.refuse), ['shared']);
});
test('two people who talk at the same time are not a leak', t => {
  const two = ['sample-hurried', 'sample-middle'].map(id => CALLS.find(c => c.id === id)).map((c, k) => {
    const s = sample(c), parts = k ? c.truth.bot : c.truth.caller.concat(c.truth.bot);
    return s && parts.flatMap(([a, b]) => [...s[k || !c.truth.caller.some(p => p[0] === a) ? 1 : 0].slice(a * 16, b * 16), ...new Array(3200).fill(0)]);
  });
  if (!two[0]) return t.skip('no ffmpeg');
  const n = Math.min(two[0].length, two[1].length), r = C.look(A, Float32Array.from(two[0].slice(0, n)), Float32Array.from(two[1].slice(0, n)), 16000);
  assert.ok(r.shared.time > 0.5, 'they must really talk at the same time: ' + r.shared.time);
  assert.deepEqual(r.refuse, []);
});
test('a quiet recording gives the same answer, with a remark', () => {
  const [x, y] = pair(), good = cuts(look(x, y))[0];
  [-20, -25, -30].forEach(db => {
    const r = look(quieter(x, db), quieter(y, db));
    assert.equal(cuts(r).length, 1, db + ' dB');
    assert.ok(Math.abs(cuts(r)[0].silenceMs - good.silenceMs) <= 40, db + ' dB: ' + cuts(r)[0].silenceMs);
    assert.deepEqual(reasons(r.warn), ['quiet', 'quiet']);
  });
  const one = look(quieter(x, -30), y);
  assert.equal(cuts(one).length, 1);
  assert.deepEqual(one.warn, [{ side: 'caller', reason: 'quiet' }]);
  assert.equal(one.gainDb.bot, 0);
});
test('an empty channel is refused and not made louder', () => {
  const [x] = pair(), r = look(x, new Float32Array(x.length));
  assert.deepEqual(r.refuse[0], { side: 'bot', reason: 'silent' });
  assert.equal(r.gainDb.bot, 0);
});
/* Known weakness of the rule, see the limits: both calls are correct replies. The rule says cut-in, the check marks them. */
test('a short "okay" or a breath during a correct reply is marked, not hidden', () => {
  const okay = pair([[2000, 5000], [7200, 7650]], [[300, 1300], [6000, 10000]], 12000), m = maker(9, SR);
  const breath = [m.channel(12000, [[2000, 5000]]), okay[1]], puff = m.channel(12000, [[7200, 7450]], { amp: 0.04, noise: 0 });
  for (let i = 0; i < puff.length; i++) breath[0][i] += puff[i];
  [okay, breath].forEach(([x, y]) => {
    const r = look(x, y);
    assert.equal(cuts(r).length, 1);
    assert.deepEqual(r.short, [1]);
  });
  const long = look(...pair([[2000, 5000], [7200, 9000]], [[300, 1300], [6000, 10000]], 12000));
  assert.deepEqual(long.short, []);
});
test('swapped channels: the page can see that the caller speaks first', () => {
  const [x, y] = pair();
  assert.equal(look(y, x).callerFirst, true);
});
