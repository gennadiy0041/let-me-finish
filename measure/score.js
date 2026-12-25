/* Counts everything from the raw lines, by the rules in protocol.json. Fixed before the run.
   node measure/score.js [raw folder]   prints all numbers as JSON */
'use strict';
const fs = require('node:fs'), path = require('node:path');
const MATCH_MS = 250, REACH_MS = 3000;

const read = f => fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').map(l => JSON.parse(l)) : null;
const sorted = a => a.slice().sort((x, y) => x - y);
const nearestRank = (a, p) => a.length ? sorted(a)[Math.max(0, Math.ceil(a.length * p / 100) - 1)] : null;
const median = a => { const b = sorted(a), m = b.length >> 1; return !b.length ? null : b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const share = (k, n) => n ? k / n : null;
function wilson(k, n) {
  if (!n) return null;
  const z = 1.959964, p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), w = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [(c - w) / d, (c + w) / d];
}
const groups = (rows, key) => { const m = new Map(); rows.forEach(r => { const k = key(r); m.set(k, (m.get(k) || []).concat(r)); }); return m; };
const cellOf = c => c.waitMs + '/' + c.pauseMs + '/' + c.bot;
/* Can our rule find this cut-in at all? Only if the bot is still talking when the caller goes on, and that is within 3 s. */
const reachable = c => c.truth.botTalksWhenCallerGoesOn && c.pauseMs - c.waitMs <= REACH_MS;

/* Our rule on one call. verdict: 'refused', 'bot' (cut-in given to the bot) or 'nobody'. extra: other bot starts called a cut-in. */
function ours(c, r) {
  const refused = r.quality.caller.verdict === 'refuse' || r.quality.bot.verdict === 'refuse';
  const near = r.events.filter(e => Math.abs(e.botStart - c.truth.botStartMs) <= MATCH_MS).sort((a, b) => Math.abs(a.botStart - c.truth.botStartMs) - Math.abs(b.botStart - c.truth.botStartMs))[0];
  const cut = e => e.kind === 'cutin' || e.kind === 'over';
  const gap = r.pauses.filter(p => p.at < c.truth.callerGoesOnMs && p.at + p.ms > c.truth.callerStopsMs).sort((a, b) => b.ms - a.ms)[0];
  return {
    c, refused, warned: !refused && (r.quality.caller.verdict === 'warn' || r.quality.bot.verdict === 'warn'),
    verdict: refused ? 'refused' : near && cut(near) ? 'bot' : 'nobody', kind: near ? near.kind : 'bot start not found',
    extra: refused ? 0 : r.events.filter(e => e !== near && cut(e)).length,
    silenceError: !refused && near && near.silenceMs !== null ? near.silenceMs - c.waitMs : null,
    pauseError: !refused && gap ? gap.ms - c.pauseMs : null
  };
}
/* DeepEval (or our reading of its rules) on one call: who gets an interruption? */
const blame = (agent, user) => agent && user ? 'both' : agent ? 'bot' : user ? 'caller' : 'nobody';
const deepeval = (c, r) => ({ c, verdict: blame(r.agent.events.length, r.user.events.length), types: r.agent.events.map(e => 'agent ' + e.type).concat(r.user.events.map(e => 'user ' + e.type)),
  misplaced: r.agent.events.filter(e => Math.abs(e.reply_start * 1000 - c.truth.botStartMs) > 500).length + r.user.events.filter(e => c.kind === 'control' || Math.abs(e.caller_start * 1000 - c.truth.callerGoesOnMs) > 500).length });
const reading = (c, r) => ({ c, verdict: blame(r.common.some(x => x.blamed === 'bot'), r.common.some(x => x.blamed === 'caller')) });

const WHO = ['bot', 'caller', 'both', 'nobody', 'refused'];
const count = rows => Object.fromEntries(WHO.map(w => [w, rows.filter(r => r.verdict === w).length]).concat([['n', rows.length]]));
function blameTable(rows) {
  const cut = rows.filter(r => r.c.kind === 'cutin'), ctl = rows.filter(r => r.c.kind === 'control');
  return { cutins: count(cut), controls: count(ctl), grid: [...groups(cut, r => cellOf(r.c))].map(([cell, v]) => ({ cell, ...count(v) })),
    byBot: [...groups(cut, r => r.c.bot)].map(([bot, v]) => ({ bot, ...count(v) })), byLang: [...groups(cut, r => r.c.lang)].map(([lang, v]) => ({ lang, ...count(v) })) };
}

