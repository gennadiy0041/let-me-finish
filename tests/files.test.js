/* Promises about the files themselves: size, no network code, nothing stored, no forbidden words, every settings row with a link. */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
const html = read('index.html');
const loaded = [...html.matchAll(/(?:src|href)="([^":#]+)"/g)].map(m => m[1]);

test('everything the page loads is in the folder and is under 2 MB together', () => {
  const total = ['index.html', ...loaded].reduce((n, f) => n + fs.statSync(path.join(root, f)).size, 0);
  assert.ok(total < 2e6, String(total));
});
test('no outside code, no network calls, nothing stored', () => {
  assert.ok(html.includes("connect-src 'none'") && html.includes("default-src 'none'"));
  assert.ok(!/<(script|link|img|iframe|audio|video)[^>]+(src|href)="(https?:)?\/\//.test(html));
  loaded.filter(f => f.endsWith('.js')).forEach(f => assert.ok(!/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB|document\.cookie|\beval\(|new Function/.test(read(f)), f));
  assert.ok(!/ on[a-z]+="| style="/.test(html), 'inline code or style');
});
test('words we do not use', () => {
  ['index.html', 'app.js', 'data-results.js', 'README.md', 'LICENCES.txt'].forEach(f => {
    const t = read(f);
    assert.ok(!/\b(compliant|certified|co-designed|validated)\b/i.test(t), f);
    assert.ok(!/normal (people|speaker|person|user)/i.test(t), f);
    assert.ok(!/[\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F]/u.test(t), f + ' has an emoji');
  });
});
test('results: every part has a state, and nothing has numbers before it was run', () => {
  require('../data-results.js');
  const R = globalThis.LMF_RESULTS;
  Object.values(R.parts).concat(R.ruleCheck).forEach(p => assert.ok(['not run', 'partly run', 'done'].includes(p.status)));
  Object.values(R.parts).filter(p => p.status === 'not run').forEach(p => assert.equal(p.summary.length + p.tables.length + p.notes.length, 0, p.title));
  R.settings.concat(R.research).forEach(s => assert.match(s.url, /^https:\/\//));
  assert.deepEqual(R.settings.map(s => s.seconds), [0.5, 0.6, 1.5, 3, 5]);
});
