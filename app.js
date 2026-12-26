/* Let Me Finish: the page. Uses analyser.js, checks.js, commonrule.js, lanes.js, data-calls.js and data-results.js.
   Nothing is stored and nothing is sent. */
(function () {
  'use strict';
  const A = window.LMF, C = window.LMFChecks, D = window.LMFLanes, R = window.LMF_RESULTS;
  const CALLS = {};
  window.LMF_CALLS.calls.forEach(c => { CALLS[c.id] = c; });
  const MAX_MINUTES = 10, MAX_MB = 120, RATE = 48000, LEAD = 2000;

  /* ---------- small helpers ---------- */
  const $ = id => document.getElementById(id);
  const all = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = D.esc, secs = D.secs, clock = D.clock;
  const many = (n, one, more) => n + ' ' + (n === 1 ? one : more || one + 's');
  const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  function el(tag, props, ...kids) {
    const n = document.createElement(tag);
    Object.entries(props || {}).forEach(([k, v]) => { if (k in n) n[k] = v; else n.setAttribute(k, v); });
    n.append(...kids.filter(x => x != null));
    return n;
  }
  function show(node, on) { node.hidden = !on; }
  /* On the web GitHub shows these files in a readable way. In a downloaded folder they are next to the page. */
  const fileLink = f => location.protocol === 'file:' ? f : 'https://github.com/gennadiy0041/let-me-finish/blob/main/' + f;
  document.querySelectorAll('a[data-file]').forEach(a => { a.href = fileLink(a.dataset.file); });
  /* The one live region. It is emptied first, so that the same sentence is read again. */
  let sayTimer = 0;
  function say(text, wait) {
    clearTimeout(sayTimer);
    $('status').textContent = '';
    sayTimer = setTimeout(() => { $('status').textContent = text; }, wait || 60);
  }
  /* The page draws all digits with the same width, the canvas may not. So every digit is measured as a 0. */
  const pen = document.createElement('canvas').getContext('2d'), FONT = getComputedStyle(document.body).fontFamily;
  function measure(text, px) { pen.font = '700 ' + px + 'px ' + FONT; return pen.measureText(text.replace(/\d/g, '0')).width; }
  const unit = () => parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;

  /* ---------- sound: one player, both voices in both ears ---------- */
  let audio = null, volume = null, level = 0.8, now = null;
  function decode(bytes, rate) {
    const C = window.OfflineAudioContext || window.webkitOfflineAudioContext, c = new C(1, 1, rate || RATE);
    return new Promise((ok, no) => { const p = c.decodeAudioData(bytes, ok, no); if (p && p.catch) p.catch(no); });
  }
  const bytesOf = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer;

  function stop() {
    if (!now) return;
    const p = now;
    now = null;
    cancelAnimationFrame(p.frame);
    clearInterval(p.beat);
    try { p.src.onended = null; p.src.stop(); } catch (e) { /* it has already ended */ }
    p.button.textContent = p.label;
    p.onEnd(p.finished);
  }
  /* o: button, buffer, from (ms), gain, only (0 or 1: one channel alone), onTick(ms), onEnd(finished). A second press on the same button stops the sound. */
  function play(o) {
    if (now && now.button === o.button) { stop(); return; }
    stop();
    if (!audio) {
      audio = new (window.AudioContext || window.webkitAudioContext)();
      volume = audio.createGain();
      volume.connect(audio.destination);
    }
    volume.gain.value = level;
    if (audio.state !== 'running') audio.resume();
    const src = audio.createBufferSource(), parts = audio.createChannelSplitter(2), sum = audio.createGain();
    sum.channelCount = 1;
    sum.channelCountMode = 'explicit';
    sum.gain.value = o.gain || 1;
    src.buffer = o.buffer;
    src.connect(parts);
    [0, 1].filter(k => o.only == null || k === o.only).forEach(k => parts.connect(sum, k));
    sum.connect(volume);
    const from = (o.from || 0) / 1000, end = o.buffer.duration, p = Object.assign({}, o, { src, label: o.button.textContent, finished: false });
    const t0 = audio.currentTime + 0.05, clock0 = performance.now();
    src.start(t0, from);
    o.button.textContent = 'Stop';
    now = p;
    function tick() {
      if (now !== p) return;
      let t = audio.currentTime - t0;
      if (audio.currentTime <= t0 - 0.05 && performance.now() - clock0 > 700) p.silent = true;  // no sound device: the picture and captions still run
      if (p.silent) t = (performance.now() - clock0) / 1000;
      t = from + Math.max(0, t - (audio.outputLatency || 0));
      if (t >= end) { p.finished = true; stop(); return; }
      p.onTick(t * 1000);
    }
    (function loop() { if (now !== p) return; tick(); if (now === p) p.frame = requestAnimationFrame(loop); })();
    p.beat = setInterval(tick, 250);                                                            // also when the tab is in the background
  }
  all('.vol').forEach(v => {
    const tell = () => all('.vol').forEach(x => { x.value = Math.round(level * 100); x.setAttribute('aria-valuetext', x.value + ' percent'); });
    v.addEventListener('input', () => { level = v.value / 100; if (volume) volume.gain.value = level; tell(); });
    tell();
  });

  /* ---------- a view of one call: the lanes, the moving line, the redraw when the width changes ---------- */
  function lanesView(host) {
    const v = { model: null, cuts: {}, captions: null, only: null, window: null, low: null, rows: [], lines: [] };
    let width = 0, size = 0, last = null;
    v.draw = () => {
      if (!v.model || !host.clientWidth) return;
      width = host.clientWidth;
      size = unit();
      const low = !!(v.low && v.low());                                                           // in a low window the words are left out: captions and transcript have them
      const pic = D.draw(v.model, { width, unit: size, cuts: v.cuts, captions: low ? null : v.captions, measure, low, window: v.window });
      v.rows = pic.rows;
      v.lines = pic.rows.map((r, i) => i);
      if (v.only) v.lines = v.only(pic.rows);
      host.innerHTML = v.lines.map(i => pic.html[i]).join('');
      host.setAttribute('aria-label', D.describe(v.model, v.cuts));
      if (last != null) v.head(last);
      v.pps = pic.pps;
      v.gutter = pic.gutter;
    };
    v.set = o => { Object.assign(v, o); v.draw(); };
    v.head = ms => {
      last = ms;
      const t = ms != null && calm.matches ? Math.floor(ms / 1000) * 1000 : ms;                 // reduced motion: one step a second
      all('svg.line', host).forEach(s => {
        const r = v.rows[+s.dataset.line], g = s.querySelector('.playhead'), on = t != null && t >= r.from && (t < r.to || (r === v.rows[v.rows.length - 1] && t < r.to + 60));
        if (!on) { g.setAttribute('display', 'none'); return; }
        g.removeAttribute('display');
        g.setAttribute('transform', 'translate(' + (v.gutter + (t - r.from) * v.pps / 1000).toFixed(1) + ' 0)');
      });
    };
    let wasLow = null;
    const again = () => { const low = !!(v.low && v.low()); if (Math.abs(host.clientWidth - width) > 1 || unit() !== size || low !== wasLow) { wasLow = low; requestAnimationFrame(v.draw); } };
    new ResizeObserver(again).observe(host);
    window.addEventListener('resize', again);
    return v;
  }
  function captionsAt(call, ms, callerBox, botBox) {
    const at = who => call.captions.filter(q => (q.who === who || (who === 'caller' && q.who === 'both')) && ms != null && ms >= q.start && ms < q.end).map(q => q.text).join(' ');
    [[callerBox, 'caller'], [botBox, 'bot']].forEach(([box, who]) => { const t = at(who); if (box.textContent !== t) box.textContent = t; });
  }
  /* The transcript is normal text. Where both speak, it says so. Short silences before a cut-in come from the analyser. */
  function transcript(box, call, res) {
    const speech = call.captions.filter(q => !q.kind);
    const lines = call.captions.map(q => {
      const over = !q.kind && speech.some(o => o.who !== q.who && o.start < q.start && Math.min(o.end, q.end) - q.start > 150);
      return { at: q.start, who: { caller: 'Caller', bot: 'Bot', both: '' }[q.who], text: (over ? '[while the ' + (q.who === 'bot' ? 'caller' : 'bot') + ' speaks] ' : '') + q.text };
    });
    if (!call.captions.some(q => q.kind === 'silence')) {
      res.events.filter(e => e.kind === 'cutin').forEach(e => lines.push({ at: e.botStart - e.silenceMs + 40, who: '', text: '[silence, ' + secs(e.silenceMs) + ' seconds]' }));
    }
    box.replaceChildren(...lines.sort((a, b) => a.at - b.at).map(l => el('li', {}, el('span', { className: 'when' }, clock(l.at)), ' ', el('b', {}, l.who), ' ', el('span', {}, l.text))));
  }

  /* ---------- the row picture: a pause against a wait. Used in "Try it" and in "What would help" ---------- */
  const SCALE = 6000;
  let trackNo = 0;
  function track(w, h, pause, wait, o) {
    o = o || {};
    const x = t => Math.round((1 + Math.min(t, SCALE) / SCALE * (w - 2)) * 10) / 10, m = h / 2, id = 'lmf-track-' + (++trackNo);
    let s = '';
    for (let t = 0; t <= SCALE; t += 1000) s += 'M' + x(t) + ' ' + h + 'v-4';
    s = '<path d="M1 ' + h + 'H' + (w - 1) + s + '" stroke="var(--ink)" fill="none"/>';
    if (pause != null && pause >= wait) {
      s += '<defs><pattern id="' + id + '" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M1 0V6" stroke="var(--cut)" stroke-width="2"/></pattern></defs>' +
        '<rect x="' + x(wait) + '" y="2" width="' + Math.max(0.5, x(pause) - x(wait)).toFixed(1) + '" height="' + (h - 7) + '" fill="url(#' + id + ')" stroke="var(--cut)" stroke-width="1.5"/>';
    }
    if (pause) s += '<path d="M1 ' + (m - 2) + 'H' + x(Math.min(pause, wait)) + (pause < wait && !o.running ? 'M' + x(pause) + ' ' + (m - 7) + 'v10' : '') + 'M1 ' + (m - 7) + 'v10" stroke="var(--ink)" stroke-width="2" fill="none"/>';
    s += '<path d="M' + x(wait) + ' 0V' + h + '" stroke="var(' + (pause != null && pause >= wait ? '--cut' : '--ink') + ')" stroke-width="2.5"/>';
    return s;
  }
  function scaleNumbers(box) {
    box.replaceChildren(...[0, 1, 2, 3, 4, 5, 6].map(n => { const s = el('span', {}, n === 6 ? '6 s' : String(n)); s.style.left = n / 6 * 100 + '%'; return s; }));
  }

  /* ================= 1. HEAR IT ================= */
  const hear = { view: lanesView($('hear-lanes')), a: null, b: null };
  hear.view.low = () => innerHeight < 800 * unit();
  function hearParts(o) {
    show($('hear-idle'), !!o.idle);
    show($('hear-captions'), !!o.captions);
    show($('hear-question'), !!o.question);
    show($('hear-answer'), !!o.answer);
    show($('hear-rule'), !!o.answer && !!$('hear-rule').textContent);
    show($('hear-price'), !!o.price);
    show($('hear-why'), !!o.price);
    show($('hear-next'), !!o.next);
    show($('hear-onward'), !!o.price);
  }
  /* Scrolls just enough to show everything from the top of a to the end (or to the end of what stands under the lanes). The focus does not move.
     If all of it is higher than the window, the part under the lanes comes first, with as much of the lanes as fits. */
  function bring(a, end) {
    const slot = $('hear-slot'), shown = end || Array.from(slot.children).filter(k => !k.hidden).pop() || slot;
    const top = a.getBoundingClientRect().top - 8, from = slot.getBoundingClientRect().top, to = shown.getBoundingClientRect().bottom + 8, H = innerHeight;
    const by = top >= 0 && to <= H ? 0 : to - top <= H ? (to > H ? to - H : top) : Math.min(to - H, from - 8);
    if (by) window.scrollBy({ top: by });
  }
  function hearPlay(button, x, call, before, after) {
    if (now && now.button === button) { stop(); return; }
    stop();
    hear.view.set({ model: x.res, captions: call.captions, cuts: {} });
    before();
    if (button === $('hear-play')) bring(button); else bring($('hear-lanes'), button);
    play({
      button, buffer: x.buffer,
      onTick: ms => { hear.view.head(ms); captionsAt(call, ms, $('cap-caller'), $('cap-bot')); },
      onEnd: done => { hear.view.head(null); captionsAt(call, null, $('cap-caller'), $('cap-bot')); if (done) after(); else hearParts({ idle: true, next: button === $('hear-patient') }); }
    });
  }
  function ask() {
    all('#hear-question button').forEach(b => b.setAttribute('aria-pressed', 'false'));
    hearParts({ question: true });
    bring($('hear-lanes'));
  }
  $('hear-play').addEventListener('click', () => {
    if (!hear.a) return;
    hearPlay($('hear-play'), hear.a, CALLS['hear-hurried'], () => hearParts({ captions: true }), () => {
      ask();
      say('The call has ended. The question is ready, after the time line: Who interrupted whom?');
    });
  });
  $('hear-skip').addEventListener('click', () => {
    if (!hear.a) return;
    stop();
    hear.view.set({ model: hear.a.res, captions: CALLS['hear-hurried'].captions, cuts: {} });
    ask();
    $('hear-question').querySelector('button').focus({ preventScroll: true });
  });
  /* What the public rule says about this call: from the real package when it has been run, else our reading of its documentation. */
  function publicRule() {
    const c = R.ruleCheck, link = ' <a href="#rule">See the rule</a>';
    if (c.status === 'done') {
      return c.recorded === 'caller' ? 'A public rule for testing voice bots records it the other way round: the caller interrupted.' + (c.n ? ' In our ' + c.n + ' calls with a cut-in it recorded the caller in ' + c.caller + ', nobody in ' + c.nobody + ' and the bot in ' + (c.n - c.caller - c.nobody) + '.' : '') + link
        : c.recorded === 'nobody' ? 'A public rule for testing voice bots does not count this against the bot.' + link : '';
    }
    const v = window.LMFCommon.judge(hear.a.res.caller, hear.a.res.botSpeech);
    return v.some(x => x.blamed === 'caller') && !v.some(x => x.blamed === 'bot') ? 'A public rule for testing voice bots, as we read it, records it the other way round: the caller interrupted.' + link : '';
  }
  all('#hear-question button').forEach(b => b.addEventListener('click', () => {
    const res = hear.a.res, i = res.events.findIndex(e => e.kind === 'cutin');
    all('#hear-question button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    $('hear-answer').innerHTML = i < 0 ? 'This browser measured the call in a way we did not expect, so there is no answer here.'
      : '<strong>The bot spoke after ' + secs(res.events[i].silenceMs) + ' seconds of silence, while the caller was in the middle of a sentence.</strong> We call that a <span class="one">cut-in</span>.';
    $('hear-rule').innerHTML = i < 0 ? '' : publicRule();
    hear.view.set({ model: res, captions: CALLS['hear-hurried'].captions, cuts: i < 0 ? {} : { [i]: 'cutin' } });
    hearParts({ question: true, answer: true, next: true });
    bring($('hear-lanes'));
    say(($('hear-answer').textContent + ' ' + $('hear-rule').textContent).replace(' See the rule', ''));
  }));
  $('hear-patient').addEventListener('click', () => {
    hearPlay($('hear-patient'), hear.b, CALLS['hear-patient'], () => hearParts({ captions: true, next: true }), () => {
      const cut = hear.a.res.events.find(e => e.kind === 'cutin'), reply = hear.b.res.events.find(e => e.kind === 'normal');
      const cuts = hear.b.res.events.some(e => e.kind === 'cutin' || e.kind === 'over');
      $('hear-price').innerHTML = !cut || !reply || cuts ? 'This browser measured the call in a way we did not expect, so there is no result here.'
        : '<strong>The caller finished.</strong> The price: ' + secs(reply.silenceMs - cut.silenceMs) + ' seconds more silence after every answer.';
      hearParts({ price: true, next: true });
      bring($('hear-lanes'));
      say($('hear-price').textContent + ' ' + $('hear-why').textContent);
    });
  });

  /* ================= 2. TRY IT ================= */
  const settings = Array.from(new Set(R.settings.map(s => s.seconds))).sort((a, b) => a - b), LIMIT = 10000;
  const tenths = ms => (Math.floor(ms / 100 + 1e-6) / 10).toFixed(1);                          // cut, not rounded: 1.46 s must not look like 1.5 s
  const trial = { state: 'idle', since: 0, pauses: [], ms: 0, frame: 0 };
  $('try-rows').append(el('li', { className: 'scale', ariaHidden: 'true' }, el('span', { className: 'numbers' })), ...settings.map(s =>
    el('li', { className: 'setting' }, el('span', { className: 'set' }, s + ' s'), ' ', el('span', { className: 'state' }), el('span', { className: 'track' }))));
  $('try-rows').querySelector('.scale').setAttribute('aria-hidden', 'true');
  scaleNumbers($('try-rows').querySelector('.numbers'));
  function trialDraw(ms, running) {
    $('try-count').textContent = tenths(Math.min(ms || 0, LIMIT));
    if (!$('try-rows').clientWidth) return;                                                     // hidden, for example while the report is printed
    all('.setting', $('try-rows')).forEach((li, i) => {
      const T = settings[i] * 1000, box = li.querySelector('.track'), hit = ms != null && ms >= T, state = li.querySelector('.state');
      const text = hit ? 'would have cut in' : ms != null && !running ? 'this setting alone would have waited' : '';
      if (state.textContent !== text) state.textContent = text;
      li.classList.toggle('hit', hit);
      const w = box.clientWidth, h = box.clientHeight, still = calm.matches && running ? (hit ? T : null) : ms;     // reduced motion: no growing bars
      box.innerHTML = '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true" focusable="false">' + track(w, h, still == null ? null : Math.min(still, SCALE), T, { running }) + '</svg>';
    });
  }
  function trialTick() {
    if (trial.state !== 'pause') return;
    trial.ms = performance.now() - trial.since;
    if (trial.ms > LIMIT) {
      trial.ms = LIMIT + 1;
      trialDraw(trial.ms, true);
      $('try-result').textContent = 'Longer than every setting here.';
      return;
    }
    trialDraw(trial.ms, true);
    trial.frame = requestAnimationFrame(trialTick);
  }
  function passed(ms) { return settings.filter(s => ms >= s * 1000); }
  function verdict(ms) {
    const p = passed(ms);
    return (p.length ? p.length + ' of ' + settings.length + ' settings would have cut in: ' + list(p.map(String)) + '.' : 'None of the ' + settings.length + ' settings would have cut in.');
  }
  function closePause() {
    cancelAnimationFrame(trial.frame);
    trial.ms = performance.now() - trial.since;
    trialDraw(trial.ms, false);
  }
  $('try-toggle').addEventListener('click', () => {
    const b = $('try-toggle');
    if (trial.state === 'idle') {
      Object.assign(trial, { state: 'talking', pauses: [] });
      trialDraw(null);
      $('try-result').textContent = 'You are talking. Press Pause when you stop to think.';
      b.textContent = 'Pause';
    } else if (trial.state === 'talking') {
      Object.assign(trial, { state: 'pause', since: performance.now() });
      $('try-result').textContent = 'You are silent. Press Go on when you know what to say.';
      b.textContent = 'Go on';
      trialTick();
    } else {
      closePause();
      trial.state = 'talking';
      trial.pauses.push(trial.ms);
      b.textContent = 'Pause';
      const text = trial.ms > LIMIT ? 'You paused for more than ' + LIMIT / 1000 + ' seconds. That is longer than every setting here. ' + verdict(trial.ms)
        : 'You paused for ' + tenths(trial.ms) + ' seconds. ' + verdict(trial.ms);
      $('try-result').textContent = text;
      say(text);
    }
  });
  $('try-finish').addEventListener('click', () => {
    let text;
    if (trial.state === 'idle') text = 'Press Start talking first.';
    else {
      if (trial.state === 'pause') { cancelAnimationFrame(trial.frame); trialDraw(null); }
      const longest = Math.max(0, ...trial.pauses);
      text = !trial.pauses.length ? 'You finished without a pause. No setting would have cut in.'
        : 'You finished. You paused ' + many(trial.pauses.length, 'time') + '. The longest pause was ' + (longest > LIMIT ? 'more than ' + LIMIT / 1000 : tenths(longest)) + ' seconds. ' + verdict(longest);
      if (trial.pauses.length) trialDraw(longest, false);
      trial.state = 'idle';
      $('try-toggle').textContent = 'Start talking';
    }
    $('try-result').textContent = text;
    say(text);
  });
  new ResizeObserver(() => { if (trial.state !== 'pause') trialDraw(trial.pauses.length ? trial.pauses[trial.pauses.length - 1] : null); }).observe($('try-rows'));

  /* ================= 3. TEST A BOT ================= */
  const WORDS = { cutin: 'Cut in on a pause', over: 'Spoke over the caller', normal: 'Normal reply', reprompt: 'Asked again before the caller spoke', opening: 'Opening line' };
  const CHOICE = { cutin: 'Cut-in', not: 'Not a cut-in', unsure: 'Cannot tell' };
  const SHORT = 'Short sound: listen';
  const test = { view: lanesView($('test-lanes')), S: null, all: false, allRows: false, unsaved: false };
  let busy = 0;

  /* The one sentence that must stand next to every result: what our own test said about the rule. */
  function caution() {
    const b = R.parts.partB, f = b.facts;
    if (b.status !== 'done' || !f) return 'Not tested yet on real recorded speech. Check each row by ear.';
    return (b.pass ? '' : 'Experimental. ') + 'In our test on real recorded speech this rule found ' + f.found + ' of ' + f.cutins + ' cut-ins, and ' + f.wrong + ' of its ' + f.alarms + ' alarms were wrong.' +
      (b.pass ? '' : ' That is below the mark that we had set before the test.') + ' In 95 percent of the calls the error of the measured silence was ' + (f.silenceP95Ms / 1000).toFixed(2) + ' seconds or less. Check each row by ear.';
  }

  const samples = ['sample-hurried', 'sample-middle', 'sample-patient'];
  samples.forEach(id => {
    const b = el('button', { type: 'button', id }, CALLS[id].title);
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => loadSample(id, true));
    $('samples').append(b);
  });
  function pressed(id) { samples.forEach(s => $(s).setAttribute('aria-pressed', String(s === id))); }
  /* A file that cannot be used never closes the recording that is open. */
  function fail(text) {
    const full = text && test.S ? text + ' “' + test.S.name + '” is still open below.' : text;
    $('file-error').textContent = full;
    show($('file-error'), !!full);
    if (full) say(full);
  }
  function kept(text) { $('kept').textContent = text; show($('kept'), !!text); }
  async function loadSample(id, tell) {
    const job = ++busy;
    stop();
    fail('');
    const buffer = await decode(bytesOf(CALLS[id].mp3));
    if (job !== busy) return;
    $('file').value = '';
    open({ key: id, name: CALLS[id].title, sample: true, call: CALLS[id], buffer, gain: 1 }, tell);
  }

  /* The head of a WAV file: channels, sample rate and length, so that a wrong file is refused before it is decoded. */
  function wavHead(bytes) {
    const v = new DataView(bytes), tag = i => String.fromCharCode(v.getUint8(i), v.getUint8(i + 1), v.getUint8(i + 2), v.getUint8(i + 3));
    if (bytes.byteLength < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;
    let h = null;
    for (let i = 12; i + 8 <= bytes.byteLength;) {
      const t = tag(i), size = v.getUint32(i + 4, true);
      if (t === 'fmt ' && i + 24 <= bytes.byteLength) h = { channels: v.getUint16(i + 10, true), rate: v.getUint32(i + 12, true), perSecond: v.getUint32(i + 16, true) };
      if (t === 'data') { if (h && h.perSecond) h.seconds = Math.min(size, bytes.byteLength - i - 8) / h.perSecond; break; }
      i += 8 + size + size % 2;
    }
    return h;
  }
  /* Length of a big compressed file, before it is decoded. The browser reads it from its own memory (blob:), not from a network. */
  function lengthOf(file) {
    return new Promise(done => {
      const a = new Audio(), url = URL.createObjectURL(file), end = s => { clearTimeout(t); a.removeAttribute('src'); URL.revokeObjectURL(url); done(s); };
      const t = setTimeout(() => end(0), 4000);
      a.preload = 'metadata';
      a.onloadedmetadata = () => end(isFinite(a.duration) ? a.duration : 0);
      a.onerror = () => end(0);
      a.src = url;
    });
  }
  const MONO = 'This file has only one channel, so we cannot tell the caller from the bot. Record the caller on one channel and the bot on the other.';
  const TWICE = 'Both channels of this file have the same sound, so we cannot tell the caller from the bot. Record the caller on one channel and the bot on the other.';
  const UNREADABLE = 'This browser cannot read this kind of sound file. Save it as WAV (16-bit PCM) or as MP3, with two channels.';
  const tooLong = s => 'This recording is ' + (s / 60).toFixed(1) + ' minutes long. The limit is ' + MAX_MINUTES + ' minutes.';
  $('file').addEventListener('change', async () => {
    const f = $('file').files[0], job = ++busy;
    if (!f) return;
    stop();
    fail('');
    if (f.size > MAX_MB * 1e6) return fail('This file has ' + Math.round(f.size / 1e6) + ' MB. The limit is ' + MAX_MB + ' MB. Save it as MP3, or as WAV at 8 kHz.');
    $('file-check').textContent = 'Reading the file.';
    let bytes, buffer;
    try {
      bytes = await f.arrayBuffer();
      const h = wavHead(bytes);
      const long = h ? h.seconds || 0 : f.size > 8e6 ? await lengthOf(f) : 0;
      if (job !== busy) return;
      if (long > MAX_MINUTES * 60) return fail(tooLong(long));
      if (h && h.channels === 1) return fail(MONO);
      buffer = await decode(bytes, h && h.rate >= 8000 && h.rate <= 96000 ? h.rate : RATE);
    } catch (e) {
      if (job === busy) fail(UNREADABLE);
      return;
    } finally { if (job === busy) accuracy(); }
    if (job !== busy) return;
    if (buffer.numberOfChannels === 1) return fail(MONO);
    if (buffer.numberOfChannels > 2) return fail('This file has ' + buffer.numberOfChannels + ' channels. We need two: the caller and the bot.');
    if (buffer.duration > MAX_MINUTES * 60) return fail(tooLong(buffer.duration));
    if (buffer.duration < 1) return fail('This recording is empty or shorter than one second.');
    const l = buffer.getChannelData(0), r = buffer.getChannelData(1);
    if (A.sameSound(l, r)) return fail(TWICE);
    let peak = 0;
    for (let i = 0; i < l.length; i++) { const x = Math.abs(l[i] + r[i]); if (x > peak) peak = x; }
    open({ key: [f.name, f.size, f.lastModified].join('|'), name: f.name, sample: false, buffer, gain: Math.min(4, 0.9 / (peak || 1)) }, true);
  });

  /* The tester's work: decisions and played rows, for each recording and for each side of it, until the page is closed.
     So a wrong click, another recording or a swap never throws it away. */
  let work = new Map();
  function sideOf(S) {
    if (!work.has(S.key)) work.set(S.key, [0, 1].map(() => ({ decisions: [], heard: [] })));
    return work.get(S.key)[S.swapped ? 1 : 0];
  }
  const changes = S => S ? S.decisions.filter(Boolean).length : 0;

  function open(o, tell) {
    const S = Object.assign({ swapped: false }, o), old = test.S;
    measureCall(S);
    const empty = S.look.refuse.filter(x => x.reason === 'silent').map(x => x.side);
    if (empty.length) return fail('We found no sound on the ' + list(empty) + ' channel, or it is much too quiet. Record the caller on one channel and the bot on the other.');
    pressed(S.sample ? S.key : null);
    test.S = S;
    test.all = test.allRows = false;
    const again = changes(S), left = old && old.key !== S.key ? changes(old) : 0;
    kept([left ? 'Your ' + many(left, 'change') + ' to “' + old.name + '” ' + (left === 1 ? 'is' : 'are') + ' kept while this page is open. Open it again to go on.' : '', again ? many(again, 'change') + ' of yours to this recording ' + (again === 1 ? 'is' : 'are') + ' back.' : ''].filter(Boolean).join(' '));
    askSameBot(S);
    refresh(true);
    if (tell) say([S.name + '. ' + headline(S) + '.', $('kept').textContent, $('same-bot').hidden ? '' : 'Same bot as before? Please choose Keep or Clear.'].filter(Boolean).join(' '));
  }
  function measureCall(S) {
    const ch = S.swapped ? [1, 0] : [0, 1];
    S.look = C.look(A, S.buffer.getChannelData(ch[0]), S.buffer.getChannelData(ch[1]), S.buffer.sampleRate);
    S.res = S.look.res;
    Object.assign(S, sideOf(S));                                                                // decisions and heard
    S.judged = !S.look.refuse.length;
    S.wait = null;
    S.waitTouched = false;
  }
  $('swap').addEventListener('click', () => {
    const S = test.S;
    if (!S) return;
    stop();
    const left = changes(S);
    S.swapped = !S.swapped;
    measureCall(S);
    const back = changes(S);
    kept(left ? 'Your ' + many(left, 'change') + ' ' + (left === 1 ? 'is' : 'are') + ' kept. Swap back to see ' + (left === 1 ? 'it' : 'them') + ' again.' : back ? many(back, 'change') + ' of yours ' + (back === 1 ? 'is' : 'are') + ' back.' : '');
    refresh(true);
    say('Caller and bot are swapped. ' + headline(S) + '. ' + $('kept').textContent);
  });
  /* One channel alone, from where somebody first speaks on it. */
  [['hear-caller', 'caller'], ['hear-bot', 'botSpeech']].forEach(([id, part], i) => $(id).addEventListener('click', () => {
    const S = test.S, first = S.res[part][0];
    play({ button: $(id), buffer: S.buffer, gain: S.gain, only: S.swapped ? 1 - i : i, from: first ? Math.max(0, first[0] - 300) : 0, onTick: ms => test.view.head(ms), onEnd: testEnd });
  }));

  const REFUSED = { noisy: 'too noisy', shared: 'both channels carry the same voices' };
  const why = S => REFUSED[S.look.refuse[0].reason];
  function headline(S) {
    const n = A.review(S.res, S.decisions).cutIns;
    return !S.judged ? 'Not judged: ' + why(S) : n ? 'Cut in ' + many(n, 'time') + ' in this recording' : 'No cut-ins found in this recording';
  }
  function notes(S, v) {
    const out = [], q = S.res.quality, warned = r => S.look.warn.filter(x => x.reason === r);
    if (!S.judged) {
      S.look.refuse.forEach(x => out.push(x.reason === 'shared' ? 'Both channels carry the same voices, so we cannot tell who spoke. Record each side separately.'
        : 'On the ' + x.side + ' channel, speech is only ' + q[x.side].rangeDb + ' dB louder than the background. We need at least ' + A.P.refuseDb + ' dB. This can also happen when there is very little speech.'));
      return out;
    }
    const n = v.rows.length, soft = S.look.short.filter(i => v.rows[i].final === 'cutin').length;
    out.push(many(n, 'bot start') + ' checked' + (n >= 20 ? ', cut-ins in ' + Math.round(v.cutIns / n * 100) + ' percent of them' : '') + '.');
    if (soft) out.push((soft === v.cutIns ? soft === 1 ? 'This cut-in rests' : 'These ' + soft + ' cut-ins rest' : soft + ' of the ' + v.cutIns + ' cut-ins rest' + (soft === 1 ? 's' : '')) + ' on a caller sound shorter than ' + C.P.shortMs / 1000 + ' second. That can be an “okay” or a breath during a correct reply, so listen before you count ' + (soft === 1 ? 'it.' : 'them.'));
    if (v.unsure) out.push(many(v.unsure, 'row') + ' marked “Cannot tell”.');
    if (v.changed) out.push(many(v.changed, 'row') + ' changed by tester.');
    if (warned('echo').length) out.push('One channel seems to carry an echo of the other. An echo can look like a cut-in, so listen to each row.');
    warned('noisy').forEach(x => out.push('There is some noise on the ' + x.side + ' channel (' + q[x.side].rangeDb + ' dB between speech and background), so check each row by ear.'));
    warned('quiet').forEach(x => out.push('The ' + x.side + ' channel is very quiet. We made it ' + S.look.gainDb[x.side] + ' dB louder before we measured it.'));
    return out;
  }
  const cutsOf = v => { const c = {}; v.rows.forEach(r => { if (r.final !== 'not') c[r.index] = r.final; }); return c; };

  /* Long recordings: show the lines with a cut-in, and a button for the rest. */
  const FEW = 6;
  function onlyCuts(rows) {
    const S = test.S, v = A.review(S.res, S.decisions), cuts = v.rows.filter(r => r.final !== 'not'), within = i => cuts.filter(c => c.botStart >= rows[i].from && c.botStart < rows[i].to);
    if (rows.length <= FEW) { show($('test-more'), false); return rows.map((r, i) => i); }
    let keep = rows.map((r, i) => i).filter(i => within(i).length).slice(0, FEW);
    const hidden = v.cutIns - keep.reduce((n, i) => n + within(i).filter(c => c.final === 'cutin').length, 0);
    if (!keep.length) keep = [0, 1, 2];
    $('test-more').textContent = test.all ? 'Show fewer lines' : (hidden ? many(hidden, 'more cut-in') + ': show all ' : 'Show the whole call (') + rows.length + ' lines' + (hidden ? '' : ')');
    show($('test-more'), true);
    return test.all ? rows.map((r, i) => i) : keep;
  }
  $('test-more').addEventListener('click', () => { test.all = !test.all; test.view.draw(); });

  /* fresh = a new recording: build the table again. Otherwise only the parts that depend on the tester's decisions. */
  function refresh(fresh) {
    const S = test.S;
    show($('result'), !!S);
    ['rows', 'help'].forEach(k => {
      show($('step-' + k), !!S);
      show($(k + '-body'), !!S && S.judged);
      show($(k + '-not'), !!S && !S.judged);
      if (S && !S.judged) $(k + '-not').textContent = 'Not available, because ' + { noisy: 'the recording is too noisy', shared: 'both channels carry the same voices' }[S.look.refuse[0].reason] + '.';
    });
    if (!S) { drawReport(); return; }
    const v = A.review(S.res, S.decisions);
    $('result-name').textContent = (S.sample ? 'Sample call: ' : 'File: ') + S.name + ', ' + secs(S.res.durationMs) + ' seconds' + (S.swapped ? ', channels swapped' : '');
    show($('channels'), !S.sample);
    $('channel-now').textContent = 'We take the ' + (S.swapped ? 'second (right)' : 'first (left)') + ' channel as the caller.';
    $('channel-hint').textContent = S.look.callerFirst ? 'The caller speaks first here. Phone bots usually do. Check if the channels are swapped.' : '';
    $('result-headline').textContent = headline(S);
    $('result-headline').classList.toggle('has-cut', S.judged && v.cutIns > 0);
    $('result-note').textContent = notes(S, v).join(' ');
    $('result-caution').textContent = S.sample || !S.judged ? '' : caution();
    show($('result-caution'), !S.sample && S.judged);
    show($('test-lanes'), S.judged);
    show($('test-words'), S.sample && S.judged);
    if (S.judged) test.view.set({ model: S.res, cuts: cutsOf(v), captions: S.call ? S.call.captions : null, only: onlyCuts });
    else show($('test-more'), false);
    if (fresh) {
      if (S.call) transcript($('transcript-3'), S.call, S.res);
      if (S.judged) table(S, v);
    }
    if (S.judged) { fewRows(S, v); setAdvice(S, v); help(); }
    drawReport();
  }

  scaleNumbers($('ruler-numbers'));
  /* A bot start counts as played when the sound ran from before it to a second after it. */
  function hearRows(S, ms) {
    if (S.playFrom == null) return;
    S.res.events.forEach((e, i) => {
      if (S.heard[i] || S.playFrom > e.botStart - 300 || ms < Math.min(e.botStart + 1000, S.res.durationMs - 100)) return;
      S.heard[i] = true;
      const m = $('rows').querySelector('tr[data-row="' + i + '"] .heard');
      if (m) m.textContent = 'played';
      drawReport();
    });
  }
  const testTick = ms => {
    const S = test.S;
    show($('test-captions'), ms != null && !!(S && S.call));
    test.view.head(ms);
    pieceTick(ms);
    if (S && S.call) captionsAt(S.call, ms, $('tcap-caller'), $('tcap-bot'));
    if (S && ms != null) hearRows(S, ms);
  };
  const testEnd = () => testTick(null);
  $('test-play').addEventListener('click', () => {
    const S = test.S;
    if (!S) return;
    if (!test.all && !$('test-more').hidden && !(now && now.button === $('test-play'))) { test.all = true; test.view.draw(); }
    S.playFrom = 0;
    play({ button: $('test-play'), buffer: S.buffer, gain: S.gain, onTick: testTick, onEnd: testEnd });
  });

  /* A short piece of the lanes, right under the row that is playing. Only for the eye: the row itself says it all. */
  const PIECE = 8000, pieceHost = el('div', { className: 'lanes' }), pieceRow = el('tr', { className: 'piece' }, el('td', { colSpan: 5 }, pieceHost)), piece = lanesView(pieceHost);
  pieceRow.setAttribute('aria-hidden', 'true');
  let pieceFrom = null;
  function pieceAt(from) {
    const S = test.S;
    pieceFrom = from;
    piece.set({ model: S.res, cuts: cutsOf(A.review(S.res, S.decisions)), window: { from, to: from + PIECE } });
  }
  function pieceTick(ms) {
    if (pieceFrom == null) return;
    if (ms == null) { pieceFrom = null; pieceRow.remove(); return; }
    if (ms >= pieceFrom + PIECE) pieceAt(pieceFrom + PIECE);
    piece.head(ms);
  }

  const LONG = 12;
  function table(S, v) {
    if (!v.rows.length) { $('rows').replaceChildren(el('p', {}, 'We found no moment when the bot starts to speak.')); return; }
    const head = ['Time', 'Caller silent for', 'What happened', 'Listen', 'Your decision'];
    const role = (n, r) => { n.setAttribute('role', r); return n; };               // on a phone the table becomes cards; the roles keep it a table for screen readers
    const body = v.rows.map((r, i) => {
      const at = clock(r.botStart), cell = (k, ...kids) => role(el('td', {}, el('span', { className: 'cell-name', ariaHidden: 'true' }, head[k]), ...kids), 'cell');
      const go = el('button', { type: 'button', className: 'small' }, 'Play from here');
      const label = () => go.setAttribute('aria-label', go.textContent + ', ' + at);
      new MutationObserver(label).observe(go, { childList: true });
      label();
      go.addEventListener('click', () => {
        const from = Math.max(0, r.botStart - LEAD), off = now && now.button === go;
        S.playFrom = from;
        play({ button: go, buffer: S.buffer, gain: S.gain, from, onTick: testTick, onEnd: testEnd });
        if (!off) { go.closest('tr').after(pieceRow); pieceAt(from); }
      });
      const pick = el('select', {}, ...Object.entries(CHOICE).map(([k, t]) => el('option', { value: k, selected: k === r.final }, t)));
      pick.setAttribute('aria-label', 'Your decision for the bot start at ' + at);
      const mark = el('span', { className: 'changed' }, r.changed ? 'changed by tester' : '');
      pick.addEventListener('change', () => {
        S.decisions[i] = pick.value === r.rule ? null : pick.value;
        if (!S.sample) test.unsaved = true;
        mark.textContent = S.decisions[i] ? 'changed by tester' : '';
        pick.closest('tr').classList.toggle('hit', pick.value === 'cutin');
        refresh(false);
        if (pieceFrom != null) pieceAt(pieceFrom);
        say('Row at ' + at + ': ' + CHOICE[pick.value] + '. ' + headline(S) + '.');
      });
      const tr = role(el('tr', {}, role(el('th', { scope: 'row' }, at), 'rowheader'), cell(1, r.silenceMs == null ? 'not yet spoken' : secs(r.silenceMs) + ' s'),
        cell(2, el('span', {}, WORDS[r.kind], S.look.short.includes(i) ? el('span', { className: 'ear' }, SHORT) : null)), cell(3, el('span', {}, go, el('span', { className: 'heard' }, S.heard[i] ? 'played' : ''))), cell(4, pick, mark)), 'row');
      tr.dataset.row = i;
      return tr;
    });
    body.forEach((tr, i) => tr.classList.toggle('hit', v.rows[i].final === 'cutin'));
    $('rows').replaceChildren(role(el('table', { className: 'rows' },
      el('caption', {}, 'Bot starts in this recording'),
      role(el('thead', {}, role(el('tr', {}, ...head.map(h => role(el('th', { scope: 'col' }, h), 'columnheader'))), 'row')), 'rowgroup'),
      role(el('tbody', {}, ...body), 'rowgroup')), 'table'));
  }
  /* In a long recording first only the rows that need a decision: cut-ins, "Cannot tell" and what the tester has changed. */
  const needsEye = r => r.rule === 'cutin' || r.final !== 'not' || r.changed;
  function fewRows(S, v) {
    const n = v.rows.length, some = v.rows.filter(needsEye).length, long = n > LONG && some > 0 && some < n;
    all('tr[data-row]', $('rows')).forEach(tr => { tr.hidden = long && !test.allRows && !needsEye(v.rows[+tr.dataset.row]); });
    show($('rows-few'), n > LONG);
    show($('rows-all'), long);
    $('rows-count').textContent = long && !test.allRows ? 'Shown first: the ' + many(some, 'row') + ' with a cut-in, “Cannot tell” or a change of yours.' : 'All ' + n + ' bot starts are shown.';
    $('rows-all').textContent = test.allRows ? 'Show only the ' + many(some, 'row') + ' that need' + (some === 1 ? 's' : '') + ' an ear' : 'Show all ' + n + ' bot starts';
  }
  $('rows-all').addEventListener('click', () => { const S = test.S; test.allRows = !test.allRows; fewRows(S, A.review(S.res, S.decisions)); say($('rows-count').textContent); });

  /* ---------- step 3 ---------- */
  const MIN_WAIT = 0.2, MAX_WAIT = 6;
  /* The shortest wait that leaves only the cut-ins that no wait can remove, never shorter than the wait now. */
  function advice(v) {
    const never = v.waits.filter(w => w.ms === Infinity).length, now = v.waitMs, start = Math.max(MIN_WAIT, now == null ? MIN_WAIT : Math.ceil(now / 100 - 1e-6) / 10);
    let best = null;
    for (let t = Math.round(start * 10); t <= MAX_WAIT * 10 && best == null; t++) if (A.whatIf(v.waits, t * 100) === never) best = t / 10;
    const reach = now == null ? A.whatIf(v.waits, MIN_WAIT * 1000) - never : A.whatIf(v.waits, now) - never;       // pauses that a longer wait would save
    const cost = best == null || now == null ? null : best * 1000 - now, stay = never ? ' ' + many(never, 'cut-in') + ' would stay at every wait.' : '';
    const text = !reach ? (never ? 'A longer wait would not remove the ' + many(never, 'cut-in') + ' of this call.' : now == null ? 'We found no pause that a wait could save in this call.' : (v.changed ? 'With the changes of the tester, no' : 'No') + ' pause in this call reaches the wait that the bot has now. A longer wait would change nothing here.')
      : best == null ? 'No wait up to ' + MAX_WAIT + ' seconds would save every pause in this call.' + stay
      : 'A wait of ' + best.toFixed(1) + ' seconds would leave ' + (never ? 'no other cut-ins' : 'no cut-ins') + ' in this call.' + (cost == null ? '' : ' Every finished answer would then cost ' + secs(cost) + ' seconds more silence.') + stay;
    return { text, wait: Math.min(MAX_WAIT, Math.max(MIN_WAIT, reach && best != null ? best : reach ? MAX_WAIT : Math.round((now == null ? 600 : now) / 100) / 10)) };
  }
  function setAdvice(S, v) {
    const a = advice(v);
    $('advice').textContent = a.text;
    if (!S.waitTouched) { S.wait = a.wait; $('wait-range').value = S.wait; $('wait-number').value = S.wait.toFixed(1); $('wait-patient').checked = false; }
    show($('ruler-now'), v.waitMs != null);
    if (v.waitMs != null) $('ruler-now').firstElementChild.style.left = Math.min(100, v.waitMs / SCALE * 100) + '%';
    $('ruler-now').classList.toggle('late', v.waitMs != null && v.waitMs > SCALE * 0.6);
  }
  function helpNumbers(S) {
    const v = A.review(S.res, S.decisions), T = Math.round(S.wait * 1000), patient = $('wait-patient').checked && v.waitMs != null;
    const stay = v.waits.filter(w => w.ms === Infinity).length;
    return { v, T, patient, stay, left: patient ? A.patientAfterOne(v.waits, v.waitMs, T) : A.whatIf(v.waits, T), extraMs: v.waitMs == null ? null : T - v.waitMs, start: v.waitMs == null ? null : A.whatIf(v.waits, v.waitMs) };
  }
  const more = ms => Math.abs(ms) < 50 ? 'none' : ms > 0 ? '+' + secs(ms) + ' s' : secs(-ms) + ' s less';
  function extraText(h) {
    if (h.extraMs == null) return 'not known';
    if (!h.patient) return more(h.extraMs);
    return h.start ? 'none before the first cut-in, then ' + more(h.extraMs) : 'none, because no pause reaches the current wait';
  }
  function help() {
    const S = test.S, h = helpNumbers(S), v = h.v;
    $('wait-now').textContent = v.waitMs == null ? 'There is no reply in this call, so the current wait is not known.'
      : 'In this recording the bot waits about ' + secs(v.waitMs) + ' seconds before it speaks. This is the middle value of ' + many(v.waitCount, v.waitFrom === 'replies' ? 'normal reply' : 'cut-in', v.waitFrom === 'replies' ? 'normal replies' : 'cut-ins') + '.';
    $('wait-patient').disabled = v.waitMs == null;
    $('left').textContent = h.left;
    $('left').classList.toggle('has-cut', h.left > 0);
    $('extra').textContent = extraText(h);
    $('wait-note').textContent = h.stay ? many(h.stay, 'cut-in') + ' stay' + (h.stay === 1 ? 's' : '') + ' in the count at every wait: the caller was already speaking or did not go on, so we cannot say which wait would help.' : '';
    $('wait-range').setAttribute('aria-valuetext', S.wait.toFixed(1) + ' seconds');
    ruler();
  }
  /* Each pause of the caller as a line, against the wait. The slider below has the same scale. */
  function ruler() {
    const S = test.S, svg = $('ruler-svg'), w = $('ruler').clientWidth;
    if (!S || !S.judged || !w) return;
    const h = helpNumbers(S), u = unit(), rowH = 56 * u, text = 14 * u;
    let hit = false;
    const every = h.v.waits.filter(p => p.ms !== Infinity).map(p => { const T = h.patient && !hit ? h.v.waitMs : h.T; if (p.ms >= T) hit = true; return { at: p.at, ms: p.ms, T }; });
    const shown = every.slice().sort((a, b) => b.ms - a.ms).slice(0, 8).sort((a, b) => a.at - b.at);
    const H = Math.max(1, shown.length) * rowH;
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + H);
    svg.setAttribute('width', w);
    svg.setAttribute('height', H);
    svg.innerHTML = shown.map((p, i) => '<g transform="translate(0 ' + (i * rowH).toFixed(1) + ')"><text x="0" y="' + text + '" font-size="' + text + '" fill="var(--ink)">Pause at ' + clock(p.at) + ': ' + secs(p.ms) + ' s</text>' +
      '<g transform="translate(0 ' + (text * 1.3).toFixed(1) + ')">' + track(w, 24 * u, p.ms, p.T) + '</g></g>').join('');
    $('ruler-note').textContent = !every.length ? 'We found no pause of ' + A.P.minPauseMs / 1000 + ' seconds or longer inside the caller’s turns.'
      : (every.length > shown.length ? 'The ' + shown.length + ' longest of ' + every.length + ' pauses' : every.length === 1 ? 'The one pause' : 'The ' + every.length + ' pauses') +
        ' inside the caller’s turns: ' + list(shown.map(p => secs(p.ms) + ' s at ' + clock(p.at))) + '. A pause that reaches the wait is a cut-in.';
  }
  new ResizeObserver(ruler).observe($('ruler'));
  let helpTimer = 0;
  const number = t => parseFloat(String(t).replace(',', '.'));                                  // 0.6 and 0,6 are the same number
  function setWait(value, from) {
    const S = test.S, x = Math.round(number(value) * 10) / 10;
    if (!S || !(x >= MIN_WAIT && x <= MAX_WAIT)) return;
    S.wait = x;
    S.waitTouched = true;
    if (from !== 'range') $('wait-range').value = x;
    if (from !== 'number') $('wait-number').value = x.toFixed(1);
    help();
    drawReport();
    clearTimeout(helpTimer);
    helpTimer = setTimeout(() => { const h = helpNumbers(S); say('Bot waits ' + S.wait.toFixed(1) + ' seconds. Cut-ins left: ' + h.left + '. Extra silence: ' + extraText(h) + '.'); }, 800);
  }
  $('wait-range').addEventListener('input', () => setWait($('wait-range').value, 'range'));
  $('wait-number').addEventListener('input', () => setWait($('wait-number').value, 'number'));
  $('wait-number').addEventListener('change', () => { const x = number($('wait-number').value); setWait(isNaN(x) ? test.S.wait : Math.min(MAX_WAIT, Math.max(MIN_WAIT, x))); });
  $('wait-patient').addEventListener('change', () => { if (test.S) setWait(test.S.wait); });

  /* ---------- step 4: filled in by the tester only ---------- */
  const routes = [['speak', 'The same task by speaking'], ['keypad', 'The same task by keypad'], ['type', 'The same task by typing or on screen'], ['person', 'Reaching a person']];
  const UNTESTED = 'Not tested';
  $('routes').append(...routes.map(([id, name]) => {
    const pick = el('select', { id: 'route-' + id }, ...[UNTESTED, 'Works', 'Does not work'].map(t => el('option', {}, t)));
    const kids = [el('legend', {}, name), el('label', {}, 'Result ', pick), el('label', { className: 'grow' }, 'Note ', el('input', { type: 'text', id: 'note-' + id, maxLength: 200, autocomplete: 'off' }))];
    if (id === 'person') kids.push(el('label', {}, 'Minutes ', el('input', { type: 'number', id: 'person-min', min: 0, max: 120, step: 1, inputMode: 'numeric' })), el('label', {}, 'Seconds ', el('input', { type: 'number', id: 'person-sec', min: 0, max: 59, step: 1, inputMode: 'numeric' })),
      el('p', { className: 'fine', id: 'person-hint', hidden: true }, 'Choose a result too. Without a result the time is not in the report.'));
    return el('fieldset', { className: 'route' }, ...kids);
  }));
  const fields = () => all('#routes select, #routes input').concat($('bot-name')), blank = f => f.tagName === 'SELECT' ? f.selectedIndex === 0 : !f.value;
  /* What the tester has typed belongs to one bot. With another recording the page asks, it never decides. */
  let notesOf = null;
  function askSameBot(S) {
    const filled = fields().some(f => !blank(f));
    if (!filled) notesOf = S.key;
    show($('same-bot'), filled && notesOf !== S.key);
    if (filled && notesOf !== S.key) $('same-bot-what').textContent = $('bot-name').value.trim() ? 'The name “' + $('bot-name').value.trim() + '” and your notes come from the last recording.' : 'Your notes in step 4 come from the last recording.';
  }
  function clearFields() { fields().forEach(f => { if (f.tagName === 'SELECT') f.selectedIndex = 0; else f.value = ''; }); show($('person-hint'), false); }
  $('same-keep').addEventListener('click', () => { notesOf = test.S.key; show($('same-bot'), false); drawReport(); $('test-play').focus(); say('Your notes are kept for this recording.'); });
  $('same-clear').addEventListener('click', () => { clearFields(); notesOf = test.S.key; show($('same-bot'), false); drawReport(); $('test-play').focus(); say('The name and your notes are cleared.'); });
  function typed() {
    if ($('same-bot').hidden && test.S) notesOf = test.S.key;
    if (test.S && !test.S.sample) test.unsaved = true;
    show($('person-hint'), $('route-person').selectedIndex === 0 && !!($('person-min').value || $('person-sec').value));
    drawReport();
  }
  $('routes').addEventListener('input', typed);
  $('bot-name').addEventListener('input', typed);
  $('new-test').addEventListener('click', () => {
    if ((test.S && !test.S.sample || changes(test.S) || fields().some(f => !blank(f))) && !window.confirm('Clear the recording, all your decisions and all your notes?')) return;
    stop();
    clearFields();
    work = new Map();
    notesOf = null;
    test.S = null;
    test.unsaved = false;
    $('file').value = '';
    fail('');
    kept('');
    pressed(null);
    show($('same-bot'), false);
    refresh(true);
    $(samples[0]).focus();
    say('Everything is cleared. Choose a recording.');
  });
  window.addEventListener('beforeunload', e => { if (test.unsaved) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------- step 5: the report ---------- */
  const two = n => String(n).padStart(2, '0');
  const day = d => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  function reportData() {
    const S = test.S;
    if (!S) return null;
    const v = A.review(S.res, S.decisions), h = S.judged ? helpNumbers(S) : null, d = new Date(), b = R.parts.partB;
    const whole = id => { const x = parseInt($(id).value, 10); return x >= 0 ? x : null; };
    const min = whole('person-min'), sec = whole('person-sec');
    return {
      tool: 'Let Me Finish', rulesVersion: A.RULES, checksVersion: C.CHECKS, date: day(d), time: two(d.getHours()) + ':' + two(d.getMinutes()),
      headline: headline(S), experimental: b.pass !== true, warning: caution(), ourTestOfTheRule: b.facts || null,
      botName: $('bot-name').value.trim(),
      recording: { name: S.name, sample: S.sample, seconds: +secs(S.res.durationMs), callerChannel: S.swapped ? 'second' : 'first', channelsSwappedByTester: S.swapped, callerSpeaksFirst: S.look.callerFirst,
        speechAboveBackgroundDb: { caller: S.res.quality.caller.rangeDb, bot: S.res.quality.bot.rangeDb }, madeLouderByDb: S.look.gainDb, channelsAlike: S.look.shared },
      notes: notes(S, v), judged: S.judged,
      botStarts: S.judged ? v.rows.length : null, cutIns: S.judged ? v.cutIns : null, cannotTell: S.judged ? v.unsure : null, changedByTester: S.judged ? v.changed : null, playedByTester: S.judged ? S.heard.filter(Boolean).length : null,
      rows: S.judged ? v.rows.map((r, i) => ({ time: clock(r.botStart), botStartMs: r.botStart, callerSilentSeconds: r.silenceMs == null ? null : +secs(r.silenceMs), whatHappened: WORDS[r.kind], shortCallerSound: S.look.short.includes(i), ruleSays: CHOICE[r.rule], decision: CHOICE[r.final], changedByTester: r.changed, playedByTester: !!S.heard[i] })) : [],
      whatWouldHelp: h && advice(v).text,
      whatIf: h && { botWaitsSeconds: S.wait, chosenByTester: S.waitTouched, onlyAfterTheFirstCutIn: h.patient, currentWaitSeconds: v.waitMs == null ? null : +secs(v.waitMs), cutInsLeft: h.left, extraSilence: extraText(h) },
      notesFromAnotherRecording: !$('same-bot').hidden,
      otherWaysIn: routes.map(([id, name]) => { const result = $('route-' + id).value; return { way: name, result, note: $('note-' + id).value.trim(), time: id === 'person' && result !== UNTESTED && (min != null || sec != null) ? (min || 0) + ' min ' + (sec || 0) + ' s' : null }; }),
      settings: { rule: A.P, checks: C.P }, limits: all('#limits li').map(x => x.textContent)
    };
  }
  function reportHtml(d, S, width, u, h) {                                                       // h = first heading level
    const H = (n, t) => '<h' + (h + n) + '>' + t + '</h' + (h + n) + '>', nb = t => '<span class="nb">' + t + '</span>';
    /* On a narrow screen the rows become cards. The name of each column then comes from data-name, and the roles keep it a table for screen readers. */
    const tab = (cap, cols, rows) => '<div class="scroll"><table class="cards" role="table"><caption>' + cap + '</caption><thead role="rowgroup"><tr role="row">' + cols.map(c => '<th scope="col" role="columnheader">' + c + '</th>').join('') + '</tr></thead><tbody role="rowgroup">' +
      rows.map(r => '<tr role="row"><th scope="row" role="rowheader">' + r[0] + '</th>' + r.slice(1).map((x, i) => '<td role="cell" data-name="' + cols[i + 1] + '"><span>' + x + '</span></td>').join('') + '</tr>').join('') + '</tbody></table></div>';
    const fact = (k, x) => '<div><dt>' + k + '</dt><dd>' + x + '</dd></div>';
    let s = '<p>Let Me Finish: test report for a phone bot</p>' + H(0, d.cutIns ? '<span class="has-cut">' + esc(d.headline) + '</span>' : esc(d.headline)) + '<p class="caution">' + esc(d.warning) + '</p><p>' + esc(d.notes.join(' ')) + '</p>';
    s += '<dl>' + fact('Bot', esc(d.botName) || 'no name given') + fact('Recording', (d.recording.sample ? 'Sample call: ' : '') + esc(d.recording.name) + ', ' + d.recording.seconds.toFixed(1) + ' s') +
      fact('Taken as the caller', d.recording.callerChannel === 'first' ? 'first (left) channel' : 'second (right) channel, swapped by tester') +
      (d.judged ? fact('Bot starts played by tester', d.playedByTester + ' of ' + d.botStarts) : '') + fact('Date of the report', d.date + ', ' + d.time) + fact('Version of the rules', d.rulesVersion) + '</dl>';
    const cols = ['Time', 'Caller silent for', 'What happened', 'Decision'];
    const line = r => [r.time, r.callerSilentSeconds == null ? 'not yet spoken' : r.callerSilentSeconds.toFixed(1) + ' s', r.whatHappened + (r.shortCallerSound ? '. Short sound' : ''), (r.changedByTester ? '<strong>' + nb(r.decision) + '</strong>, changed by tester. The rule said: ' + nb(r.ruleSays) : nb(r.decision)) + (r.playedByTester ? '' : ' (not played)')];
    const caption = 'The rule fills in a decision, the tester has the last word', eye = r => r.ruleSays !== CHOICE.not || r.decision !== CHOICE.not, long = d.rows.length > LONG && d.rows.some(eye);
    if (d.judged) {
      const v = A.review(S.res, S.decisions), cuts = cutsOf(v), pic = D.draw(S.res, { width, unit: u, cuts, measure, compact: true });
      s += H(1, 'The call') + '<div class="lanes" role="img" aria-label="' + esc(D.describe(S.res, cuts)) + '">' + pic.html.join('') + '</div>';
      s += !d.rows.length ? H(1, 'Every bot start') + '<p>No bot start was found.</p>' : long ? H(1, 'Cut-ins and changed rows') + tab(caption + '. All ' + d.rows.length + ' bot starts are at the end', cols, d.rows.filter(eye).map(line)) : H(1, 'Every bot start') + tab(caption, cols, d.rows.map(line));
      const w = d.whatIf;
      s += H(1, 'What would help') + '<p>' + (w.currentWaitSeconds == null ? 'The current wait is not known.' : 'The bot waits about ' + w.currentWaitSeconds.toFixed(1) + ' seconds now.') + ' ' + d.whatWouldHelp +
        (w.chosenByTester ? ' The tester also looked at a wait of ' + w.botWaitsSeconds.toFixed(1) + ' seconds' + (w.onlyAfterTheFirstCutIn ? ', used only after the first cut-in' : '') + ': cut-ins left in this call: ' + w.cutInsLeft + ', extra silence after each finished answer: ' + w.extraSilence + '.' : '') + ' This is arithmetic on this recording, not a prediction.</p>';
    }
    s += H(1, 'Other ways in') + tab('Filled in by the tester' + (d.notesFromAnotherRecording ? ' for another recording. Nobody has confirmed that it is the same bot' : ''), ['Way', 'Result', 'Note'], d.otherWaysIn.map(o => [o.way, o.result + (o.time ? ', ' + o.time : ''), o.note ? '<span class="free">' + esc(o.note) + '</span>' : 'none']));
    s += '<p>EN 301 549 V4.1.1, clause 6.4, asks for a way to get the information and finish the task without hearing or speech.</p>';
    s += H(1, 'Limits') + '<ol>' + d.limits.map(l => '<li>' + esc(l) + '</li>').join('') + '</ol>';
    if (long) s += H(1, 'Every bot start') + tab(caption, cols, d.rows.map(line));
    s += '<p class="fine">Speech is louder than the background by ' + d.recording.speechAboveBackgroundDb.caller + ' dB (caller) and ' + d.recording.speechAboveBackgroundDb.bot + ' dB (bot). All settings of the measurement are in the data file (JSON).</p>';
    return s;
  }
  function drawReport(fixed) {
    const d = reportData(), box = $('report'), open = $('report-open').getAttribute('aria-expanded') === 'true';
    if (!d) { box.innerHTML = ''; show(box, false); $('report-open').setAttribute('aria-expanded', 'false'); $('report-open').textContent = 'Show the report'; return null; }
    show($('report-error'), false);
    if (fixed !== true && !open) return d;
    show(box, true);
    const st = getComputedStyle(box), w = box.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
    box.innerHTML = reportHtml(d, test.S, fixed === true ? 680 : w, fixed === true ? 1 : unit(), 4);
    return d;
  }
  function needsCall() {
    if (test.S) return false;
    $('report-error').textContent = 'Choose a recording first.';
    show($('report-error'), true);
    say('Choose a recording first.');
    return true;
  }
  $('report-open').addEventListener('click', () => {
    if (needsCall()) return;
    const b = $('report-open'), on = b.getAttribute('aria-expanded') !== 'true';
    b.setAttribute('aria-expanded', String(on));
    b.textContent = on ? 'Hide the report' : 'Show the report';
    if (on) drawReport(); else show($('report'), false);
  });
  let reportWidth = 0;
  new ResizeObserver(() => { const w = $('report').clientWidth; if (w && Math.abs(w - reportWidth) > 1 && !document.documentElement.dataset.print) { reportWidth = w; drawReport(); } }).observe($('report'));
  function print(what) {
    const root = document.documentElement;
    root.dataset.print = what;
    if (what === 'report') drawReport(true);
    window.addEventListener('afterprint', () => { delete root.dataset.print; if (what === 'report') { show($('report'), $('report-open').getAttribute('aria-expanded') === 'true'); drawReport(); } }, { once: true });
    window.print();
  }
  $('report-print').addEventListener('click', () => { if (needsCall()) return; test.unsaved = false; print('report'); });
  $('card-print').addEventListener('click', () => print('card'));
  function save(name, type, text) {
    const url = URL.createObjectURL(new Blob([text], { type })), a = el('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  /* The saved report is one file without anything from outside, so it has its own small style sheet. */
  const REPORT_CSS = ':root{--ink:#161e63;--bg:#fff;--cut:#c3260d}*{box-sizing:border-box}body{font:16px/1.5 ' + FONT.replace(/'/g, '"') + ';color:var(--ink);background:#fff;margin:0 auto;padding:24px;max-width:728px;overflow-wrap:break-word;font-variant-numeric:tabular-nums}h1{font-size:34px;line-height:1.1;margin:.2em 0 .4em}h2{font-size:20px;margin:1.6em 0 .4em}' +
    'table{border-collapse:collapse;width:100%}caption{text-align:left}th,td{text-align:left;vertical-align:top;padding:6px 12px 6px 0;border-bottom:1px solid #8a90b8}dl div{display:flex;flex-wrap:wrap;gap:0 12px}dt{min-width:230px}dd{margin:0;font-weight:700;overflow-wrap:anywhere;min-width:0}.free{overflow-wrap:anywhere}.nb{white-space:nowrap}.has-cut{color:var(--cut)}.caution{border-left:6px solid var(--ink);padding-left:14px;font-weight:600}.scroll+p{margin-top:12px}svg{display:block;max-width:100%;height:auto;margin:0 0 10px;break-inside:avoid}tr{break-inside:avoid}h2{break-after:avoid}.fine{font-size:13px;margin-top:2em}' +
    '@media screen and (max-width:30rem){body{padding:16px}.nb{white-space:normal}.cards,.cards tbody,.cards tr,.cards caption,.cards tbody th{display:block}.cards thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.cards tr{border-bottom:1px solid #8a90b8;padding:8px 0}.cards th,.cards td{border:0;padding:2px 0}.cards td{display:grid;grid-template-columns:2fr 3fr;gap:12px}.cards td::before{content:attr(data-name)}}' +
    '@page{size:A4;margin:16mm}@media print{body{padding:0;print-color-adjust:exact;-webkit-print-color-adjust:exact}}';
  const fileName = ext => 'let-me-finish-report-' + day(new Date()) + '.' + ext;
  $('report-html').addEventListener('click', () => {
    if (needsCall()) return;
    const d = reportData();
    save(fileName('html'), 'text/html', '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Let Me Finish report: ' + esc(d.botName || d.recording.name) + '</title><style>' + REPORT_CSS + '</style></head><body><main>' + reportHtml(d, test.S, 680, 1, 1) + '</main></body></html>\n');
    test.unsaved = false;
    say('The report was saved as a file.');
  });
  $('report-json').addEventListener('click', () => { if (needsCall()) return; save(fileName('json'), 'application/json', JSON.stringify(reportData(), null, 1) + '\n'); test.unsaved = false; say('The data were saved as a file.'); });

  /* ================= 4. EVIDENCE ================= */
  /* On a phone a table with many columns shows the name of each row above its numbers. The roles keep it a table for screen readers. */
  function dataTable(t) {
    const table = el('table', { className: t.columns.length > 4 ? 'plain stack' : 'plain' }, el('caption', {}, t.caption),
      el('thead', {}, el('tr', {}, ...t.columns.map(c => el('th', { scope: 'col' }, c)))),
      el('tbody', {}, ...t.rows.map(r => el('tr', {}, ...r.map((c, i) => i ? el('td', {}, c) : el('th', { scope: 'row' }, c))))));
    if (t.columns.length > 4) {
      table.style.setProperty('--cols', t.columns.length - 1);
      table.setAttribute('role', 'table');
      [['thead, tbody', 'rowgroup'], ['tr', 'row'], ['td', 'cell'], ['th[scope=col]', 'columnheader'], ['th[scope=row]', 'rowheader']].forEach(([s, r]) => all(s, table).forEach(n => n.setAttribute('role', r)));
    }
    return el('div', { className: 'scroll' }, table);
  }
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const inWords = d => { const [y, m, n] = d.split('-').map(Number); return n + ' ' + MONTHS[m - 1] + ' ' + y; };       // 2026-12-26: 26 December 2026
  const cited = r => el('p', {}, r.text + ' Source: ', el('a', { href: r.url }, r.source), '.');
  const hidden = t => el('span', { className: 'unseen' }, t);
  const WHO = ['bot', 'caller', 'nobody'];                                                        // the order of the numbers in a cell of the grid
  /* The main result as a table with one bar for each number (part A). The marks are those of the lanes: bot hatched, caller solid, silence empty. */
  function blameChart(c) {
    const cell = (who, n) => {
      const bar = el('i', { className: 'bar ' + who });
      bar.style.setProperty('--share', n / c.of);
      return el('td', {}, el('span', { className: 'amount' }, n ? bar : null, el('b', {}, String(n))));
    };
    const row = r => el('tr', {}, el('th', { scope: 'row' }, r.label, r.hint ? el('span', { className: 'fine' }, r.hint) : null), ...r.n.map(n => cell(r.who, n)));
    return el('div', { className: 'scroll' }, el('table', { className: 'blame' }, el('caption', {}, c.caption),
      el('thead', {}, el('tr', {}, ...['Recorded as interrupting', ...c.tools].map(t => el('th', { scope: 'col' }, t)))),
      el('tbody', {}, ...c.rows.map(row)), el('tbody', { className: 'other' }, row(c.other))));
  }
  function blameGrid(g) {
    const marks = c => !c ? hidden('not judged') : el('span', { className: 'five' }, ...c.flatMap((n, i) => Array.from({ length: n }, () => el('i', { className: WHO[i] }))), hidden(c.map((n, i) => n ? WHO[i] + ' ' + n : '').filter(Boolean).join(', ')));
    const one = t => el('div', { className: 'scroll' }, el('table', { className: 'grid' }, el('caption', {}, t.name),
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, hidden('Bot waits, caller pauses')), ...g.pauses.map(p => el('th', { scope: 'col' }, p)))),
      el('tbody', {}, ...t.cells.map((r, i) => el('tr', {}, el('th', { scope: 'row' }, g.waits[i]), ...r.map(c => el('td', {}, marks(c))))))));
    return el('details', { className: 'whole' }, el('summary', {}, g.title), el('p', { className: 'fine' }, g.note),
      el('p', { className: 'key' }, ...WHO.map(w => el('span', {}, el('i', { className: w }), ' ' + (w === 'nobody' ? w : 'the ' + w)))),
      ...g.halves.map(h => el('div', {}, el('h5', {}, h.title), el('div', { className: 'grids' }, ...h.tools.map(one)))));
  }
  function evidence() {
    const box = $('parts');
    Object.values(R.parts).forEach(p => {
      const ran = p.status !== 'not run', tag = t => el('span', { className: 'tag' }, t);
      box.append(el('div', { className: 'part' }, el('h4', {}, p.title),
        el('p', { className: 'tags' }, tag(ran ? p.status[0].toUpperCase() + p.status.slice(1) + (p.date ? ', ' + inWords(p.date) : '') : 'Not run yet'), ' ', p.pass === false ? tag('Mark not reached') : null),
        el('p', {}, p.question),
        ran && p.finding ? el('p', { className: 'finding' }, p.finding) : null,
        p.chart ? blameChart(p.chart) : null,
        ...p.tables.map(t => { const n = el('div', {}, dataTable(t)); if (t.note) n.append(el('p', { className: 'fine' }, t.note)); return n; }),
        ...(ran ? p.summary.map(t => el('p', {}, t)) : [el('p', { className: 'fine' }, 'The plan: ' + p.plan)]),
        p.notes.length ? el('ul', {}, ...p.notes.map(t => el('li', {}, t))) : null,
        p.grid ? blameGrid(p.grid) : null));
    });
    if (R.protocol) {
      box.append(el('div', { className: 'part' }, el('h4', {}, 'How we measured'), ...(R.method || []).map(t => el('p', {}, t)),
        el('p', {}, 'The plan was fixed before the run, on ' + inWords(R.protocol.date) + ': ', el('a', { href: fileLink(R.protocol.file) }, R.protocol.file), '. All results, all misses and all wrong alarms: ', el('a', { href: fileLink(R.protocol.all) }, R.protocol.all), '.'),
        el('p', { className: 'fine' }, 'SHA-256 of the plan: ', el('code', {}, R.protocol.sha256))));
    }
    if (R.deviations.length) box.append(el('div', { className: 'part' }, el('h4', {}, 'What we did differently from the plan'), el('ul', {}, ...R.deviations.map(t => el('li', {}, t)))));
    $('rule-text').append(...R.rule.map(cited));
    const c = R.ruleCheck;
    $('rule-status').textContent = c.status === 'done'
      ? 'We ran the real package (' + c.tool + ') on the call at the top of this page. It records ' + { caller: 'the caller', bot: 'the bot', nobody: 'nobody' }[c.recorded] + ' as the one who interrupted.' + (c.n ? ' It does not do this in every call: in our ' + c.n + ' test calls it did so in ' + c.caller + ', and in ' + c.nobody + ' it reported nothing.' : '')
      : 'This is our reading of the documentation. We have not run the real package yet. The sentence under the first call comes from our own version of these rules, computed on this page.';
    $('settings-table').append(el('div', { className: 'scroll' }, el('table', { className: 'plain' }, el('caption', {}, 'Opened on ' + inWords(R.settingsOpened) + (R.settingsOpenedAgain ? ', and again on ' + inWords(R.settingsOpenedAgain) + ' with the same values' : '')),
      el('thead', {}, el('tr', {}, ...['Silence', 'Product', 'What the documentation says'].map(c => el('th', { scope: 'col' }, c)))),
      el('tbody', {}, ...R.settings.map(s => el('tr', {}, el('th', { scope: 'row' }, s.seconds + ' s'), el('td', {}, el('a', { href: s.url }, s.name)), el('td', {}, s.text)))))));
    $('research').append(...R.research.map(cited));
    $('limit-standard').append(...cited(R.standard).childNodes);
    $('limit-mark').textContent = caution().replace(' Check each row by ear.', '');
    $('hear-why').append(R.why.text + ' ', el('a', { href: R.why.url }, R.why.source), '. ' + R.why.who);
    $('try-model').textContent = 'Some products also ask a model, and can answer earlier than their setting. In our small test such a model took ' + R.parts.partC.facts.taken + ' of ' + R.parts.partC.facts.pauses + ' pauses inside a sentence for the end.';
    $('rules-version').textContent = A.RULES;
    $('checks-version').textContent = C.CHECKS;
    /* Numbers inside sentences come from the constants that the page really uses. */
    const live = { minutes: MAX_MINUTES, megabytes: MAX_MB, lead: LEAD / 1000, resume: A.P.resumeMs / 1000, step: A.P.hopMs, refuse: A.P.refuseDb, quiet: -C.P.quietDb, short: C.P.shortMs / 1000 };
    all('[data-live]').forEach(n => { n.textContent = live[n.dataset.live]; });
  }
  function accuracy() { $('file-check').textContent = caution(); }

  /* ---------- start ---------- */
  async function start() {
    evidence();
    accuracy();
    trialDraw(null);
    refresh(true);
    const measured = async id => { const buffer = await decode(bytesOf(CALLS[id].mp3)); return { buffer, res: A.analyse(buffer.getChannelData(0), buffer.getChannelData(1), buffer.sampleRate) }; };
    try {
      hear.a = await measured('hear-hurried');
      $('hear-length').textContent = Math.round(hear.a.res.durationMs / 1000);
      hear.view.set({ model: hear.a.res, captions: CALLS['hear-hurried'].captions });
      hearParts({ idle: true });
      transcript($('transcript-1'), CALLS['hear-hurried'], hear.a.res);
      hear.b = await measured('hear-patient');
      transcript($('transcript-2'), CALLS['hear-patient'], hear.b.res);
      await loadSample('sample-hurried', false);
    } catch (e) {
      say('This browser cannot decode the sample calls.');
      $('hear-lanes').textContent = 'This browser cannot decode the sample calls. The transcripts are below.';
      ['hear-hurried', 'hear-patient'].forEach((id, i) => transcript($('transcript-' + (i + 1)), CALLS[id], { events: [] }));
    }
    document.documentElement.dataset.ready = 'yes';
  }
  start();
})();
