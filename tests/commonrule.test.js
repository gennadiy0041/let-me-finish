'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const C = require('../commonrule.js');
const s = a => a.map(([x, y]) => [x * 1000, y * 1000]);
const found = (caller, bot) => C.judge(s(caller), s(bot)).map(e => [e.blamed, e.type, e.at / 1000]);

/* The two example calls in the documentation, rebuilt from their tables. */
test('example call for the caller rule', () => {
  const bot = [[1, 3], [6.4, 10.6], [12, 16]];
  const caller = [[0, 0.8], [3.6, 5.8], [7.4, 7.8], [9, 10.2], [13.4, 16.4], [17.6, 19]];
  assert.deepEqual(found(caller, bot).filter(e => e[0] === 'caller'), [['caller', 'false start', 9], ['caller', 'talk-over', 13.4]]);
});
test('example call for the bot rule', () => {
  const caller = [[2, 5], [9, 12], [16, 19.6]];
  const bot = [[0.2, 1.5], [5.8, 8], [10.8, 11.8], [13, 15], [17.6, 20.5], [22, 23]];
  assert.deepEqual(found(caller, bot).filter(e => e[0] === 'bot'), [['bot', 'false start', 10.8], ['bot', 'talk-over', 17.6]]);
});
test('a bot jumps into a pause of 2 s after 0.6 s and keeps talking: the caller gets the blame', () => {
  assert.deepEqual(found([[0, 3], [5, 7.5]], [[3.6, 6.6]]), [['caller', 'talk-over', 5]]);
});
test('the caller goes on 0.5 s after the bot: nobody, unless the bot stops quickly, then the bot', () => {
  assert.deepEqual(found([[0, 3], [4, 6.5]], [[3.5, 6.5]]), []);
  assert.deepEqual(found([[0, 3], [4, 6.5]], [[3.5, 4.8]]), [['bot', 'false start', 3.5]]);
});
test('a long line with short gaps is judged once, and a sound under 1 s is not a line', () => {
  assert.deepEqual(found([[0, 3], [5, 7], [7.4, 8.4]], [[3.6, 9]]), [['caller', 'talk-over', 5]]);
  assert.deepEqual(found([[0, 3], [5, 5.5]], [[3.6, 9]]), []);
});
test('sample calls by their true times: hurried blames the caller, patient blames nobody', () => {
  require('../data-calls.js');
  const by = {};
  globalThis.LMF_CALLS.calls.forEach(c => { by[c.id] = C.judge(c.truth.caller, c.truth.bot).map(e => e.blamed); });
  assert.deepEqual(by['hear-hurried'], ['caller']);
  assert.deepEqual(by['hear-patient'], []);
  assert.deepEqual(by['sample-hurried'], ['caller']);
  assert.deepEqual(by['sample-patient'], []);
});
