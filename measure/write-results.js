/* Writes the measured part of data-results.js, and measure/RESULTS.md. Written after the run.
   Every measured number comes from the raw lines: score.js (fixed before the run) counts, this file only puts the counts into sentences.
   node measure/write-results.js */
'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const root = path.join(__dirname, '..'), raw = path.join(__dirname, 'raw');
const lines = f => fs.readFileSync(path.join(raw, f), 'utf8').trim().split('\n').map(l => JSON.parse(l));
const S = require('./score.js').score(raw), P = JSON.parse(fs.readFileSync(path.join(__dirname, 'protocol.json'), 'utf8')), calls = lines('calls.jsonl'), after = lines('after-run.jsonl');
const K = JSON.parse(fs.readFileSync(path.join(raw, 'checks-look.json'), 'utf8'));                 // a look after the run: checks.js on the same calls, see look-checks.js
const protocolSha = crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, 'protocol.json'))).digest('hex');

const NAME = { en_us: 'English', de_de: 'German', fr_fr: 'French', es_419: 'Spanish', pl_pl: 'Polish' };
const VERSION = { clean: 'Clean', phone: 'Phone sound', 'phone-20db': 'Phone sound, noise at 20 dB', 'phone-10db': 'Phone sound, noise at 10 dB' };
const f3 = x => x.toFixed(3), pc = x => Math.round(x * 100) + ' percent', of = (k, n) => k + ' of ' + n, range = w => Math.round(w[0] * 100) + ' to ' + Math.round(w[1] * 100);
const DATE = P.date, A = S.partA.clean, AP = S.partA.phone, B = S.partB, C = S.partC, tool = S.deepevalHead.tool;
const s1 = ms => String(ms / 1000), cellName = c => { const [w, p] = c.split('/'); return s1(w) + ' s, ' + s1(p) + ' s'; };

/* facts used in the sentences */
const own = A.ours.cutins, de = A.deepeval.cutins, byDesign = B.clean.cutins - B.clean.reachable.n;
const wrong = B.clean.wrong.map(w => w.id), wrongLang = [...new Set(wrong.map(i => i.slice(0, 5)))], fill = after.filter(r => r.look === 'fill'), mid = after.filter(r => r.look === 'midspeech');
const uneven = fill.filter(r => r.loudestMinusMiddleDb > 10), unevenWrong = uneven.filter(r => wrong.includes(r.id + '-control'));
const midDone = mid.filter(r => r.middle > 0.5).length, midEnd = mid.filter(r => r.end > 0.5).length;
if (wrongLang.length !== 1 || wrongLang[0] !== 'en_us' || S.pass || B.clean.refused + B.phone.refused + B['phone-20db'].refused + B['phone-10db'].refused || B.clean.missed.length) throw new Error('the sentences below no longer fit the numbers');
/* the cells where the caller goes on more than 0.5 s after the bot start, and at least 1 s before the bot stops talking for 3 s */
const long = A.deepeval.grid.filter(g => { const [w, p, b] = g.cell.split('/'); return b === 'keeps' && p - w > 500 && p - w <= 2000; });
const longCaller = long.reduce((n, g) => n + g.caller, 0), longAll = long.reduce((n, g) => n + g.n, 0);
const hear = S.scripted.calls.find(c => c.id === 'hear-hurried');
const controlsEn = B.clean.byLang.find(l => l.lang === 'en_us').controls;
/* in these recordings the rule raised an alarm with and without a cut-in: the hit does not show that it measured the pause */
const line = (id, v) => lines('ours.jsonl').find(r => r.id === id && r.version === v);
const same = wrong.map(i => i.replace('-control', '-cutin')).filter(i => line(i, 'clean').events.some(e => e.kind === 'cutin' || e.kind === 'over'));
const sameSilence = same.map(i => { const c = calls.find(x => x.id === i), e = line(i, 'clean').events.slice().sort((a, b) => Math.abs(a.botStart - c.truth.botStartMs) - Math.abs(b.botStart - c.truth.botStartMs))[0]; return e.silenceMs; });
const noPause = calls.filter(c => c.kind === 'cutin').length - B.clean.pause.n;
if (same.length !== wrong.length || noPause !== 11) throw new Error('the sentences about the wrong alarms or the pauses no longer fit');
if (K.long.leaks.some(l => l.db >= -20 && l.silent) || !K.long.leaks.some(l => l.db === -25 && l.name.includes('later') && l.silent)) throw new Error('the sentence about leaks no longer fits');
if (K.rules !== '1.0' || K.checksSha256 !== crypto.createHash('sha256').update(fs.readFileSync(path.join(root, 'checks.js'))).digest('hex')) throw new Error('checks.js has changed: run look-checks.js again');
if (calls.some(c => c.kind === 'control' && c.truth.callerGoesOnMs > c.truth.botStartMs)) throw new Error('a control call has a caller sound after the bot start');

