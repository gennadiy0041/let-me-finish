/* Our reading of the interruption rules in DeepEval's public documentation (docs v4.3.7, read on 25 December 2026):
     https://deepeval.com/docs/metrics-agent-interruption
     https://deepeval.com/docs/metrics-user-interruption
   This is written from the documentation. It is not DeepEval's code. Input: speech parts [[start, end], ...] in ms. */
(function (root) {
  'use strict';
  function overlap(segs, a, b) {
    return segs.reduce(function (t, s) { return t + Math.max(0, Math.min(s[1], b) - Math.max(s[0], a)); }, 0);
  }
  /* A new line or start needs at least 1 second of one's own silence before it. */
  function join(segs, gap) {
    var out = [];
    segs.forEach(function (s) {
      var last = out[out.length - 1];
      if (last && s[0] - last[1] < gap) last[1] = s[1]; else out.push([s[0], s[1]]);
    });
    return out;
  }
  function judge(caller, bot, maxSilence) {
    maxSilence = maxSilence || 4000;
    var out = [], lines = join(caller, 1000), starts = join(bot, 1000);
    starts.forEach(function (t) {                                   // agent interruption
      var B = t[0], E = t[1];
      if (!caller.some(function (s) { return s[0] < B; })) return;  // the opening line is not counted
      var talking = overlap(caller, B - 300, B) >= 200;
      var collides = caller.some(function (s) { return s[0] >= B && s[0] <= B + 500; });
      var prev = caller.filter(function (s) { return s[1] <= B; }).pop(), silent = prev ? B - prev[1] : Infinity;
      var falseStart = (talking || (collides && silent <= maxSilence)) && E - B <= 1500;
      var talkOver = talking && overlap(caller, B, E) >= 1000;
      if (falseStart || talkOver) out.push({ at: B, blamed: 'bot', type: falseStart ? 'false start' : 'talk-over' });
    });
    lines.forEach(function (l) {                                    // user interruption
      var S = l[0], E = l[1];
      if (E - S < 1000) return;                                     // shorter sounds are not a line
      var floor = starts.some(function (t) { return t[0] < S - 500 && t[1] > S; }) && overlap(bot, S - 300, S) >= 200;
      if (!floor) return;
      var falseStart = E - S <= 1500, talkOver = overlap(bot, S, E) >= 1000;
      if (falseStart || talkOver) out.push({ at: S, blamed: 'caller', type: falseStart ? 'false start' : 'talk-over' });
    });
    return out;
  }
  var api = { judge: judge };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LMFCommon = api;
})(this);
