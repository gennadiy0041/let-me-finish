/* Let Me Finish: the checks around the rule. Fixed arithmetic, no AI.
   They decide if a recording can be judged at all, and which rows need an ear first. They never change what the rule says about a bot start.
   The rule itself is in analyser.js. That file is the one we measured, so it stays as it is.
   Classic script. In a page it is window.LMFChecks, in Node it is module.exports. */
(function (root) {
  'use strict';
  var CHECKS = '1.0';
  var P = {
    quietDb: -35, silentDb: -60, targetDb: -22,        // a channel under quietDb is made louder first, to the middle level of our test calls
    smoothSteps: 5, lagSteps: 40, windowDb: 6,         // one channel "follows" the other: the same distance in dB, up to 0.4 s later
    sharedTime: 0.45, sharedFollow: 0.4,              // both channels have sound at the same time, and one follows the other
    followBot: 0.6, followCaller: 0.4,                 // or one follows the other most of the time: from here on we do not judge
    echoBot: 0.3, echoCaller: 0.3,                     // from here on we warn
    shortMs: 1000, joinMs: 1000                        // a caller sound shorter than this can be an "okay" or a breath
  };

  function smooth(lv, k) {
    var n = lv.length, sum = new Float64Array(n + 1), out = new Float32Array(n), h = k >> 1, i;
    for (i = 0; i < n; i++) sum[i + 1] = sum[i] + Math.pow(10, lv[i] / 10);
    for (i = 0; i < n; i++) { var a = Math.max(0, i - h), b = Math.min(n, i + h + 1); out[i] = 10 * Math.log10((sum[b] - sum[a]) / (b - a) + 1e-12); }
    return out;
  }
  function mask(segs, n, hop) {
    var m = new Uint8Array(n);
    segs.forEach(function (s) { for (var i = Math.max(0, s[0] / hop); i < s[1] / hop && i < n; i++) m[i] = 1; });
    return m;
  }
  /* The share of the speech time of x in which y has sound too and stays at one distance from x. Two people who talk at the same time do not do this. */
  function follows(lx, ly, mx, my) {
    var total = 0, best = 0, n = Math.min(lx.length, ly.length), i;
    for (i = 0; i < n; i++) total += mx[i];
    if (!total) return 0;
    for (var lag = 0; lag <= P.lagSteps; lag++) {
      var count = new Uint32Array(160), run = 0, d;
      for (i = 0; i + lag < n; i++) if (mx[i] && my[i + lag]) { d = Math.floor(ly[i + lag] - lx[i]) + 80; if (d >= 0 && d < 160) count[d]++; }
      for (d = 0; d < 160; d++) { run += count[d] - (d >= P.windowDb ? count[d - P.windowDb] : 0); if (run > best) best = run; }
    }
    return best / total;
  }
  /* How long does the caller speak around this bot start? Parts less than 1 s apart are one line. */
  function lineMs(caller, e) {
    var over = e.kind === 'over', B = e.botStart, k = -1, i;
    for (i = 0; i < caller.length && k < 0; i++) if (over ? caller[i][0] < B && caller[i][1] > B : caller[i][0] >= B - 100) k = i;
    if (k < 0) return 0;
    var a = caller[k][0], b = caller[k][1];
    for (i = k + 1; i < caller.length && caller[i][0] - b < P.joinMs; i++) b = caller[i][1];
    if (over) for (i = k - 1; i >= 0 && a - caller[i][1] < P.joinMs; i--) a = caller[i][0];
    return b - a;
  }
  function louder(x, db) {
    if (!db) return x;
    var g = Math.pow(10, db / 20), out = new Float32Array(x.length);
    for (var i = 0; i < x.length; i++) out[i] = x[i] * g;
    return out;
  }

  /* A is analyser.js. The result has the result of the rule in res, and:
     gainDb   how much louder each channel was made before the rule looked at it
     refuse   [] or a list of { side, reason }: 'silent', 'noisy', 'shared' (side is null). With a refusal nothing is judged.
     warn     a list of { side, reason }: 'noisy', 'quiet', 'echo'
     short    the numbers of the alarms that rest on a caller sound under 1 second
     callerFirst  true when the channel taken as the caller speaks before the other one */
  function look(A, caller, bot, sr) {
    var out = { gainDb: { caller: 0, bot: 0 }, refuse: [], warn: [], short: [], shared: null, callerFirst: false }, x = { caller: caller, bot: bot };
    ['caller', 'bot'].forEach(function (k) {
      var loud = A.quality(A.levels(x[k], sr)).loudDb;
      if (loud < P.silentDb) out.refuse.push({ side: k, reason: 'silent' });
      else if (loud < P.quietDb) { out.gainDb[k] = P.targetDb - loud; out.warn.push({ side: k, reason: 'quiet' }); }
      x[k] = louder(x[k], out.gainDb[k]);
    });
    var res = out.res = A.analyse(x.caller, x.bot, sr);
    if (out.refuse.length) return out;
    ['caller', 'bot'].forEach(function (k) {
      if (res.quality[k].verdict === 'refuse') out.refuse.push({ side: k, reason: 'noisy' });
      if (res.quality[k].verdict === 'warn') out.warn.push({ side: k, reason: 'noisy' });
    });
    if (out.refuse.length) return out;
    var lc = A.levels(x.caller, sr), lb = A.levels(x.bot, sr), n = Math.min(lc.length, lb.length), hop = A.P.hopMs;
    var mc = mask(res.caller, n, hop), mb = mask(res.botSpeech, n, hop), any = 0, both = 0;
    for (var i = 0; i < n; i++) { any += mc[i] | mb[i]; both += mc[i] & mb[i]; }
    lc = smooth(lc, P.smoothSteps); lb = smooth(lb, P.smoothSteps);
    var s = out.shared = { time: any ? both / any : 0, bot: follows(lb, lc, mb, mc), caller: follows(lc, lb, mc, mb) };
    if ((s.time >= P.sharedTime && Math.max(s.bot, s.caller) >= P.sharedFollow) || s.bot >= P.followBot || s.caller >= P.followCaller) out.refuse.push({ side: null, reason: 'shared' });
    else if (s.bot >= P.echoBot || s.caller >= P.echoCaller) out.warn.push({ side: null, reason: 'echo' });
    out.callerFirst = !!res.caller.length && (!res.botSpeech.length || res.caller[0][0] < res.botSpeech[0][0]);
    res.events.forEach(function (e, j) { if (A.ruleSays(e.kind) === 'cutin' && lineMs(res.caller, e) < P.shortMs) out.short.push(j); });
    return out;
  }

  var api = { CHECKS: CHECKS, P: P, look: look, lineMs: lineMs };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LMFChecks = api;
})(this);