/* Narrow tables: they must fit a screen of 320 px without scrolling. */
if (A.deepeval.grid.some(g => g.n !== 5)) throw new Error('the captions say 5 calls per row');
const gridTable = (bot, caption) => ({
  caption, columns: ['Wait, pause', 'Our rule: bot', 'Caller', 'Bot', 'Nobody'],
  rows: A.deepeval.grid.map((g, i) => [g, A.ours.grid[i]]).filter(([g]) => g.cell.endsWith(bot)).map(([g, o]) => [cellName(g.cell), String(o.bot), String(g.caller), String(g.bot), String(g.nobody)]),
  note: '5 calls per row, one per language. Column 1: how long the bot waits, and how long the caller pauses. Column 2: calls where our rule records the bot. Columns 3 to 5: who is recorded as interrupting by DeepEval.'
});
const blameRow = (name, f) => [name, f(A.ours), f(A.deepeval)];
const blameTables = [
  { caption: 'Who is recorded as interrupting? Clean sound', columns: ['Recorded', 'Our rule', tool],
    rows: [blameRow('The bot', t => of(t.cutins.bot, t.cutins.n)), blameRow('The caller', t => of(t.cutins.caller, t.cutins.n)), blameRow('Nobody', t => of(t.cutins.nobody, t.cutins.n)), blameRow('False alarms in the other calls', t => of(t.controls.bot + t.controls.caller + t.controls.both, t.controls.n))], note: 'Our rule has no result that names the caller, so it can never do that.' },
  gridTable('keeps', 'The whole grid, first half: the bot keeps talking for 3 seconds'),
  gridTable('stops', 'The whole grid, second half: the bot stops 0.8 seconds after the caller goes on')
];
/* The same numbers for the page. The chart: one bar for each answer. The grid: five small marks in each cell, in the order bot, caller, nobody. */
if (own.both || de.both || own.n !== de.n || A.ours.controls.n !== A.deepeval.controls.n) throw new Error('the chart has no place for this');
const alarms = t => t.controls.bot + t.controls.caller + t.controls.both;
const chart = {
  caption: 'Who is recorded as interrupting? ' + de.n + ' calls, clean sound', of: de.n, tools: ['Our rule', tool],
  rows: [{ who: 'bot', label: 'The bot', hint: 'the right answer by our definition', n: [own.bot, de.bot] }, { who: 'caller', label: 'The caller', n: [own.caller, de.caller] }, { who: 'nobody', label: 'Nobody', n: [own.nobody, de.nobody] }],
  other: { who: 'bot', label: 'False alarms', hint: 'in ' + A.deepeval.controls.n + ' other calls without a cut-in', n: [alarms(A.ours), alarms(A.deepeval)] }
};
const axis = i => [...new Set(A.deepeval.grid.map(g => +g.cell.split('/')[i]))].sort((x, y) => x - y), waits = axis(0), pauses = axis(1);
const cells = (t, bot) => waits.map(w => pauses.map(p => { const g = t.grid.find(x => x.cell === [w, p, bot].join('/')); return g ? [g.bot, g.caller, g.nobody] : null; }));
const grid = {
  title: 'See the whole grid: ' + A.deepeval.grid.length + ' kinds of calls', waits: waits.map(w => s1(w) + ' s'), pauses: pauses.map(p => s1(p) + ' s'),
  halves: [['keeps', 'The bot keeps talking for 3 seconds'], ['stops', 'The bot stops 0.8 seconds after the caller goes on']].map(([bot, title]) => ({ title, tools: [{ name: 'Our rule', cells: cells(A.ours, bot) }, { name: tool, cells: cells(A.deepeval, bot) }] })),
  note: 'Down: how long the bot waits. Across: how long the caller pauses. Each cell has 5 calls, one per language. An empty cell means that the bot waits as long as the pause or longer, so there is no cut-in to judge.'
};

