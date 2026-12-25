/* Let Me Finish: the call analyser. Fixed arithmetic, no AI.
   Classic script. In a page it is window.LMF, in Node it is module.exports. All times are in milliseconds.
   The steps are listed in README.md ("The rules"). Change RULES when you change a rule. */
(function (root) {
  'use strict';
  var RULES = '1.0';
  var P = {
    hopMs: 10, winMs: 20,                          // one level value every 10 ms, over a 20 ms window
    floorPct: 10, floorMinDb: -75,                 // background noise: 10th percentile of the levels
    aboveFloorDb: 8, minAbsDb: -50, relPeakDb: 35, // speech threshold: the highest of three values
    offHystDb: 3, onFrames: 3, hangMs: 180, minSegMs: 80,
    echoDb: 20,                                    // ignore a step when the other channel is this much louder
    turnGapMs: 1000,                               // bot speech closer than this is one bot turn
    overMs: 100, resumeMs: 3000, minPauseMs: 200,
    refuseDb: 12, warnDb: 20                       // speech minus background: refuse below 12, warn below 20
  };

  function levels(x, sr) {
    var hop = Math.round(sr * P.hopMs / 1000), win = Math.round(sr * P.winMs / 1000);
    var n = Math.max(0, Math.floor((x.length - win) / hop) + 1), out = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      var a = i * hop, mean = 0, sum = 0, k, d;
      for (k = 0; k < win; k++) mean += x[a + k];
      mean /= win;
      for (k = 0; k < win; k++) { d = x[a + k] - mean; sum += d * d; }
      out[i] = 10 * Math.log10(sum / win + 1e-12);
    }
    return out;
  }

  function pct(a, p) {
    var b = Float32Array.from(a).sort();
    return b.length ? b[Math.min(b.length - 1, Math.floor(b.length * p / 100))] : -120;
  }

  function median(a) {
    if (!a.length) return null;
    var b = a.slice().sort(function (x, y) { return x - y; }), m = b.length >> 1;
    return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
  }

  /* Speech parts of one channel. other = levels of the other channel, for the echo guard. */
  function segments(lv, other) {
    var floor = Math.max(P.floorMinDb, pct(lv, P.floorPct));
    var on = Math.max(floor + P.aboveFloorDb, P.minAbsDb, pct(lv, 98) - P.relPeakDb), off = on - P.offHystDb;
    var hang = Math.round(P.hangMs / P.hopMs), segs = [], active = false, run = 0, quiet = 0, start = 0;
    for (var i = 0; i < lv.length; i++) {
      var v = lv[i];
      if (other && other[i] - v > P.echoDb) v = -120;
      if (!active) {
        run = v > on ? run + 1 : 0;
        if (run >= P.onFrames) { active = true; start = i - P.onFrames + 1; quiet = 0; }
      } else {
        quiet = v < off ? quiet + 1 : 0;
        if (quiet >= hang) { segs.push([start * P.hopMs, (i - quiet + 1) * P.hopMs]); active = false; run = 0; }
      }
    }
    if (active) segs.push([start * P.hopMs, (lv.length - quiet) * P.hopMs]);
    return segs.filter(function (s) { return s[1] - s[0] >= P.minSegMs; });
  }

  /* Bot speech closer than the gap is one turn, unless the caller finished saying something in between. */
  function merge(segs, gap, other) {
    var out = [];
    segs.forEach(function (x) {
      var last = out[out.length - 1];
      var split = last && other.some(function (c) { return c[1] > last[1] && c[1] <= x[0]; });
      if (last && x[0] - last[1] < gap && !split) last[1] = x[1]; else out.push([x[0], x[1]]);
    });
    return out;
  }

  /* Can this channel be judged? reason: 'silent' = no sound to speak of, 'noisy' = speech too close to the background. */
  function quality(lv) {
    var loud = pct(lv, 98), range = loud - pct(lv, P.floorPct);
    var q = { rangeDb: Math.round(range), loudDb: Math.round(loud), verdict: 'ok' };
    if (loud < P.minAbsDb) { q.verdict = 'refuse'; q.reason = 'silent'; }
    else if (range < P.refuseDb) { q.verdict = 'refuse'; q.reason = 'noisy'; }
    else if (range < P.warnDb) q.verdict = 'warn';
    return q;
  }

  /* What happened at each bot start.
     cutin: caller was silent, then went on while the bot was talking. over: caller was speaking.
     normal: a reply. opening: caller has not spoken yet. reprompt: bot spoke again before the caller did. */
  function judge(caller, bot) {
    var prevEnd = -1;
    return bot.map(function (t) {
      var B = t[0], E = t[1], over = null, last = null, next = null;
      caller.forEach(function (s) {
        if (s[0] < B - P.overMs && s[1] > B) over = s; else if (s[1] <= B) last = s;
        if (!next && s[0] >= B - P.overMs && s[0] < E) next = s;
      });
      var e = { botStart: B, botEnd: E, silenceMs: null, kind: 'normal' };
      if (over) { e.kind = 'over'; e.silenceMs = 0; }
      else if (!last) e.kind = 'opening';
      else if (last[1] <= prevEnd) { e.kind = 'reprompt'; e.silenceMs = B - prevEnd; }
      else {
        e.silenceMs = B - last[1];
        if (next && next[0] - B <= P.resumeMs) { e.kind = 'cutin'; e.resumedAfterMs = next[0] - B; }
      }
      prevEnd = E;
      return e;
    });
  }

  /* Gaps inside the caller's own turn. It is a change of turn, not a pause, when a bot turn ends inside the gap,
     or when the caller only made a sound during a bot turn that was not a cut-in. */
  function innerPauses(caller, bot, events) {
    var out = [];
    for (var i = 1; i < caller.length; i++) {
      var g0 = caller[i - 1][1], g1 = caller[i][0];
      if (g1 - g0 < P.minPauseMs) continue;
      var turn = bot.some(function (t, k) {
        if (t[1] > g0 && t[1] <= g1 + P.overMs) return true;
        return t[0] < g0 && t[1] > g1 && events[k].kind !== 'cutin' && events[k].kind !== 'over';
      });
      if (!turn) out.push({ at: g0, ms: g1 - g0 });
    }
    return out;
  }

  function analyse(caller, bot, sr) {
    var lc = levels(caller, sr), lb = levels(bot, sr);
    var c = segments(lc, lb), speech = segments(lb, lc), b = merge(speech, P.turnGapMs, c), ev = judge(c, b);
    return {
      rules: RULES, durationMs: Math.round(Math.max(caller.length, bot.length) / sr * 1000),
      quality: { caller: quality(lc), bot: quality(lb) },
      caller: c, botSpeech: speech, bot: b, events: ev, pauses: innerPauses(c, b, ev)
    };
  }

  /* One recording saved twice, as two equal channels, cannot be judged. */
  function sameSound(a, b) {
    var ab = 0, aa = 0, bb = 0;
    for (var i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; }
    return aa > 0 && bb > 0 && Math.abs(ab) / Math.sqrt(aa * bb) > 0.98;
  }

  function ruleSays(kind) { return kind === 'cutin' || kind === 'over' ? 'cutin' : 'not'; }

  /* The rule fills in each row, the tester has the last word: decisions[i] is 'cutin', 'not', 'unsure' or empty.
     waits = what the what-if sums use: pauses inside a turn. ms is Infinity when no wait is known to help. */
  function review(res, decisions) {
    decisions = decisions || [];
    var rows = res.events.map(function (e, i) {
      var rule = ruleSays(e.kind), final = decisions[i] || rule;
      return { index: i, botStart: e.botStart, botEnd: e.botEnd, silenceMs: e.silenceMs, kind: e.kind, rule: rule, final: final, changed: final !== rule };
    });
    var waits = res.pauses.map(function (p) { return { at: p.at, ms: p.ms }; });
    function holding(B) { return waits.findIndex(function (p) { return p.at <= B && p.at + p.ms >= B - P.overMs; }); }
    rows.forEach(function (r) {
      var k = holding(r.botStart);
      if (r.final !== 'cutin') { if (r.kind === 'cutin' && k >= 0) waits.splice(k, 1); return; }
      if (r.kind === 'cutin') return;
      var next = res.caller.filter(function (s) { return s[0] >= r.botStart; })[0];
      if (r.kind === 'normal' && next) { if (k < 0) waits.push({ at: r.botStart - r.silenceMs, ms: next[0] - r.botStart + r.silenceMs }); }
      else waits.push({ at: r.botStart, ms: Infinity });
    });
    waits.sort(function (a, b) { return a.at - b.at; });
    function silences(kind, final) {
      return rows.filter(function (r) { return r.kind === kind && r.final === final; }).map(function (r) { return r.silenceMs; });
    }
    var replies = silences('normal', 'not'), from = 'replies';
    if (!replies.length) { replies = silences('cutin', 'cutin'); from = replies.length ? 'cut-ins' : null; }
    return {
      rows: rows, waits: waits, waitMs: median(replies), waitFrom: from, waitCount: replies.length,
      cutIns: rows.filter(function (r) { return r.final === 'cutin'; }).length,
      unsure: rows.filter(function (r) { return r.final === 'unsure'; }).length,
      changed: rows.filter(function (r) { return r.changed; }).length
    };
  }

  /* What if the bot always waited T? Every pause of T or longer is a cut-in. */
  function whatIf(waits, T) { return waits.filter(function (p) { return p.ms >= T; }).length; }
  /* What if it waited T0, and T1 for the rest of the call after the first cut-in? */
  function patientAfterOne(waits, T0, T1) {
    var hit = 0;
    waits.forEach(function (p) { if (p.ms >= (hit ? T1 : T0)) hit++; });
    return hit;
  }

  var api = { RULES: RULES, P: P, levels: levels, segments: segments, quality: quality, analyse: analyse, sameSound: sameSound,
              ruleSays: ruleSays, review: review, whatIf: whatIf, patientAfterOne: patientAfterOne, median: median };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LMF = api;
})(this);
