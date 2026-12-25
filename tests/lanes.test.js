'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const D = require('../lanes.js');
require('../data-calls.js');
/* a model from the true times of a sample call */
const model = c => ({
  durationMs: c.durationMs, caller: c.truth.caller, botSpeech: c.truth.bot,
  events: c.botStarts.map((b, i) => ({ botStart: b.at, botEnd: c.botStarts[i + 1] ? c.botStarts[i + 1].at - 1 : c.durationMs, silenceMs: b.silenceMs, kind: b.kind })),
  pauses: c.truth.caller.slice(1).map((s, i) => ({ at: c.truth.caller[i][1], ms: s[0] - c.truth.caller[i][1] })).filter(p => p.ms >= 200 && !c.truth.bot.some(b => b[0] >= p.at && b[1] <= p.at + p.ms))
});
const CALLS = globalThis.LMF_CALLS.calls;

test('the lines cover the whole call without a gap', () => {
  CALLS.forEach(c => [288, 358, 700, 1328].forEach(w => {
    const r = D.layout(model(c), w, 27, 160).rows;
    assert.equal(r[0].from, 0);
    r.slice(1).forEach((x, i) => assert.equal(x.from, r[i].to));
    assert.ok(r[r.length - 1].to >= Math.max(...c.truth.caller.concat(c.truth.bot).map(s => s[1])), c.id);
  }));
});
test('a line never ends inside a measured silence, on a phone too', () => {
  CALLS.forEach(c => [288, 358].forEach(w => {
    const m = model(c), waits = m.events.filter(e => e.silenceMs > 0).map(e => [e.botStart - e.silenceMs, e.botStart]).concat(m.pauses.map(p => [p.at, p.at + p.ms]));
    D.layout(m, w, 27, 160).rows.slice(1).forEach(r => assert.ok(!waits.some(x => x[0] < r.from && x[1] > r.from), c.id + ' ' + w + ' breaks at ' + r.from));
  }));
});
test('the picture: valid numbers, one mark for one cut-in, no style attributes (they would break the security rule)', () => {
  const c = CALLS.find(x => x.id === 'sample-hurried'), p = D.draw(model(c), { width: 1328, cuts: { 2: 'cutin' }, captions: c.captions });
  const html = p.html.join('');
  assert.ok(!/NaN|undefined|Infinity/.test(html));
  assert.ok(!/ style=/.test(html));
  assert.equal(html.split('class="mark"').length - 1, 1);
  assert.ok(html.includes('Cut-in 0:12.5') && html.includes('2.0 s') && html.includes('0.6 s'));
  assert.ok(D.describe(model(c), { 2: 'cutin' }).includes('The bot starts at 0:12.5, after 0.6 seconds of silence. Cut-in.'));
});
test('the flag of a cut-in stays inside the picture and hides no number half', () => {
  const c = CALLS.find(x => x.id === 'sample-hurried');
  [[264, 2], [288, 1], [358, 1], [700, 1], [1328, 1]].forEach(([w, unit]) => {
    const html = D.draw(model(c), { width: w, unit: unit, cuts: { 0: 'cutin', 2: 'cutin', 3: 'unsure' } }).html;
    html.forEach(svg => {
      const flags = [...svg.matchAll(/class="mark">.*?<rect x="([-\d.]+)" y="[\d.]+" width="([\d.]+)"/g)].map(m => [+m[1], +m[1] + +m[2]]);
      flags.forEach(f => assert.ok(f[0] >= 0 && f[1] <= w + 1.5, w + ' px: ' + f));
      [...svg.matchAll(/<text x="([\d.]+)" [^>]*text-anchor="middle">([\d:]+)</g)].forEach(t => flags.forEach(f => assert.ok(+t[1] < f[0] || +t[1] > f[1], w + ' px: ' + t[2])));
    });
    assert.equal(html.join('').split('class="mark"').length - 1, 3);
  });
});
test('one line with only a part of the call, for the row that is playing', () => {
  const c = CALLS.find(x => x.id === 'sample-hurried'), from = 10500, p = D.draw(model(c), { width: 900, cuts: { 2: 'cutin' }, window: { from, to: from + 8000 } }), html = p.html.join('');
  assert.equal(p.html.length, 1);
  assert.ok(html.includes('Cut-in 0:12.5') && !/NaN|undefined|Infinity/.test(html));
});
test('clock and escape', () => {
  assert.deepEqual([D.clock(7786), D.clock(59960), D.clock(65000, true), D.secs(2410)], ['0:07.8', '1:00.0', '1:05', '2.4']);
  assert.equal(D.esc('<b a="1">&'), '&lt;b a=&quot;1&quot;&gt;&amp;');
});