const results = {
  protocol: { file: 'measure/protocol.json', sha256: protocolSha, date: DATE, all: 'measure/RESULTS.md' },
  deviations: [
    'Part C has 28 recordings per language. Section 8 of our plan asked for 200. We knew this before the run: we had set a limit for the download.',
    'After the run we took two extra looks to understand the results: at the six wrong alarms of our rule, and at Smart Turn in the middle of speech. They changed no result and nothing was tuned.',
    'After the run we added checks around the rule (checks.js) for quiet channels, leaking channels and short sounds. They do not change what the rule says, and the calls of the test pass them without a refusal. Their limits were chosen on these same calls, so they are not an independent test.',
    'The rules of the analyser were not changed. There were no spare recordings for a second run.'
  ],
  method: [
    'We looked at ' + P.clips.lookedAt + ' recordings of people who read sentences aloud, in English, German, French, Spanish and Polish. We kept ' + P.clips.kept + ', ' + S.partC.langs[0].phonePause.n + ' for each language. The other ' + P.clips.leftOut + ' were left out: ' + P.clips.reasons['no inner pause of 200 ms or more'] + ' had no pause of ' + s1(200) + ' seconds or more inside the sentence, ' + P.clips.reasons['pause only outside 20 to 90 percent'] + ' had one only near the start or the end, and ' + P.clips.reasons['same sentence as an earlier clip'] + ' repeated a sentence.',
    'We made the pause in the sentence longer, with quiet sound from the same pause, and let another voice start inside it as the bot. So we know the right answer for every call. For the other ' + A.deepeval.controls.n + ' calls we used the same recordings, but the bot started only after the end.'
  ],
  ruleCheck: { status: 'done', tool, recorded: hear.blamed, caller: de.caller, nobody: de.nobody, n: de.n },
  parts: {
    partA: {
      status: 'done', date: DATE, title: 'Who is recorded as interrupting?',
      question: 'When a bot jumps into a pause, does a test tool record the bot, the caller, or nobody as the one who interrupted?',
      finding: 'The bot jumped into the pause in all ' + de.n + ' calls. DeepEval recorded nobody in ' + de.nobody + ', the caller in ' + de.caller + ' and the bot in ' + de.bot + '.',
      plan: '', summary: [
        'We made ' + de.n + ' calls from real recorded sentences in five languages. In each call a bot starts to talk in the middle of the caller’s sentence. Then our rule and the real DeepEval package (' + tool.replace('DeepEval ', 'version ') + ', default settings) judged the same calls.',
        'Our rule missed ' + own.nobody + ' of ' + own.n + '. We knew before the run that it must miss these ' + byDesign + '. It has no result that names the caller, so it can never do that.',
        'DeepEval was better in the other ' + A.deepeval.controls.n + ' calls, where the bot waited until the sentence was finished: no false alarm. Our rule gave ' + alarms(A.ours) + '.',
        'These numbers describe the grid we chose, not how often it happens in real calls.'
      ],
      chart, grid, tables: [],
      notes: [
        'We defined a cut-in before the test: the bot starts inside the caller’s sentence. Our rule was made for this definition, and DeepEval was not. Some of these pauses are natural ends of a clause, where a person might also have started to speak.',
        'DeepEval follows its own published rules. It does not promise to find a bot that jumps into a pause, and it does not say whose fault an interruption is.',
        'DeepEval recorded the caller mostly when both talked at the same time for 1 second or more: ' + of(longCaller, longAll) + ' calls in the ' + long.length + ' kinds of calls where the bot keeps talking and the caller goes on 0.9 to 1.5 seconds after the bot start. We chose this group after the run.',
        'Our ' + byDesign + ' misses are all calls with a pause of 4 seconds and a wait of 0.5 or 0.6 seconds. The bot had finished before the caller went on, or the caller went on more than 3 seconds after the bot start. Our rule calls that a normal reply.'
      ]
    },
    partB: {
      status: 'done', date: DATE, title: 'Is our ruler straight?', pass: S.pass,
      facts: { rules: lines('ours.jsonl')[0].rules, found: B.clean.tp, cutins: B.clean.cutins, wrong: B.clean.fp, alarms: B.clean.tp + B.clean.fp, silenceP95Ms: B.clean.silence.p95Abs },
      question: 'How often is our rule right, and how exact is the measured silence?',
      finding: 'Not straight enough. Our rule did not reach the mark that we had set before the run.',
      plan: '', summary: [
        'The mark was: precision and recall of at least 0.95 on clean sound and on phone sound. Because we did not reach it, the upload is marked “experimental”.',
        'Precision, the share of alarms that are real: ' + of(B.clean.tp, B.clean.tp + B.clean.fp) + ' (' + f3(B.clean.precision) + ') on clean sound and ' + of(B.phone.tp, B.phone.tp + B.phone.fp) + ' (' + f3(B.phone.precision) + ') on phone sound.',
        'Recall, the share of cut-ins found: ' + of(B.clean.tp, B.clean.cutins) + ' (' + f3(B.clean.recall) + ') on both. It raised an alarm in all ' + B.clean.reachable.n + ' cut-ins within its reach. The other ' + byDesign + ' are outside its reach, so 0.95 was not possible. We knew that before the run and did not change the mark.',
        'The measured silence was wrong by ' + B.clean.silence.medianAbs + ' ms in the middle case on clean sound and ' + B.phone.silence.medianAbs + ' ms on phone sound. In 95 percent of the calls the error was at most ' + B.clean.silence.p95Abs + ' and ' + B.phone.silence.p95Abs + ' ms.'
      ],
      tables: [{
        caption: 'Our rule in four versions of the same ' + B.clean.calls + ' calls', columns: ['Measure', 'Clean', 'Phone', 'Phone, noise 20 dB', 'Phone, noise 10 dB'],
        rows: [['Alarms that are real', b => of(b.tp, b.tp + b.fp)], ['Cut-ins found, of all', b => of(b.tp, b.cutins)], ['Cut-ins found, within reach', b => of(b.reachable.found, b.reachable.n)], ['Error of the silence, middle case', b => b.silence.medianAbs + ' ms'],
          ['Error of the silence, 95 percent are below', b => b.silence.p95Abs + ' ms'], ['Calls refused', b => of(b.refused, b.calls)]].map(([name, f]) => [name, ...['clean', 'phone', 'phone-20db', 'phone-10db'].map(v => f(B[v]))]),
        note: 'The noise is 20 or 10 dB quieter than the caller. In the last version all ' + B['phone-10db'].warned + ' calls got a warning about noise.'
      }],
      notes: [
        'All ' + B.clean.controlsWrong + ' false alarms on clean sound are in English recordings (' + of(B.clean.controlsWrong, controlsEn) + ' English calls). The rule took other sound in the pause for speech. It measures loudness and cannot tell speech from a breath or a noise.',
        'In these ' + same.length + ' recordings the rule raised an alarm in both calls, with and without a cut-in. So ' + same.length + ' of the ' + B.clean.tp + ' hits do not show that it measured the pause.',
        B.clean.extra + ' more alarm was one bot sentence that was counted as two bot starts.',
        'A short “okay” or a breath while the bot gives a correct reply is counted as a cut-in. Our test had no such calls, so the real number of wrong alarms can be higher.',
        'After the run we added a mark to the page: “Short sound: listen”. It stands next to a cut-in that rests on a caller sound under 1 second. On these calls it marks ' + of(K.short.clean.wrongMarked, K.short.clean.wrong) + ' wrong alarms in the calls without a cut-in, and ' + of(K.short.clean.trueMarked, K.short.clean.true) + ' right ones.',
        'In ' + of(B.clean.kindsCutin.over, B.clean.tp) + ' found cut-ins on clean sound the rule said “Spoke over the caller” and not “Cut in on a pause”. The silence is then shown as 0.',
        'Part of the false alarms may come from our calls: we made the pauses longer with sound from the same pause, and in some recordings this sound was uneven.',
        'The noise in this test is steady. Real background sound changes and will be harder.'
      ]
    },
    partC: {
      status: 'partly run', date: DATE, title: 'Does a smart detector solve it?',
      question: 'How often does a model that listens for the end of a turn take a pause for the end?',
      facts: { taken: C.all.phonePause.finished, pauses: C.all.phonePause.n },
      finding: 'It does not solve it. In this small test Smart Turn v3.2 took ' + of(C.all.phonePause.finished, C.all.phonePause.n) + ' pauses inside a sentence for the end.',
      plan: '', summary: [
        of(C.all.phonePause.finished, C.all.phonePause.n) + ' is ' + pc(C.all.phonePause.share) + ', with a 95 percent interval from ' + range(C.all.phonePause.interval) + '. The model heard each sentence, in phone sound, up to 0.2 seconds after the pause began.',
        'It recognised ' + of(C.all.phoneEnd.finished, C.all.phoneEnd.n) + ' real ends (' + pc(C.all.phoneEnd.share) + ').',
        'This is a small version of the plan: 28 recordings per language, not 200.'
      ],
      tables: [{
        caption: '“Finished”, says the model. Phone sound', columns: ['Language', 'At a pause', '95 percent interval', 'At the real end'],
        rows: C.langs.map(l => [NAME[l.lang], of(l.phonePause.finished, l.phonePause.n), range(l.phonePause.interval) + ' %', of(l.phoneEnd.finished, l.phoneEnd.n)]),
        note: 'As recorded, without phone sound: ' + of(C.all.recordedPause.finished, C.all.recordedPause.n) + ' pauses and ' + of(C.all.recordedEnd.finished, C.all.recordedEnd.n) + ' real ends.'
      }],
      notes: [
        'Another study found 75.6 to 81.6 percent for English (see “Published research” below). We did a similar small test with a newer version of the model, with phone sound, in five languages.',
        'We tested the model alone, not a whole phone system. The other study also ran the whole system on 75 recordings and saw one premature stop. Its author writes that this was too few to decide.',
        'Some pauses are natural ends of a clause. A listener might also think that the speaker had finished.',
        'The people read sentences aloud. That is not how people talk on the phone.',
        'After the run we also cut ' + mid.length + ' other recordings in the middle of speech. The model said “finished” for ' + of(midDone, mid.length) + '. So on this kind of speech it says “finished” very often, not only at pauses.'
      ]
    }
  }
};
Object.values(results.parts).forEach(p => { if (p.plan === '') delete p.plan; });

