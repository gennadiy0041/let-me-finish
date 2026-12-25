/* Run the page's own analyser.js and commonrule.js on the calls. One line per call and version of the sound.
   node measure/run-ours.js --calls measure/raw/calls.jsonl --sound DIR --out measure/raw/ours.jsonl */
'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const A = require('../analyser.js'), C = require('../commonrule.js');
const arg = n => process.argv[process.argv.indexOf('--' + n) + 1];
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const fileSha = f => sha(fs.readFileSync(path.join(__dirname, f)));

/* Only the plain 16-bit stereo files that build-calls.py writes: a head of 44 bytes, then the samples. */
function read(b) {
  if (b.toString('latin1', 0, 4) !== 'RIFF' || b.readUInt16LE(22) !== 2 || b.readUInt16LE(34) !== 16 || b.toString('latin1', 36, 40) !== 'data') throw new Error('not the expected WAV file');
  const n = b.readUInt32LE(40) / 4, x = [new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) for (const k of [0, 1]) x[k][i] = b.readInt16LE(44 + 4 * i + 2 * k) / 32768;
  return { sr: b.readUInt32LE(24), caller: x[0], bot: x[1] };
}

const calls = fs.readFileSync(arg('calls'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
const out = [{ head: true, date: new Date().toISOString(), node: process.version, rules: A.RULES, analyserSha256: fileSha('../analyser.js'), commonruleSha256: fileSha('../commonrule.js'), scriptSha256: fileSha('run-ours.js') }];
for (const version of Object.keys(calls[0].sha256)) for (const c of calls) {
  const b = fs.readFileSync(path.join(arg('sound'), version, c.id + '.wav'));
  if (sha(b) !== c.sha256[version]) throw new Error('changed file: ' + version + '/' + c.id);
  const w = read(b), r = A.analyse(w.caller, w.bot, w.sr);
  out.push({ id: c.id, version, quality: r.quality, events: r.events, pauses: r.pauses, caller: r.caller, botSpeech: r.botSpeech, common: C.judge(r.caller, r.botSpeech) });
}
fs.writeFileSync(arg('out'), out.map(r => JSON.stringify(r)).join('\n') + '\n');
console.log(out.length - 1, 'lines');
