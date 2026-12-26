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
  ['index.html', 'app.js', 'data-results.js', 'README.md', 'LICENCES.txt', 'measure/RESULTS.md'].forEach(f => {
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
/* Every number that a visitor reads is computed on the page, comes from data-results.js, or is on this short list of names and scripts. */
test('no number is typed into the page, except names and the script for a test call', () => {
  const shown = html.slice(html.indexOf('<body>'), html.indexOf('<script src')).replace(/<!--.*?-->/gs, '').replace(/<table class="plain script">.*?<\/table>/s, '')   // the script card: what to say and how long to be silent
    .replace(/<span (?:data-live="\w+"|id="hear-length")>[^<]*<\/span>/g, '#').replace(/<span id="try-count">0\.0<\/span>/, '').replace(/<h3>\d\. /g, '<h3>').replace(/&nbsp;|<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const names = ['EN 301 549 V4.1.1', 'clause 6.4', 'Innovate for Inclusion 2', 'Kokoro-82M', 'DeepEval 4.3.7', 'DeepEval  4.3.7', 'Smart Turn v3.2', 'Apache 2.0', 'CC BY 4.0', 'BSD 2-Clause', 'MIT Licence, 2026'];
  const rest = names.reduce((s, n) => s.split(n).join(''), shown);
  assert.deepEqual(rest.match(/.{0,30}\d.{0,20}/g), null);
});
test('the chart and the grid on the page have the numbers that the counting script gives', () => {
  const S = require('../measure/score.js').score(path.join(root, 'measure/raw')).partA.clean, A = globalThis.LMF_RESULTS.parts.partA, tools = [S.ours, S.deepeval];
  A.chart.rows.forEach(r => assert.deepEqual(r.n, tools.map(t => t.cutins[r.who]), r.who));
  tools.forEach((t, i) => assert.equal(A.chart.rows.reduce((n, r) => n + r.n[i], 0), A.chart.of));
  assert.deepEqual(A.chart.other.n, tools.map(t => t.controls.bot + t.controls.caller + t.controls.both));
  const sum = i => A.grid.halves.flatMap(h => h.tools[i].cells.flat()).filter(Boolean).reduce((s, c) => s.map((x, k) => x + c[k]), [0, 0, 0]);
  tools.forEach((t, i) => assert.deepEqual(sum(i), [t.cutins.bot, t.cutins.caller, t.cutins.nobody]));
  const cell = (half, tool, w, p) => A.grid.halves[half].tools[tool].cells[A.grid.waits.indexOf(w)][A.grid.pauses.indexOf(p)];
  assert.deepEqual([cell(0, 1, '3 s', '4 s'), cell(1, 1, '0.6 s', '1 s'), cell(0, 0, '0.5 s', '4 s'), cell(0, 0, '3 s', '1 s')], [[0, 5, 0], [5, 0, 0], [0, 0, 5], null]);
  const c = globalThis.LMF_RESULTS.ruleCheck;
  assert.deepEqual([c.recorded, c.caller, c.nobody, c.n], ['caller', S.deepeval.cutins.caller, S.deepeval.cutins.nobody, S.deepeval.cutins.n]);
});
test('the numbers in the warning are the numbers that the counting script gives', () => {
  const S = require('../measure/score.js').score(path.join(root, 'measure/raw')), b = S.partB.clean, P = globalThis.LMF_RESULTS.parts;
  assert.deepEqual(P.partB.facts, { rules: '1.0', found: b.tp, cutins: b.cutins, wrong: b.fp, alarms: b.tp + b.fp, silenceP95Ms: b.silence.p95Abs });
  assert.deepEqual([b.tp, b.cutins, b.fp], [120, 140, 7]);
  assert.deepEqual(P.partC.facts, { taken: 121, pauses: 140 });
  assert.equal(P.partB.pass, false);
});
/* DeepEval records who started to talk over whom. It does not say whose fault it is, so we must not say it either. */
test('no text says that a tool blames somebody', () => {
  ['index.html', 'data-results.js', 'README.md', 'measure/RESULTS.md'].forEach(f => assert.ok(!/\bblam/i.test(read(f)), f));
  assert.ok(!/['>][^'<]*\bblam(e|ed|es)\b [a-z]+ [^'<]*['<]/i.test(read('app.js')), 'app.js');
});
test('nothing private in the files that can be published', () => {
  /* Works in a clone and in a downloaded ZIP, without git. */
  const files = fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => path.relative(root, path.join(f.parentPath, f.name)).replace(/\\/g, '/')).filter(f => !/^(\.git|node_modules)\/|(^|\/)__pycache__\//.test(f));
  assert.ok(files.length > 20);
  const me = 'tests/files.test.js', secret = [/[A-Z]:[\\/]+Users/i, /AppData/, /[\w.+-]+@[\w-]+\.[a-z]{2,}/i];
  files.filter(f => f !== me && f !== 'data-calls.js').forEach(f => secret.forEach(s => { const m = read(f).match(s); assert.ok(!m, f + ': ' + (m && m[0])); }));
});
test('outside claims have a link, and the licence has a name', () => {
  const R = globalThis.LMF_RESULTS;
  R.rule.concat(R.standard).forEach(s => assert.match(s.url, /^https:\/\//));
  [R.protocol.file, R.protocol.all, 'LICENSE', 'LICENCES.txt'].forEach(f => assert.ok(fs.existsSync(path.join(root, f)), f));
  assert.ok(read('LICENSE').startsWith('MIT License\n\nCopyright (c) 2026 Gennadiy Kozlov'));
});