function ruler(rows) {
  const cut = rows.filter(r => r.c.kind === 'cutin'), ctl = rows.filter(r => r.c.kind === 'control'), can = cut.filter(r => reachable(r.c));
  const tp = cut.filter(r => r.verdict === 'bot').length, fp = ctl.filter(r => r.verdict === 'bot').length + rows.reduce((n, r) => n + r.extra, 0);
  const found = can.filter(r => r.verdict === 'bot').length, judged = cut.filter(r => !r.refused).length;
  const err = list => { const v = list.filter(x => x !== null); return { n: v.length, medianAbs: median(v.map(Math.abs)), p95Abs: nearestRank(v.map(Math.abs), 95), maxAbs: v.length ? Math.max(...v.map(Math.abs)) : null, medianSigned: median(v), over200: v.filter(x => Math.abs(x) > 200).length }; };
  const kinds = l => Object.fromEntries([...groups(l, r => r.refused ? 'refused' : r.kind)].map(([k, v]) => [k, v.length]));
  return {
    calls: rows.length, refused: rows.filter(r => r.refused).length, warned: rows.filter(r => r.warned).length, tp, fp, cutins: cut.length, controls: ctl.length, judgedCutins: judged,
    precision: share(tp, tp + fp), recall: share(tp, cut.length), recallJudged: share(tp, judged), reachable: { n: can.length, found, recall: share(found, can.length), interval: wilson(found, can.length) },
    controlsWrong: ctl.filter(r => r.verdict === 'bot').length, controlsJudged: ctl.filter(r => !r.refused).length, extra: rows.reduce((n, r) => n + r.extra, 0),
    kindsCutin: kinds(cut), kindsControl: kinds(ctl), silence: err(rows.map(r => r.silenceError)), pause: err(cut.map(r => r.pauseError)),
    byLang: [...groups(rows, r => r.c.lang)].map(([lang, v]) => { const k = v.filter(r => r.c.kind === 'cutin' && reachable(r.c)); return { lang, found: k.filter(r => r.verdict === 'bot').length, n: k.length, controlsWrong: v.filter(r => r.c.kind === 'control' && r.verdict === 'bot').length, controls: v.filter(r => r.c.kind === 'control').length, silence: err(v.map(r => r.silenceError)) }; }),
    missed: can.filter(r => r.verdict !== 'bot').map(r => ({ id: r.c.id, as: r.refused ? 'refused' : r.kind })), wrong: rows.filter(r => r.c.kind === 'control' && r.verdict === 'bot').map(r => ({ id: r.c.id, as: r.kind }))
  };
}

function score(dir) {
  const calls = read(path.join(dir, 'calls.jsonl')), byId = new Map(calls.map(c => [c.id, c])), out = { calls: calls.length };
  const pick = (file, version, f) => file.filter(r => r.version === version).map(r => f(byId.get(r.id), r));
  const mine = read(path.join(dir, 'ours.jsonl')), de = read(path.join(dir, 'deepeval.jsonl')), sc = read(path.join(dir, 'deepeval-scripted.jsonl')), st = read(path.join(dir, 'smartturn.jsonl'));
  if (mine) {
    out.ourHead = mine[0];
    out.partB = Object.fromEntries([...new Set(mine.slice(1).map(r => r.version))].map(v => [v, ruler(pick(mine, v, ours))]));
    const b = out.partB, reached = v => b[v].precision >= 0.95 && b[v].recall >= 0.95;
    out.pass = reached('clean') && reached('phone');
    out.reachablePass = ['clean', 'phone'].every(v => b[v].precision >= 0.95 && b[v].reachable.recall >= 0.95);
  }
  if (mine && de) {
    out.deepevalHead = de[0];
    out.partA = Object.fromEntries([...new Set(de.slice(1).map(r => r.version))].map(v => {
      const d = pick(de, v, deepeval), o = pick(mine, v, ours), c = pick(mine, v, reading);
      const same = d.filter((x, i) => x.verdict === c[i].verdict && x.c.id === c[i].c.id).length;
      return [v, { ours: blameTable(o), deepeval: { ...blameTable(d), types: Object.fromEntries([...groups(d.flatMap(x => x.types.map(t => x.c.kind + ' ' + t)), t => t)].map(([k, x]) => [k, x.length])), misplaced: d.reduce((n, x) => n + x.misplaced, 0) }, reading: { ...blameTable(c), sameAsPackage: same, n: d.length } }];
    }));
  }
  if (sc) out.scripted = { head: sc[0], calls: sc.slice(1).map(r => ({ id: r.id, blamed: blame(r.agent.events.length, r.user.events.length), events: r.agent.events.concat(r.user.events) })) };
  if (st) {
    const rows = st.slice(1), cell = (version, at, lang) => { const v = rows.filter(r => r.version === version && r.at === at && (!lang || r.lang === lang)), k = v.filter(r => r.finished > 0.5).length; return { finished: k, n: v.length, share: share(k, v.length), interval: wilson(k, v.length) }; };
    out.partC = { head: st[0], langs: [...new Set(rows.map(r => r.lang))].map(l => ({ lang: l, phonePause: cell('phone', 'pause', l), phoneEnd: cell('phone', 'end', l), recordedPause: cell('recorded', 'pause', l), recordedEnd: cell('recorded', 'end', l) })),
      all: { phonePause: cell('phone', 'pause'), phoneEnd: cell('phone', 'end'), recordedPause: cell('recorded', 'pause'), recordedEnd: cell('recorded', 'end') },
      shortEnds: rows.filter(r => r.at === 'end' && r.version === 'phone' && r.quietAfterMs < 195).length };
  }
  return out;
}

module.exports = { score, wilson, median, nearestRank, reachable };
if (require.main === module) console.log(JSON.stringify(score(process.argv[2] || path.join(__dirname, 'raw')), null, 1));
