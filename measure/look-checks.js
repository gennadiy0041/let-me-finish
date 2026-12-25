/* A look after the run: the checks around the rule (checks.js) on the same calls, and on copies that we made worse on purpose.
   Written after the run. The limits in checks.js were chosen on these recordings, so this is not an independent test.
   node measure/look-checks.js --calls measure/raw/calls.jsonl --sound DIR --out measure/raw/checks-look.json */
'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const A = require('../analyser.js'), C = require('../checks.js');
const arg = n => process.argv[process.argv.indexOf('--' + n) + 1];
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const MATCH_MS = 250, VERSIONS = ['clean', 'phone'];

const calls = fs.readFileSync(arg('calls'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
/* the same plain 16-bit stereo files as in run-ours.js */
function read(c, version) {
  const b = fs.readFileSync(path.join(arg('sound'), version, c.id + '.wav'));
  if (sha(b) !== c.sha256[version]) throw new Error('changed file: ' + version + '/' + c.id);
  const n = b.readUInt32LE(40) / 4, x = [new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) for (const k of [0, 1]) x[k][i] = b.readInt16LE(44 + 4 * i + 2 * k) / 32768;
  return { sr: b.readUInt32LE(24), caller: x[0], bot: x[1] };
}
const isCut = e => A.ruleSays(e.kind) === 'cutin';
const nearest = (c, res) => res.events.map((e, i) => ({ e, i, d: Math.abs(e.botStart - c.truth.botStartMs) })).filter(x => x.d <= MATCH_MS).sort((a, b) => a.d - b.d)[0];
const median = a => { const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return !b.length ? null : Math.round(b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2); };
const quieter = (x, db) => { const g = Math.pow(10, db / 20); return Float32Array.from(x, v => Math.round(v * g * 32768) / 32768); };
const plus = (x, y, g, d) => { const o = new Float32Array(x.length); for (let i = 0; i < x.length; i++) o[i] = x[i] + (i >= d ? g * y[i - d] : 0); return o; };
const refusedFor = (r, reason) => r.refuse.some(x => x.reason === reason), warnedOf = (r, reason) => r.warn.some(x => x.reason === reason);

const out = { note: 'Made after the run. The limits in checks.js were chosen on these recordings.', date: new Date().toISOString(), rules: A.RULES, checks: C.CHECKS, checksSha256: sha(fs.readFileSync(path.join(__dirname, '../checks.js'))), scriptSha256: sha(fs.readFileSync(__filename)), limits: C.P };
const sound = Object.fromEntries(VERSIONS.map(v => [v, calls.map(c => read(c, v))]));

/* 1. The calls as they are, and the short sounds */
out.none = { n: 0, refused: 0, louder: 0, echoWarned: 0 };
out.short = {};
for (const v of VERSIONS) {
  const s = out.short[v] = { true: 0, trueMarked: 0, wrong: 0, wrongMarked: 0 };
  calls.forEach((c, i) => {
    const w = sound[v][i], r = C.look(A, w.caller, w.bot, w.sr), x = nearest(c, r.res);
    out.none.n++;
    if (r.refuse.length) out.none.refused++;
    if (r.gainDb.caller || r.gainDb.bot) out.none.louder++;
    if (warnedOf(r, 'echo')) out.none.echoWarned++;
    if (JSON.stringify(r.res.events) !== JSON.stringify(A.analyse(w.caller, w.bot, w.sr).events)) throw new Error('the checks changed what the rule says: ' + c.id);
    if (!x || !isCut(x.e)) return;
    const k = c.kind === 'cutin' ? 'true' : 'wrong';
    s[k]++;
    if (r.short.includes(x.i)) s[k + 'Marked']++;
  });
}

/* 2. Sound that leaks from one channel into the other, in longer calls: 8 calls of one language joined, in a mixed order */
let seed = 9;
const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const LEAKS = [['Both ways', (x, y, g) => [plus(x, y, g, 0), plus(y, x, g, 0)]], ['Bot into the caller channel', (x, y, g) => [plus(x, y, g, 0), y]], ['Caller into the bot channel', (x, y, g) => [x, plus(y, x, g, 0)]], ['Bot into the caller channel, 0.12 s later', (x, y, g, d) => [plus(x, y, g, d), y]]];
const LEVELS = [-25, -20, -17, -14, -8, -3];
out.long = { n: 0, none: { refused: 0, warned: 0 }, leaks: LEAKS.flatMap(([name]) => LEVELS.map(db => ({ name, db, n: 0, wrong: 0, refused: 0, warned: 0, silent: 0 }))) };
for (const v of VERSIONS) for (const lang of [...new Set(calls.map(c => c.lang))]) {
  const list = calls.map((c, i) => [c, i]).filter(([c]) => c.lang === lang).map(([, i]) => [random(), i]).sort((a, b) => a[0] - b[0]).map(x => sound[v][x[1]]);
  for (let at = 0; at + 8 <= list.length; at += 8) {
    const part = list.slice(at, at + 8), sr = part[0].sr, join = k => { const o = new Float32Array(part.reduce((n, w) => n + w[k].length, 0)); let p = 0; part.forEach(w => { o.set(w[k], p); p += w[k].length; }); return o; };
    const x = join('caller'), y = join('bot'), count = r => r.res.events.filter(isCut).length, base = C.look(A, x, y, sr), right = count(base);
    out.long.n++;
    if (base.refuse.length) out.long.none.refused++;
    if (warnedOf(base, 'echo')) out.long.none.warned++;
    LEAKS.forEach(([name, mix]) => LEVELS.forEach(db => {
      const [a, b] = mix(x, y, Math.pow(10, db / 20), Math.round(0.12 * sr)), r = C.look(A, a, b, sr), row = out.long.leaks.find(l => l.name === name && l.db === db);
      const refused = r.refuse.length > 0, warned = !refused && warnedOf(r, 'echo'), wrong = count(r) !== right;
      row.n++; row.wrong += wrong; row.refused += refused; row.warned += warned; row.silent += wrong && !refused && !warned;
    }));
  }
}

/* 3. Two people who really talk at the same time: the callers of two recordings on the two channels */
out.overlap = { n: 0, refused: 0, warned: 0 };
for (const v of VERSIONS) {
  const s = calls.map((c, i) => [c, sound[v][i]]).filter(([c]) => c.kind === 'control').map(x => x[1]);
  s.forEach((w, i) => {
    const z = s[(i + 37) % s.length], n = Math.min(w.caller.length, z.caller.length), r = C.look(A, w.caller.slice(0, n), z.caller.slice(0, n), w.sr);
    out.overlap.n++;
    if (refusedFor(r, 'shared')) out.overlap.refused++; else if (warnedOf(r, 'echo')) out.overlap.warned++;
  });
}

/* 4. Quieter copies: the rule alone, and with the checks */
out.quiet = { n: calls.length, version: 'phone', rows: [] };
for (const db of [0, -10, -15, -20, -25, -30]) {
  const row = { db, alone: { found: 0, wrong: 0, refused: 0 }, checked: { found: 0, wrong: 0, refused: 0, louder: 0 } }, err = { alone: [], checked: [] };
  calls.forEach((c, i) => {
    const w = sound.phone[i], x = quieter(w.caller, db), y = quieter(w.bot, db), a = A.analyse(x, y, w.sr), k = C.look(A, x, y, w.sr);
    if (k.gainDb.caller || k.gainDb.bot) row.checked.louder++;
    [['alone', a, a.quality.caller.verdict === 'refuse' || a.quality.bot.verdict === 'refuse'], ['checked', k.res, k.refuse.length > 0]].forEach(([name, res, refused]) => {
      if (refused) { row[name].refused++; return; }
      const m = nearest(c, res);
      if (!m) return;
      if (isCut(m.e)) row[name][c.kind === 'cutin' ? 'found' : 'wrong']++;
      if (m.e.silenceMs != null) err[name].push(Math.abs(m.e.silenceMs - c.waitMs));
    });
  });
  ['alone', 'checked'].forEach(n => { row[n].measured = err[n].length; row[n].medianAbs = median(err[n]); });
  out.quiet.rows.push(row);
}

fs.writeFileSync(arg('out'), JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify({ none: out.none, short: out.short, long: { n: out.long.n, none: out.long.none }, overlap: out.overlap }));
out.long.leaks.forEach(l => console.log(l.name.padEnd(42), l.db, 'wrong', l.wrong, 'refused', l.refused, 'warned', l.warned, 'silent', l.silent));
out.quiet.rows.forEach(r => console.log(r.db, JSON.stringify(r.alone), JSON.stringify(r.checked)));