/* put it into data-results.js between the head and the settings table, which are written by hand */
const file = path.join(root, 'data-results.js'), old = fs.readFileSync(file, 'utf8'), MARK = '  /* Written by measure/write-results.js from measure/raw. Do not edit by hand. */\n';
const from = old.indexOf(MARK), to = old.indexOf('  /* Documented silence settings.');
if (from < 0 || to < from) throw new Error('data-results.js has another form');
const body = JSON.stringify(results, null, 2).slice(2, -2).replace(/^( *)"(\w+)":/gm, '$1$2:').replace(/\[\n\s+("[^"\n]{0,60}",?\s+)+\]/g, m => m.replace(/\s*\n\s*/g, ' ').replace('[ ', '[').replace(' ]', ']')).replace(/\[\n\s+(\d+),\s+(\d+),\s+(\d+)\s+\]/g, '[$1, $2, $3]').replace(/\[\n\s+(\d+),\s+(\d+)\s+\]/g, '[$1, $2]').replace(/\[\n\s+((?:(?:null|\[[\d, ]+\]),?\s+)+)\]/g, (m, x) => '[' + x.trim().replace(/\s*\n\s*/g, ' ') + ']');
fs.writeFileSync(file, old.slice(0, from) + MARK + body + ',\n\n' + old.slice(to));

/* ---------- RESULTS.md ---------- */
const table = (cols, rows) => ['| ' + cols.join(' | ') + ' |', '|' + cols.map(() => '---').join('|') + '|', ...rows.map(r => '| ' + r.join(' | ') + ' |')].join('\n');
const fromData = t => '**' + t.caption + '**\n\n' + table(t.columns, t.rows) + (t.note ? '\n\n' + t.note : '');
const Ptab = results.parts, reach = B.clean.reachable, types = t => Object.entries(t).map(([k, v]) => v + ' × ' + k.replace('cutin ', '').replace('agent ', 'Agent Interruption, ').replace('user ', 'User Interruption, ').replace('_', ' ')).join('; ');
const sumOver = v => of(B[v].silence.over200, B[v].silence.n);
const md = `# Results of the measurement

Run on ${DATE}. The plan is in \`protocol.json\` (SHA-256 \`${protocolSha}\`). It was committed before the run.
All numbers come from the raw lines in \`raw/\`. \`score.js\` counts them, \`write-results.js\` writes this file and the measured part of \`data-results.js\`.

## In short

1. **${tool} recorded nobody as interrupting in ${of(de.nobody, de.n)} cut-ins, the caller in ${de.caller}, and the bot in ${de.bot}.** It does not say whose fault an interruption is. These numbers describe the grid we chose, not how often it happens in real calls.
2. **Our rule recorded the bot in ${of(own.bot, own.n)} cut-ins and missed ${own.nobody}.** It also gave ${of(A.ours.controls.bot, A.ours.controls.n)} false alarms. DeepEval gave ${of(A.deepeval.controls.bot + A.deepeval.controls.caller, A.deepeval.controls.n)}.
3. **Our rule did not reach the pass mark** (precision and recall of at least 0.95 on clean and on phone sound). Precision ${f3(B.clean.precision)} and ${f3(B.phone.precision)}, recall ${f3(B.clean.recall)} and ${f3(B.phone.recall)}. The upload is marked "experimental".
4. On the call "Hear it", the real DeepEval package records ${{ caller: 'the caller and not the bot', bot: 'the bot', nobody: 'nobody', both: 'both' }[hear.blamed]} as interrupting.
5. Smart Turn v3.2 took ${of(C.all.phonePause.finished, C.all.phonePause.n)} pauses inside a sentence for the end, on phone sound. This part is small: 28 recordings per language, not 200.

## What was measured

- Real speech from FLEURS (Google, test split, CC BY 4.0): people read sentences in English, German, French, Spanish and Polish. ${P.clips.lookedAt} clips looked at, ${P.clips.kept} kept, ${P.clips.leftOut} left out (${Object.entries(P.clips.reasons).map(([k, v]) => v + ': ' + k).join('; ')}).
- ${de.n} cut-in calls: 28 cells times 5 languages, one new clip per call. The clip's own pause was made longer. A bot starts in the pause.
- ${A.deepeval.controls.n} control calls: the same sound, but the bot starts only after the whole sentence.
- The true times are known, because we made the calls. The limits of speech come from Silero VAD, in steps of 32 ms.
- Callers in the ${de.n} clips: ${calls.filter(c => c.kind === 'cutin' && c.gender === 'MALE').length} men, ${calls.filter(c => c.kind === 'cutin' && c.gender === 'FEMALE').length} women. The bot voice is always of the other gender. In the 28 German calls the bot speaks another language, because the data had no German woman.
- The recorded pauses were ${Math.min(...calls.map(c => c.naturalPauseMs))} to ${Math.max(...calls.map(c => c.naturalPauseMs))} ms long before we changed them.

## Part A: who is recorded as interrupting?

- ${Ptab.partA.finding}
${Ptab.partA.summary.map(t => '- ' + t).join('\n')}

${fromData(blameTables[0])}

${fromData(blameTables[1])}

${fromData(blameTables[2])}

- What DeepEval reported: ${types(A.deepeval.types)}. Events away from the true place: ${A.deepeval.misplaced}.
- By the kind of bot: when the bot kept talking, DeepEval recorded the caller in ${of(A.deepeval.byBot[0].caller, A.deepeval.byBot[0].n)} and the bot in ${A.deepeval.byBot[0].bot}. When the bot stopped quickly, the caller in ${of(A.deepeval.byBot[1].caller, A.deepeval.byBot[1].n)} and the bot in ${A.deepeval.byBot[1].bot}.
- ${Ptab.partA.notes[2]} It follows from DeepEval's published rules: a caller interrupts if the bot has been talking for more than 0.5 s and both then talk for 1 s or more.
- By language, DeepEval recorded the caller in: ${A.deepeval.byLang.map(l => NAME[l.lang] + ' ' + of(l.caller, l.n)).join(', ')}.
- Phone sound (extra): DeepEval recorded the caller in ${AP.deepeval.cutins.caller}, the bot in ${AP.deepeval.cutins.bot}, nobody in ${AP.deepeval.cutins.nobody}, of ${AP.deepeval.cutins.n}, and ${of(AP.deepeval.controls.bot + AP.deepeval.controls.caller, AP.deepeval.controls.n)} false alarms. Our rule: the bot in ${of(AP.ours.cutins.bot, AP.ours.cutins.n)}, ${of(AP.ours.controls.bot, AP.ours.controls.n)} false alarms.
- Our reading of the rules (\`commonrule.js\`, with the speech parts from our analyser) gave the same answer as the real package in ${of(A.reading.sameAsPackage, A.reading.n)} calls on clean sound and ${of(AP.reading.sameAsPackage, AP.reading.n)} on phone sound. On its own it recorded the caller in ${A.reading.cutins.caller} cut-ins, the bot in ${A.reading.cutins.bot}, both in ${A.reading.cutins.both}, nobody in ${A.reading.cutins.nobody}, and ${of(A.reading.controls.bot + A.reading.controls.caller + A.reading.controls.both, A.reading.controls.n)} false alarms on clean sound. So it is close to the package, but not the same.

**The five calls of the page, through the real package**

${table(['Call', 'Who is recorded as interrupting', 'What was reported'], S.scripted.calls.map(c => [c.id, { caller: 'the caller', bot: 'the bot', nobody: 'nobody', both: 'both' }[c.blamed], c.events.map(e => e.type.replace('_', ' ') + ' at ' + e.start_time + ' s, both talk for ' + e.overlap_seconds + ' s').join('; ') || '-']))}

DeepEval ran without a model, a key or an account, in its deterministic mode. Its usage statistics were off. The script blocked the network for its own process and counted ${S.deepevalHead.networkAttempts.length + S.scripted.head.networkAttempts.length} attempts to connect.

## Part B: is our ruler straight?

**The pass mark was not reached.** Two reasons:

1. Recall. ${byDesign} of ${B.clean.cutins} cut-ins are outside the reach of the rule, so recall could be at most ${f3(reach.n / B.clean.cutins)}. This was written in the plan before the run, and the mark was not changed. Within reach the rule raised an alarm in ${of(reach.found, reach.n)} in all four versions (95 percent interval from ${pc(reach.interval[0])}).
2. Precision on clean sound was ${f3(B.clean.precision)}, just under 0.95. On phone sound it was ${f3(B.phone.precision)}.

${table(['Sound', 'Precision', 'Recall, all ' + B.clean.cutins, 'Recall within reach', 'False alarms in controls', 'Extra alarms', 'Warned', 'Refused'], Object.entries(B).map(([v, b]) => [VERSION[v], of(b.tp, b.tp + b.fp) + ' = ' + f3(b.precision), of(b.tp, b.cutins) + ' = ' + f3(b.recall), of(b.reachable.found, b.reachable.n), of(b.controlsWrong, b.controls), b.extra, of(b.warned, b.calls), of(b.refused, b.calls)]))}

**Error of the measured silence before the bot start, in ms**

${table(['Sound', 'Bot starts', 'Middle', '95 percent are below', 'Largest', 'Middle with sign', 'Error over 200 ms'], Object.entries(B).map(([v, b]) => [VERSION[v], b.silence.n, b.silence.medianAbs, b.silence.p95Abs, b.silence.maxAbs, (b.silence.medianSigned > 0 ? '+' : '') + b.silence.medianSigned, of(b.silence.over200, b.silence.n)]))}

A plus sign means: the rule measured more silence than there was. The largest errors are calls where the rule said "Spoke over the caller", which counts as a silence of 0.

**Error of the measured length of the pause, in ms (cut-in calls)**

${table(['Sound', 'Pauses measured', 'Middle', '95 percent are below', 'Largest'], Object.entries(B).map(([v, b]) => [VERSION[v], of(b.pause.n, b.cutins), b.pause.medianAbs, b.pause.p95Abs, b.pause.maxAbs]))}

${noPause} pauses were not measured on clean sound. Ten by design, because the bot turn ends inside them. One, en_us-12, because the rule took the sound in the pause for speech.

**By language, clean sound**

${table(['Language', 'Found within reach', 'False alarms', 'Silence error: middle', '95 percent are below'], B.clean.byLang.map(l => [NAME[l.lang], of(l.found, l.n), of(l.controlsWrong, l.controls), l.silence.medianAbs + ' ms', l.silence.p95Abs + ' ms']))}

**All misses and wrong alarms, clean sound**

- Missed (${own.nobody}, all by design): wait 0.5 or 0.6 s with a pause of 4 s, both kinds of bot, five languages. The rule called them "normal reply".
- Wrong alarms (${B.clean.controlsWrong}): ${B.clean.wrong.map(w => w.id + ' ("' + { over: 'spoke over the caller', cutin: 'cut in on a pause' }[w.as] + '")').join(', ')}.
- The same ${same.length} recordings with a cut-in: the rule raised an alarm there too, with a measured silence of ${[...new Set(sameSilence)].sort((a, b) => a - b).join(' or ')} ms and not 500 ms or more. So ${same.length} of the ${B.clean.tp} hits do not show that it measured the pause. They are right for the wrong reason.
- Extra alarm (${B.clean.extra}): es_419-00-cutin. The bot had a gap of 0.27 s inside its sentence, and the caller also stopped for a moment in this gap. The rule counted one bot turn as two, so it gave two cut-ins and not one.
- Right alarm, wrong name: ${of(B.clean.kindsCutin.over, B.clean.tp)} found cut-ins were called "spoke over the caller".
- On phone sound the wrong alarms were: ${B.phone.wrong.map(w => w.id).join(', ')}, and the same extra alarm.

**Why the wrong alarms? A look after the run, not part of the plan.** The rule measures loudness. It took other sound on the caller's channel for speech. We made the pauses longer with sound from the quietest stretch of the same pause. In ${of(uneven.length, fill.length)} clips this stretch has a moment more than 10 dB louder than its middle, and we then repeat it. It could be a breath or the end of a word. Nobody has listened to it. ${unevenWrong.length} of the ${wrong.length} wrong alarms are in these ${uneven.length} clips. The other ${wrong.length - unevenWrong.length} are in recordings with uneven room sound close to the threshold. So part of the error comes from our calls, and part from the rule. We cannot say how much. Real calls also have breaths and noises.

More noise gave fewer wrong alarms (${Object.values(B).map(b => b.fp).join(', ')} in the four versions). This is not a strength. We think steady noise raises the threshold, so that short sounds no longer count. The error of the silence grows at the same time.

**Not repaired.** We did not change \`analyser.js\` on these clips. A repair would need fresh recordings, and there are none within the download limit. Two things to repair later: sound that is not speech, and one bot turn counted as two.

## The checks around the rule: a look after the run

\`checks.js\` was written after the run. It decides if a recording can be judged at all, and which rows need an ear first. It does not change what the rule says about a bot start, so the numbers above stay valid for rules 1.0. All ${K.none.n} calls of the test, on clean and on phone sound, pass it without a refusal (${of(K.none.refused, K.none.n)} refused) and without a change of loudness (${of(K.none.louder, K.none.n)}). \`look-checks.js\` makes the numbers below. **We chose the limits on these same recordings, so this is not an independent test.**

**Sound that leaks from one channel into the other.** We joined the calls into ${K.long.n} longer calls of 8 calls each and added one channel to the other. Without a leak ${of(K.long.none.refused, K.long.n)} were refused and ${of(K.long.none.warned, K.long.n)} got a warning. In the short single calls ${of(K.none.echoWarned, K.none.n)} got the warning about an echo without any leak. They have only 1 to 3 seconds of bot speech, which is little for a comparison.

${table(['Leak', 'Level', 'Wrong number of cut-ins', 'Refused', 'Warned', 'Wrong and no word about it'], K.long.leaks.map(l => [l.name, l.db + ' dB', of(l.wrong, l.n), l.refused, l.warned, l.silent]))}

So from -20 dB on, no wrong result came without a refusal or a warning. A leak at -25 dB that comes 0.12 s later is still a problem. In ${K.overlap.n} calls where two people really talk at the same time, ${K.overlap.refused} were refused and ${K.overlap.warned} got the warning about an echo.

**Quiet channels.** We made all ${K.quiet.n} calls on phone sound quieter. The rule alone then measures the silence too long. The page now makes a channel under ${K.limits.quietDb} dB louder first.

${table(['Made quieter by', 'Refused of ' + K.quiet.n + ', rule alone', 'With checks.js', 'Cut-ins found of 140, rule alone', 'With checks.js', 'Error of the silence, middle case, rule alone', 'With checks.js'], K.quiet.rows.map(r => [r.db ? -r.db + ' dB' : 'not changed', r.alone.refused, r.checked.refused, r.alone.found, r.checked.found, r.alone.medianAbs == null ? '-' : r.alone.medianAbs + ' ms', r.checked.medianAbs + ' ms']))}

**Short sounds.** The page marks a cut-in that rests on a caller sound under 1 second. On clean sound these were ${of(K.short.clean.trueMarked, K.short.clean.true)} right alarms and ${of(K.short.clean.wrongMarked, K.short.clean.wrong)} wrong alarms in the calls without a cut-in. The rule still counts them as cut-ins. A short “okay” or a breath while the bot gives a correct reply is also counted as a cut-in. No call of the test has a caller sound after the bot start in a correct reply, so the real number of wrong alarms can be higher.

## Part C: does a smart detector solve it?

**Partly run: 28 recordings per language. The plan asked for 200.**

${table(['Language', 'Pause judged finished, phone sound', '95 percent interval', 'Real end judged finished, phone sound', 'Pause, as recorded', 'Real end, as recorded'], C.langs.map(l => [NAME[l.lang], of(l.phonePause.finished, l.phonePause.n) + ' = ' + pc(l.phonePause.share), range(l.phonePause.interval) + ' percent', of(l.phoneEnd.finished, l.phoneEnd.n), of(l.recordedPause.finished, l.recordedPause.n), of(l.recordedEnd.finished, l.recordedEnd.n)]).concat([['All', of(C.all.phonePause.finished, C.all.phonePause.n) + ' = ' + pc(C.all.phonePause.share), range(C.all.phonePause.interval) + ' percent', of(C.all.phoneEnd.finished, C.all.phoneEnd.n), of(C.all.recordedPause.finished, C.all.recordedPause.n), of(C.all.recordedEnd.finished, C.all.recordedEnd.n)]]))}

- The model: Smart Turn v3.2 CPU with Pipecat's own feature file. "Finished" means a result over 0.5. In Pipecat a pause that is judged unfinished is still closed after 3 s.
- In ${of(C.shortEnds, C.all.phoneEnd.n)} recordings the file ended less than 0.2 s after the end of speech.
- This is similar to what the asr-age-gap study did in English with Smart Turn v3 (75.6 to 81.6 percent of 1,345 pauses). We used version 3.2, phone sound and five languages, and far fewer pauses. The same study also ran the whole Pipecat system on 75 recordings and saw one premature stop. Its author writes that this was too few to decide. We did not test a whole system. The intervals of our five languages overlap. We cannot say that one language is worse than another.
- Some pauses are natural ends of a clause, where a listener might also think that the speaker had finished.
- **A look after the run, not part of the plan:** we cut ${mid.length} other recordings in the middle of speech. The model said "finished" for ${of(midDone, mid.length)}, and for ${of(midEnd, mid.length)} at the real end. So on this kind of speech it says "finished" very often, not only at pauses. We used the model as Pipecat does, but we did not run the whole Pipecat program.

## What we did differently from the plan

${results.deviations.map(t => '- ' + t).join('\n')}
- The spec does not say how long the second kind of bot may talk. We read it as written: it always stops 0.8 s after the caller goes on, so it talks for up to 4.3 s. This was in the plan before the run.
- The plan, and earlier versions of this page, speak of whose fault a cut-in is. DeepEval records who interrupted, not whose fault it is, so we changed the word in the page and in this file. No number changed.
- The counting script was fixed before the run. The script that writes these sentences was written after it.

## What these numbers do not show

- How often cut-ins happen in real calls. We chose the waits and the pauses.
- Anything about people who stutter, people with dysarthria or people after a stroke. The speakers read sentences aloud. The data set does not say if any of them has a speech disability. No person with a speech disability has tested this yet.
- How the rule works on real phone calls. The calls are made from recordings: two separate channels, no echo, one bot start per call, steady noise.
- What happens when a caller says “okay” or breathes while the bot gives a correct reply. The rule counts this as a cut-in, and our test had no such calls.
- Whether DeepEval is good or bad. It follows its own published rules, and it does not promise to find a bot that jumps into a pause. We tested two of its metrics, one version, default settings, without its paid second check.
- What an operator uses. We called no operator.
- A caller who gives up after a cut-in, or who stays silent until the bot has finished. Our rule does not find these.

## Run it again

\`\`\`
python -I -X utf8 measure/build-calls.py --fleurs DIR --sound SOUND --out measure/raw/calls.jsonl
node measure/run-ours.js --calls measure/raw/calls.jsonl --sound SOUND --out measure/raw/ours.jsonl
XDG_CACHE_HOME=CACHE python -I -X utf8 measure/run-deepeval.py --calls measure/raw/calls.jsonl --sound SOUND --versions clean phone --out measure/raw/deepeval.jsonl
XDG_CACHE_HOME=CACHE python -I -X utf8 measure/run-deepeval.py --scripted data-calls.js --out measure/raw/deepeval-scripted.jsonl
python -I -X utf8 measure/run-smartturn.py --fleurs DIR --smartturn MODEL --out measure/raw/smartturn.jsonl
python -I -X utf8 measure/after-run.py --fleurs DIR --smartturn MODEL --out measure/raw/after-run.jsonl
node measure/look-checks.js --calls measure/raw/calls.jsonl --sound SOUND --out measure/raw/checks-look.json
node measure/write-results.js
\`\`\`

The recordings and the models are not in this folder. Versions and checksums are in \`protocol.json\` and in the first line of each raw file.
`;
fs.writeFileSync(path.join(__dirname, 'RESULTS.md'), md);
console.log('written');
