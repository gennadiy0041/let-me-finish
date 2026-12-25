/* Draws a call as two lanes on one time axis, wrapped into lines like a page of music.
   Caller above the axis (solid), bot below it (hatched). Silence is drawn as a measured distance.
   draw() returns { html, rows } and touches no page, so Node can test it. Colours come from the CSS variables --ink, --bg and --cut. */
(function (root) {
  'use strict';
  var serial = 0;
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function secs(ms) { return (Math.round(ms / 100) / 10).toFixed(1); }
  /* 0:07.8 */
  function clock(ms, whole) {
    var t = whole ? Math.round(ms / 1000) : Math.round(ms / 100) / 10, m = Math.floor(t / 60), s = t - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + (whole ? s : s.toFixed(1));
  }
  function n1(v) { return Math.round(v * 10) / 10; }

  /* Measured silences: the caller's own pauses, and the wait before each bot start. */
  function distances(m) {
    var waits = m.events.filter(function (e) { return e.silenceMs > 0 && e.kind !== 'reprompt'; })
      .map(function (e) { return { from: e.botStart - e.silenceMs, to: e.botStart }; });
    return { pauses: m.pauses.map(function (p) { return { from: p.at, to: p.at + p.ms }; }), waits: waits };
  }

  /* Where may a new line start? Just before somebody speaks, but never inside a measured silence.
     Second choice: exactly where a measured silence begins. */
  function breaks(m) {
    var d = distances(m), all = d.pauses.concat(d.waits), end = 0, good = [], fair = all.map(function (x) { return x.from; });
    m.caller.concat(m.botSpeech).sort(function (a, b) { return a[0] - b[0]; }).forEach(function (s) {
      var gap = s[0] - end;
      if (end && gap >= 250) {
        var at = s[0] - Math.min(200, gap / 2);
        if (!all.some(function (x) { return x.from < at && x.to > at; })) good.push(at);
      }
      end = Math.max(end, s[1]);
    });
    return { good: good, fair: fair, end: end };
  }

  function split(m, span) {
    var b = breaks(m), end = Math.min(b.end + 300, Math.max(m.durationMs, b.end)), from = 0, rows = [];
    function lastIn(list) { return list.filter(function (t) { return t > from + span * 0.3 && t <= from + span; }).pop(); }
    while (end - from > span) {
      var at = lastIn(b.good) || lastIn(b.fair) || from + span;
      rows.push({ from: from, to: at });
      from = at;
    }
    rows.push({ from: from, to: end });
    return rows;
  }

  /* As few lines as the smallest scale allows, then the largest scale that keeps that number of lines. */
  function layout(m, width, minPps, maxPps) {
    var span = width / minPps * 1000, rows = split(m, span), s, r;
    for (s = span * 0.98; s > span * 0.4; s *= 0.98) { r = split(m, s); if (r.length > rows.length) break; rows = r; }
    var longest = Math.max.apply(null, rows.map(function (x) { return x.to - x.from; }));
    var pps = Math.min(maxPps, width / longest * 1000);
    return { rows: rows, pps: pps };
  }

  function wrap(text, max, measure) {
    var lines = [''];
    text.split(' ').forEach(function (w) {
      var l = lines[lines.length - 1], t = l ? l + ' ' + w : w;
      if (l && measure(t) > max) lines.push(w); else lines[lines.length - 1] = t;
    });
    return lines;
  }

  /* m: result of LMF.analyse. o: { width, unit (1 = 16 px text), cuts: {index: 'cutin' | 'unsure'}, captions, measure(text, px),
     compact, low (thin lanes for a low window), window: { from, to } (one line with only this part of the call) } */
  function draw(m, o) {
    var u = o.unit || 1, W = Math.max(200, o.width), wide = !o.compact && W >= 700 * u;
    var measure = o.measure || function (t, px) { return t.length * px * 0.52; };
    var gut = wide ? 84 * u : 0, small = (wide ? 15 : 12.5) * u;
    var long = m.durationMs > 90000, L = o.window ? { rows: [o.window], pps: Math.min(160, (W - gut) / (o.window.to - o.window.from) * 1000) } : layout(m, W - gut, (long ? 20 : wide ? 44 : 27) * (u > 1 ? Math.min(u, 1.5) : 1), 160), pps = L.pps;
    var bar = (wide ? (L.rows.length < 3 && !o.low ? 66 : 38) : 30) * u, axis = (wide ? 30 : 21) * u;
    var d = distances(m), cuts = o.cuts || {}, id = 'lmf-hatch-' + (++serial);

    /* words above and below the lanes, only when there is room */
    var words = null, line = small * 1.25;
    if (wide && o.captions && pps >= 52) {
      words = { caller: [], bot: [], c: 0, b: 0 };
      ['caller', 'bot'].forEach(function (who) {
        var list = o.captions.filter(function (q) { return q.who === who; });
        list.forEach(function (q, i) {
          var row = L.rows.filter(function (r) { return q.start < r.to; })[0] || L.rows[L.rows.length - 1];
          var until = Math.min(list[i + 1] ? list[i + 1].start : Infinity, row.from + (W - gut) / pps * 1000);
          var lines = wrap(q.text, (until - q.start) * pps / 1000 - 10, function (t) { return measure(t, small); });
          var near = (who === 'caller' ? m.caller : m.botSpeech).filter(function (g) { return !q.kind && Math.abs(g[0] - q.start) < 250; })[0];
          words[who].push({ at: near ? near[0] : q.start, lines: lines, pause: q.kind === 'pause' });
          words[who === 'caller' ? 'c' : 'b'] = Math.max(words[who === 'caller' ? 'c' : 'b'], lines.length);
        });
      });
      if (words.c > 3 || words.b > 3) words = null;
    }
    var name = wide ? 0 : small * 1.45;
    var top = words ? words.c * line + 7 * u : name || 6 * u, foot = words ? words.b * line + 7 * u : name || 6 * u;
    var y1 = top + bar, y2 = y1 + axis, H = y2 + bar + foot;

    function text(x, y, s, more) { return '<text x="' + n1(x) + '" y="' + n1(y) + '" font-size="' + n1(small) + '" fill="var(--ink)"' + (more || '') + '>' + esc(s) + '</text>'; }
    function vline(x, a, b, w, c) { return '<path d="M' + n1(x) + ' ' + n1(a) + 'V' + n1(b) + '" stroke="var(' + (c || '--ink') + ')" stroke-width="' + w + '" fill="none"/>'; }

    /* the same step of seconds on every line */
    var label = function (v) { return v >= 60000 ? clock(v, true) : String(v / 1000); };
    var longest = Math.max.apply(null, L.rows.map(function (r) { return measure(label(Math.floor(r.to / 1000) * 1000), small); }));
    var step = [1, 2, 5, 10, 15, 30].filter(function (k) { return k * pps >= longest + 9 * u; })[0] || 60;

    var html = L.rows.map(function (r, ri) {
      var pid = id + '-' + ri;
      var s = [], X = function (t) { return gut + (t - r.from) * pps / 1000; }, xEnd = X(r.to), last = ri === L.rows.length - 1;
      function clip(a, b) { return b > r.from && a < r.to ? [Math.max(a, r.from), Math.min(b, r.to)] : null; }
      if (wide) {
        s.push(text(0, y1 - bar / 2 + small * 0.35, 'Caller', ' font-weight="700"'), text(0, y2 + bar / 2 + small * 0.35, 'Bot', ' font-weight="700"'));
      } else {
        s.push(text(0, top - small * 0.45, 'Caller', ' font-weight="700"'), text(0, y2 + bar + small * 1.15, 'Bot', ' font-weight="700"'));
      }
      /* the axis: two edges, ticks on both, seconds between */
      var axisEnd = Math.min(W, xEnd);
      s.push('<path d="M' + n1(gut) + ' ' + n1(y1) + 'H' + n1(axisEnd) + 'M' + n1(gut) + ' ' + n1(y2) + 'H' + n1(axisEnd) + '" stroke="var(--ink)" stroke-width="1" fill="none"/>');
      var fine = pps >= 60 ? 100 : pps >= 24 ? 500 : 1000, ticks = '', t, len;
      for (t = Math.ceil(r.from / fine) * fine; t <= r.to; t += fine) {
        len = (t % 1000 === 0 ? 7 : t % 500 === 0 ? 5 : 3) * u;
        ticks += 'M' + n1(X(t)) + ' ' + n1(y1) + 'v' + n1(len) + 'M' + n1(X(t)) + ' ' + n1(y2) + 'v-' + n1(len);
      }
      s.push('<path d="' + ticks + '" stroke="var(--ink)" stroke-width="1" fill="none"/>');
      /* the flags of the cut-ins, first their places, so that no number is hidden half behind a flag */
      var flags = [];
      m.events.forEach(function (e, i) {
        if (!cuts[i] || e.botStart < r.from || e.botStart >= r.to) return;
        var x = X(e.botStart), cut = cuts[i] === 'cutin', txt = (cut ? 'Cut-in ' : 'Not sure ') + clock(e.botStart), w = measure(txt, small) * 1.06 + 12 * u, right = x + w <= W;
        flags.push({ x: x, cut: cut, txt: txt, w: w, from: right ? x - 1.2 : Math.max(0, x - w + 1.2) });   // on a very narrow line the flag stays inside the picture
      });
      for (t = Math.ceil(r.from / 1000 / step) * step * 1000; t <= r.to; t += step * 1000) {
        var lw = measure(label(t), small) / 2, lx = Math.min(Math.max(X(t), gut + lw), W - lw);
        if (!flags.some(function (f) { return lx + lw > f.from - 2 && lx - lw < f.from + f.w + 2; })) s.push(text(lx, (y1 + y2) / 2 + small * 0.35, label(t), ' text-anchor="middle"'));
      }
      /* speech */
      m.caller.forEach(function (c) {
        var q = clip(c[0], c[1]);
        if (q) s.push('<rect class="caller" x="' + n1(X(q[0])) + '" y="' + n1(top) + '" width="' + n1((q[1] - q[0]) * pps / 1000) + '" height="' + n1(bar) + '" fill="var(--ink)"/>');
      });
      m.botSpeech.forEach(function (b) {
        var q = clip(b[0], b[1]), ev = m.events.findIndex(function (e) { return b[0] >= e.botStart && b[0] < e.botEnd; }), cut = cuts[ev] === 'cutin';
        if (q) s.push('<rect class="bot' + (cut ? ' cut' : '') + '" x="' + n1(X(q[0]) + 0.75) + '" y="' + n1(y2 + 0.75) + '" width="' + n1(Math.max(1, (q[1] - q[0]) * pps / 1000 - 1.5)) + '" height="' + n1(bar - 1.5) +
          '" fill="url(#' + pid + (cut ? '-c' : '') + ')" stroke="var(' + (cut ? '--cut' : '--ink') + ')" stroke-width="1.5"/>');
      });
      /* measured silence */
      function distance(x, y, isWait) {
        var q = clip(x.from, x.to);
        if (!q) return;
        var a = X(q[0]) + 1, b = X(q[1]) - 1, txt = secs(x.to - x.from) + ' s', tw = measure(txt, small) + 8 * u, h = 5 * u;
        if (b - a < 3) return;
        var inside = b - a >= tw + 12 * u, mid = (a + b) / 2, tight = !inside && !isWait && b - a >= tw && !flags.some(function (f) { return f.x > a && f.x < b; });
        if (inside && !isWait) {                              // keep the number away from the cut-in line
          m.events.forEach(function (e, i) {
            var c = X(e.botStart);
            if (cuts[i] && c > a && c < b) mid = c - a > b - c ? (a + c) / 2 : (b + c) / 2;
          });
          mid = Math.min(Math.max(mid, a + tw / 2 + 2), b - tw / 2 - 2);
        }
        var path = tight ? '' : inside ? 'M' + n1(a) + ' ' + n1(y) + 'H' + n1(mid - tw / 2) + 'M' + n1(mid + tw / 2) + ' ' + n1(y) + 'H' + n1(b) : 'M' + n1(a) + ' ' + n1(y) + 'H' + n1(b);
        if (q[0] === x.from) path += 'M' + n1(a) + ' ' + n1(y - h) + 'v' + n1(2 * h);
        if (q[1] === x.to) path += 'M' + n1(b) + ' ' + n1(y - h) + 'v' + n1(2 * h);
        s.push('<path class="gap" d="' + path + '" stroke="var(--ink)" stroke-width="1.5" fill="none"/>');
        var bold = ' font-weight="700"';
        if (inside || tight) s.push(text(mid, y + small * 0.35, txt, ' text-anchor="middle"' + bold));
        else if (isWait && a - gut > tw && !m.botSpeech.some(function (g) { return X(g[1]) > a - tw - 2 * u && X(g[0]) < a; })) s.push(text(a - 6 * u, y + small * 0.35, txt, ' text-anchor="end"' + bold));
      }
      d.pauses.forEach(function (x) { distance(x, y1 - bar / 2, false); });
      d.waits.forEach(function (x) { distance(x, y2 + bar / 2, true); });
      /* words */
      if (words) {
        [['caller', 0], ['bot', 1]].forEach(function (w) {
          words[w[0]].filter(function (q) { return q.at >= r.from && (q.at < r.to || last); }).forEach(function (q) {
            q.lines.forEach(function (l, i) {
              var y = w[1] ? y2 + bar + line * (i + 0.95) + 2 * u : top - 7 * u - line * (q.lines.length - 1 - i);
              s.push(text(X(q.at), y, l, q.pause ? ' font-style="italic"' : ''));
            });
          });
        });
      }
      /* the cut-in: one line through both lanes, and a flag on the axis */
      flags.forEach(function (f) {
        var c = f.cut ? '--cut' : '--ink';
        /* a light edge, because the line can cross a solid caller block */
        s.push('<g class="mark">' + vline(f.x, top - 3 * u, y1, 6, '--bg') + vline(f.x, top - 3 * u, y2 + bar, 2.5, c) +
          '<rect x="' + n1(f.from) + '" y="' + n1(y1 + 0.5) + '" width="' + n1(f.w) + '" height="' + n1(axis - 1) + '" fill="var(' + c + ')"/>' +
          '<text x="' + n1(f.from + 1.2 + 6 * u) + '" y="' + n1((y1 + y2) / 2 + small * 0.35) + '" font-size="' + n1(small) + '" font-weight="700" fill="var(--bg)">' + esc(f.txt) + '</text></g>');
      });
      s.push('<g class="playhead" display="none">' + vline(0, top - 5 * u, y2 + bar + 5 * u, 6, '--bg') + vline(0, top - 5 * u, y2 + bar + 5 * u, 2) + '</g>');
      return '<svg class="line" data-line="' + ri + '" viewBox="0 0 ' + n1(W) + ' ' + n1(H) + '" width="' + n1(W) + '" height="' + n1(H) + '" aria-hidden="true" focusable="false">' +
        '<defs>' + ['', '-c'].map(function (k) {
          return '<pattern id="' + pid + k + '" width="' + 6 * u + '" height="' + 6 * u + '" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M1 0V' + 6 * u + '" stroke="var(' + (k ? '--cut' : '--ink') + ')" stroke-width="' + 2 * u + '"/></pattern>';
        }).join('') + '</defs>' + s.join('') + '</svg>';
    });
    return { html: html, rows: L.rows, pps: pps, gutter: gut, height: H, words: !!words };
  }

  /* The same picture in words, for people who do not see it. */
  function describe(m, cuts) {
    var out = ['Time line of the call, ' + secs(m.durationMs) + ' seconds. Caller above, bot below.'];
    m.pauses.filter(function (p) { return p.ms >= 1000; }).slice(0, 6).forEach(function (p) { out.push('The caller pauses for ' + secs(p.ms) + ' seconds at ' + clock(p.at) + '.'); });
    m.events.slice(0, 12).forEach(function (e, i) {
      out.push('The bot starts at ' + clock(e.botStart) + (e.silenceMs ? ', after ' + secs(e.silenceMs) + ' seconds of silence' : '') + (cuts && cuts[i] === 'cutin' ? '. Cut-in.' : '.'));
    });
    if (m.events.length > 12) out.push('All ' + m.events.length + ' bot starts are in the table.');
    return out.join(' ');
  }

  var api = { draw: draw, layout: layout, split: split, breaks: breaks, describe: describe, secs: secs, clock: clock, esc: esc };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LMFLanes = api;
})(this);
