/* Let Me Finish: the page. Uses analyser.js, commonrule.js, lanes.js, data-calls.js and data-results.js.
   Nothing is stored and nothing is sent. */
(function () {
  'use strict';
  const A = window.LMF, D = window.LMFLanes, R = window.LMF_RESULTS;
  const CALLS = {};
  window.LMF_CALLS.calls.forEach(c => { CALLS[c.id] = c; });
  const MAX_MINUTES = 10, MAX_MB = 100, RATE = 48000, LEAD = 2000;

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
  /* The one live region. It is emptied first, so that the same sentence is read again. */
  let sayTimer = 0;
  function say(text, wait) {
    clearTimeout(sayTimer);
    $('status').textContent = '';
    sayTimer = setTimeout(() => { $('status').textContent = text; }, wait || 60);
  }
  const pen = document.createElement('canvas').getContext('2d');
  function measure(text, px) { pen.font = '600 ' + px + 'px Overpass, "Segoe UI", system-ui, sans-serif'; return pen.measureText(text).width; }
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
  /* o: button, buffer, from (ms), gain, onTick(ms), onEnd(finished). A second press on the same button stops the sound. */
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
    parts.connect(sum, 0);
    parts.connect(sum, 1);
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
    const v = { model: null, cuts: {}, captions: null, only: null, rows: [], lines: [] };
    let width = 0, size = 0, last = null;
    v.draw = () => {
      if (!v.model || !host.clientWidth) return;
      width = host.clientWidth;
      size = unit();
      const pic = D.draw(v.model, { width, unit: size, cuts: v.cuts, captions: v.captions, measure });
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
    new ResizeObserver(() => { if (Math.abs(host.clientWidth - width) > 1 || unit() !== size) requestAnimationFrame(v.draw); }).observe(host);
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
  function hearParts(o) {
    show($('hear-idle'), !!o.idle);
    show($('hear-captions'), !!o.captions);
    show($('hear-question'), !!o.question);
    show($('hear-answer'), !!o.answer);
    show($('hear-price'), !!o.price);
    show($('hear-next'), !!o.next);
    show($('hear-onward'), !!o.price);
  }
  /* On a phone the second button is below the lanes. Bring the lanes into view, but never push the pressed button out of it. */
  function inView(button) {
    const l = $('hear-lanes').getBoundingClientRect(), b = button.getBoundingClientRect();
    if (Math.min(l.top, b.top) < 0 || Math.max(l.bottom, b.bottom) > innerHeight) window.scrollBy({ top: b.top < l.top ? b.top - 8 : Math.max(l.top - 8, b.bottom + 8 - innerHeight) });
  }
  function hearPlay(button, x, call, before, after) {
    if (now && now.button === button) { stop(); return; }
    stop();
    hear.view.set({ model: x.res, captions: call.captions, cuts: {} });
    before();
    inView(button);
    play({
      button, buffer: x.buffer,
      onTick: ms => { hear.view.head(ms); captionsAt(call, ms, $('cap-caller'), $('cap-bot')); },
      onEnd: done => { hear.view.head(null); captionsAt(call, null, $('cap-caller'), $('cap-bot')); if (done) after(); else hearParts({ idle: true, next: button === $('hear-patient') }); }
    });
  }
  function ask() {
    all('#hear-question button').forEach(b => b.setAttribute('aria-pressed', 'false'));
    hearParts({ question: true });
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
    $('hear-question').scrollIntoView({ block: 'center' });
    $('hear-question').querySelector('button').focus({ preventScroll: true });
  });
  /* What the public rule says about this call: from the real package when it has been run, else our reading of its documentation. */
  function publicRule() {
    const c = R.ruleCheck, link = ' <a href="#rule">See the rule</a>';
    if (c.status === 'done') {
      return c.blamed === 'caller' ? ' A public rule for testing voice bots says: the caller interrupted.' + link
        : c.blamed === 'nobody' ? ' A public rule for testing voice bots does not count this against the bot.' + link : '';
    }
    const v = window.LMFCommon.judge(hear.a.res.caller, hear.a.res.botSpeech);
    return v.some(x => x.blamed === 'caller') && !v.some(x => x.blamed === 'bot') ? ' A public rule for testing voice bots, as we read it, says: the caller interrupted.' + link : '';
  }
  all('#hear-question button').forEach(b => b.addEventListener('click', () => {
    const res = hear.a.res, i = res.events.findIndex(e => e.kind === 'cutin');
    all('#hear-question button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    $('hear-answer').innerHTML = i < 0 ? 'This browser measured the call in a way we did not expect, so there is no answer here.'
      : '<strong>The bot spoke after ' + secs(res.events[i].silenceMs) + ' seconds of silence, while the caller was in the middle of a sentence.</strong> We call that a cut-in.' + publicRule();
    hear.view.set({ model: res, captions: CALLS['hear-hurried'].captions, cuts: i < 0 ? {} : { [i]: 'cutin' } });
    hearParts({ question: true, answer: true, next: true });
    say($('hear-answer').textContent.replace(' See the rule', ''));
  }));
  $('hear-patient').addEventListener('click', () => {
    hearPlay($('hear-patient'), hear.b, CALLS['hear-patient'], () => hearParts({ captions: true, next: true }), () => {
      const cut = hear.a.res.events.find(e => e.kind === 'cutin'), reply = hear.b.res.events.find(e => e.kind === 'normal');
      const cuts = hear.b.res.events.some(e => e.kind === 'cutin' || e.kind === 'over');
      $('hear-price').innerHTML = !cut || !reply || cuts ? 'This browser measured the call in a way we did not expect, so there is no result here.'
        : '<strong>The caller finished.</strong> The price: ' + secs(reply.silenceMs - cut.silenceMs) + ' seconds more silence after every answer.';
      hearParts({ price: true, next: true });
      say($('hear-price').textContent);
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
      const text = hit ? 'would have cut in' : ms != null && !running ? 'would have waited' : '';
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
  const test = { view: lanesView($('test-lanes')), S: null, all: false };
  let busy = 0;

  const samples = ['sample-hurried', 'sample-middle', 'sample-patient'];
  samples.forEach(id => {
    const b = el('button', { type: 'button', id }, CALLS[id].title);
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => loadSample(id, true));
    $('samples').append(b);
  });
  function pressed(id) { samples.forEach(s => $(s).setAttribute('aria-pressed', String(s === id))); }
  function fail(text) {
    $('file-error').textContent = text;
    show($('file-error'), !!text);
    if (text) { test.S = null; pressed(null); refresh(true); say(text); }
  }
  async function loadSample(id, tell) {
    const job = ++busy;
    stop();
    fail('');
    const buffer = await decode(bytesOf(CALLS[id].mp3));
    if (job !== busy) return;
    $('file').value = '';
    pressed(id);
    open({ name: CALLS[id].title, sample: true, call: CALLS[id], buffer, gain: 1 }, tell);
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
  const UNREADABLE = 'This browser cannot read the file as sound. Try WAV, MP3, M4A or OGG.';
  const tooLong = s => 'This recording is ' + (s / 60).toFixed(1) + ' minutes long. The limit is ' + MAX_MINUTES + ' minutes.';
  $('file').addEventListener('change', async () => {
    const f = $('file').files[0], job = ++busy;
    if (!f) return;
    stop();
    fail('');
    if (f.size > MAX_MB * 1e6) return fail('This file has ' + Math.round(f.size / 1e6) + ' MB. The limit is ' + MAX_MB + ' MB.');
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
    pressed(null);
    open({ name: f.name, sample: false, buffer, gain: Math.min(4, 0.9 / (peak || 1)) }, true);
  });

  function open(o, tell) {
    const S = Object.assign({ swapped: false }, o);
    measureCall(S);
    const q = S.res.quality, empty = ['caller', 'bot'].filter(k => q[k].reason === 'silent');
    if (empty.length) return fail('We found no sound on the ' + list(empty) + ' channel. Record the caller on one channel and the bot on the other.');
    test.S = S;
    test.all = false;
    refresh(true);
    if (tell) say(S.name + '. ' + headline(S) + '.');
  }
  function measureCall(S) {
    const ch = S.swapped ? [1, 0] : [0, 1];
    S.res = A.analyse(S.buffer.getChannelData(ch[0]), S.buffer.getChannelData(ch[1]), S.buffer.sampleRate);
    S.decisions = [];
    S.judged = S.res.quality.caller.verdict !== 'refuse' && S.res.quality.bot.verdict !== 'refuse';
    S.wait = null;
  }
  $('swap').addEventListener('click', () => {
    const S = test.S;
    if (!S) return;
    stop();
    const changed = S.decisions.some(Boolean);
    S.swapped = !S.swapped;
    measureCall(S);
    refresh(true);
    say('Caller and bot are swapped. ' + headline(S) + '.' + (changed ? ' Your changes to the rows were cleared.' : ''));
  });

  function headline(S) {
    const n = A.review(S.res, S.decisions).cutIns;
    return !S.judged ? 'Not judged: too noisy' : n ? 'Cut in ' + many(n, 'time') + ' in this recording' : 'No cut-ins found in this recording';
  }
  function notes(S, v) {
    const out = [], q = S.res.quality, side = k => k === 'caller' ? 'caller' : 'bot';
    if (!S.judged) {
      ['caller', 'bot'].filter(k => q[k].verdict === 'refuse').forEach(k => out.push('On the ' + side(k) + ' channel, speech is only ' + q[k].rangeDb + ' dB louder than the background. We need at least ' + A.P.refuseDb + ' dB. This can also happen when there is very little speech.'));
      return out;
    }
    const n = v.rows.length;
    out.push(many(n, 'bot start') + ' checked' + (n >= 20 ? ', cut-ins in ' + Math.round(v.cutIns / n * 100) + ' percent of them' : '') + '.');
    if (v.unsure) out.push(many(v.unsure, 'row') + ' marked “Cannot tell”.');
    if (v.changed) out.push(many(v.changed, 'row') + ' changed by tester.');
    ['caller', 'bot'].filter(k => q[k].verdict === 'warn').forEach(k => out.push('There is some noise on the ' + side(k) + ' channel (' + q[k].rangeDb + ' dB between speech and background), so check each row by ear.'));
    return out;
  }
  const cutsOf = v => { const c = {}; v.rows.forEach(r => { if (r.final !== 'not') c[r.index] = r.final; }); return c; };

  /* Long recordings: show the lines with a cut-in, and a button for the rest. */
  const FEW = 6;
  function onlyCuts(rows) {
    const S = test.S, v = A.review(S.res, S.decisions), cuts = v.rows.filter(r => r.final !== 'not');
    if (rows.length <= FEW) { show($('test-more'), false); return rows.map((r, i) => i); }
    let keep = rows.map((r, i) => i).filter(i => cuts.some(c => c.botStart >= rows[i].from && c.botStart < rows[i].to)).slice(0, FEW);
    if (!keep.length) keep = [0, 1, 2];
    $('test-more').textContent = test.all ? 'Show fewer lines' : 'Show the whole call (' + rows.length + ' lines)';
    show($('test-more'), true);
    return test.all ? rows.map((r, i) => i) : keep;
  }
  $('test-more').addEventListener('click', () => { test.all = !test.all; test.view.draw(); });

  /* fresh = a new recording: build the table again. Otherwise only the parts that depend on the tester's decisions. */
  function refresh(fresh) {
    const S = test.S;
    show($('result'), !!S);
    show($('step-rows'), !!S && S.judged);
    show($('step-help'), !!S && S.judged);
    if (!S) { drawReport(); return; }
    const v = A.review(S.res, S.decisions);
    $('result-name').textContent = (S.sample ? 'Sample call: ' : 'File: ') + S.name + ', ' + secs(S.res.durationMs) + ' seconds' + (S.swapped ? ', channels swapped' : '');
    $('result-headline').textContent = headline(S);
    $('result-headline').classList.toggle('has-cut', S.judged && v.cutIns > 0);
    $('result-note').textContent = notes(S, v).join(' ');
    show($('result-call'), true);
    show($('test-lanes'), S.judged);
    show($('test-words'), S.sample && S.judged);
    if (S.judged) test.view.set({ model: S.res, cuts: cutsOf(v), captions: S.call ? S.call.captions : null, only: onlyCuts });
    else show($('test-more'), false);
    if (fresh) {
      if (S.call) transcript($('transcript-3'), S.call, S.res);
      if (S.judged) table(S, v);
      S.wait = Math.min(6, Math.max(0.2, Math.round((v.waitMs == null ? 600 : v.waitMs) / 100) / 10));
      $('wait-range').value = $('wait-number').value = S.wait;
      $('wait-patient').checked = false;
    }
    if (S.judged) help();
    drawReport();
  }

  scaleNumbers($('ruler-numbers'));
  const testTick = ms => { show($('test-captions'), ms != null && !!(test.S && test.S.call)); const S = test.S; test.view.head(ms); if (S && S.call) captionsAt(S.call, ms, $('tcap-caller'), $('tcap-bot')); };
  const testEnd = () => testTick(null);
  $('test-play').addEventListener('click', () => {
    if (!test.S) return;
    if (!test.all && !$('test-more').hidden && !(now && now.button === $('test-play'))) { test.all = true; test.view.draw(); }
    play({ button: $('test-play'), buffer: test.S.buffer, gain: test.S.gain, onTick: testTick, onEnd: testEnd });
  });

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
      go.addEventListener('click', () => play({ button: go, buffer: S.buffer, gain: S.gain, from: Math.max(0, r.botStart - LEAD), onTick: testTick, onEnd: testEnd }));
      const pick = el('select', {}, ...Object.entries(CHOICE).map(([k, t]) => el('option', { value: k, selected: k === r.final }, t)));
      pick.setAttribute('aria-label', 'Your decision for the bot start at ' + at);
      const mark = el('span', { className: 'changed' });
      pick.addEventListener('change', () => {
        S.decisions[i] = pick.value === r.rule ? null : pick.value;
        mark.textContent = S.decisions[i] ? 'changed by tester' : '';
        pick.closest('tr').classList.toggle('hit', pick.value === 'cutin');
        refresh(false);
        say('Row at ' + at + ': ' + CHOICE[pick.value] + '. ' + headline(S) + '.');
      });
      return role(el('tr', {}, role(el('th', { scope: 'row' }, at), 'rowheader'), cell(1, r.silenceMs == null ? 'not yet spoken' : secs(r.silenceMs) + ' s'),
        cell(2, WORDS[r.kind]), cell(3, go), cell(4, pick, mark)), 'row');
    });
    body.forEach((tr, i) => tr.classList.toggle('hit', v.rows[i].final === 'cutin'));
    $('rows').replaceChildren(role(el('table', { className: 'rows' },
      el('caption', {}, 'Bot starts in this recording'),
      role(el('thead', {}, role(el('tr', {}, ...head.map(h => role(el('th', { scope: 'col' }, h), 'columnheader'))), 'row')), 'rowgroup'),
      role(el('tbody', {}, ...body), 'rowgroup')), 'table'));
  }

  /* ---------- step 3 ---------- */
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
  function setWait(value, from) {
    const S = test.S, x = Math.round(parseFloat(value) * 10) / 10;
    if (!S || !(x >= 0.2 && x <= 6)) return;
    S.wait = x;
    if (from !== 'range') $('wait-range').value = x;
    if (from !== 'number') $('wait-number').value = x;
    help();
    drawReport();
    clearTimeout(helpTimer);
    helpTimer = setTimeout(() => { const h = helpNumbers(S); say('Bot waits ' + S.wait.toFixed(1) + ' seconds. Cut-ins left: ' + h.left + '. Extra silence: ' + extraText(h) + '.'); }, 800);
  }
  $('wait-range').addEventListener('input', () => setWait($('wait-range').value, 'range'));
  $('wait-number').addEventListener('input', () => setWait($('wait-number').value, 'number'));
  $('wait-number').addEventListener('change', () => { const x = parseFloat($('wait-number').value); setWait(isNaN(x) ? test.S.wait : Math.min(6, Math.max(0.2, x))); });
  $('wait-patient').addEventListener('change', () => { if (test.S) setWait(test.S.wait); });

  /* ---------- step 4: filled in by the tester only ---------- */
  const routes = [['speak', 'The same task by speaking'], ['keypad', 'The same task by keypad'], ['type', 'The same task by typing or on screen'], ['person', 'Reaching a person']];
  $('routes').append(...routes.map(([id, name]) => {
    const pick = el('select', { id: 'route-' + id }, ...['Not tested', 'Works', 'Does not work'].map(t => el('option', {}, t)));
    const kids = [el('legend', {}, name), el('label', {}, 'Result ', pick), el('label', { className: 'grow' }, 'Note ', el('input', { type: 'text', id: 'note-' + id, maxLength: 200, autocomplete: 'off' }))];
    if (id === 'person') kids.push(el('label', {}, 'Minutes ', el('input', { type: 'number', id: 'person-min', min: 0, max: 120, step: 1, inputMode: 'numeric' })), el('label', {}, 'Seconds ', el('input', { type: 'number', id: 'person-sec', min: 0, max: 59, step: 1, inputMode: 'numeric' })));
    return el('fieldset', { className: 'route' }, ...kids);
  }));
  $('routes').addEventListener('input', drawReport);
  $('bot-name').addEventListener('input', drawReport);

  /* ---------- step 5: the report ---------- */
  const two = n => String(n).padStart(2, '0');
  const day = d => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  function reportData() {
    const S = test.S;
    if (!S) return null;
    const v = A.review(S.res, S.decisions), h = S.judged ? helpNumbers(S) : null, d = new Date();
    const whole = id => { const x = parseInt($(id).value, 10); return x >= 0 ? x : null; };
    const min = whole('person-min'), sec = whole('person-sec');
    return {
      tool: 'Let Me Finish', rulesVersion: A.RULES, date: day(d), time: two(d.getHours()) + ':' + two(d.getMinutes()),
      botName: $('bot-name').value.trim(),
      recording: { name: S.name, sample: S.sample, seconds: +secs(S.res.durationMs), callerChannel: S.swapped ? 'second' : 'first', speechAboveBackgroundDb: { caller: S.res.quality.caller.rangeDb, bot: S.res.quality.bot.rangeDb } },
      headline: headline(S), notes: notes(S, v), judged: S.judged,
      botStarts: S.judged ? v.rows.length : null, cutIns: S.judged ? v.cutIns : null, cannotTell: S.judged ? v.unsure : null, changedByTester: S.judged ? v.changed : null,
      rows: S.judged ? v.rows.map(r => ({ time: clock(r.botStart), botStartMs: r.botStart, callerSilentSeconds: r.silenceMs == null ? null : +secs(r.silenceMs), whatHappened: WORDS[r.kind], ruleSays: CHOICE[r.rule], decision: CHOICE[r.final], changedByTester: r.changed })) : [],
      whatIf: h && { botWaitsSeconds: S.wait, onlyAfterTheFirstCutIn: h.patient, currentWaitSeconds: v.waitMs == null ? null : +secs(v.waitMs), cutInsLeft: h.left, extraSilence: extraText(h) },
      otherWaysIn: routes.map(([id, name]) => ({ way: name, result: $('route-' + id).value, note: $('note-' + id).value.trim(), time: id === 'person' && (min != null || sec != null) ? (min || 0) + ' min ' + (sec || 0) + ' s' : null })),
      settings: A.P, limits: all('#limits li').map(x => x.textContent)
    };
  }
  function reportHtml(d, S, width, u, h) {                                                       // h = first heading level
    const H = (n, t) => '<h' + (h + n) + '>' + t + '</h' + (h + n) + '>', row = a => '<tr><th scope="row">' + a[0] + '</th>' + a.slice(1).map(x => '<td>' + x + '</td>').join('') + '</tr>';
    const nb = t => '<span class="nb">' + t + '</span>';
    const tab = (cap, cols, rows, kind) => '<div class="scroll"><table' + (kind ? ' class="' + kind + '"' : '') + '><caption>' + cap + '</caption><thead><tr>' + cols.map(c => '<th scope="col">' + c + '</th>').join('') + '</tr></thead><tbody>' + rows.map(row).join('') + '</tbody></table></div>';
    let s = '<p>Let Me Finish: test report for a phone bot</p>' + H(0, d.cutIns ? '<span class="has-cut">' + esc(d.headline) + '</span>' : esc(d.headline)) + '<p>' + esc(d.notes.join(' ')) + '</p>';
    s += '<dl><div><dt>Bot</dt><dd>' + (esc(d.botName) || 'no name given') + '</dd></div><div><dt>Recording</dt><dd>' + (d.recording.sample ? 'Sample call: ' : '') + esc(d.recording.name) + ', ' + d.recording.seconds.toFixed(1) + ' s</dd></div><div><dt>Date of the report</dt><dd>' + d.date + ', ' + d.time + '</dd></div><div><dt>Version of the rules</dt><dd>' + d.rulesVersion + '</dd></div></dl>';
    if (d.judged) {
      const v = A.review(S.res, S.decisions), cuts = cutsOf(v), pic = D.draw(S.res, { width, unit: u, cuts, measure, compact: true });
      s += H(1, 'The call') + '<div class="lanes" role="img" aria-label="' + esc(D.describe(S.res, cuts)) + '">' + pic.html.join('') + '</div>';
      s += H(1, 'Every bot start') + (d.rows.length ? tab('The rule fills in a decision, the tester has the last word', ['Time', 'Caller silent for', 'What happened', 'Decision'],
        d.rows.map(r => [r.time, r.callerSilentSeconds == null ? 'not yet spoken' : r.callerSilentSeconds.toFixed(1) + ' s', r.whatHappened, r.changedByTester ? '<strong>' + nb(r.decision) + '</strong>, changed by tester. The rule said: ' + nb(r.ruleSays) : nb(r.decision)])) : '<p>No bot start was found.</p>');
      const w = d.whatIf;
      s += H(1, 'What would help') + '<p>' + (w.currentWaitSeconds == null ? 'The current wait is not known.' : 'The bot waits about ' + w.currentWaitSeconds.toFixed(1) + ' seconds now.') + ' With a wait of ' + w.botWaitsSeconds.toFixed(1) + ' seconds' + (w.onlyAfterTheFirstCutIn ? ', used only after the first cut-in' : '') +
        ', cut-ins left in this call: ' + w.cutInsLeft + '. Extra silence after each finished answer: ' + w.extraSilence + '. This is arithmetic on this recording, not a prediction.</p>';
    }
    s += H(1, 'Other ways in') + tab('Filled in by the tester', ['Way', 'Result', 'Note'], d.otherWaysIn.map(o => [o.way, o.result + (o.time ? ', ' + o.time : ''), o.note ? '<span class="free">' + esc(o.note) + '</span>' : 'none']), 'fixed');
    s += '<p>EN 301 549 V4.1.1, clause 6.4, asks for a way to get the information and finish the task without hearing or speech.</p>';
    s += H(1, 'Limits') + '<ol>' + d.limits.map(l => '<li>' + esc(l) + '</li>').join('') + '</ol>';
    s += H(1, 'Settings of the measurement') + '<p class="fine">' + Object.entries(d.settings).map(([k, x]) => k + ' ' + x).join(', ') + '. Caller on the ' + d.recording.callerChannel + ' channel. Speech above background: caller ' + d.recording.speechAboveBackgroundDb.caller + ' dB, bot ' + d.recording.speechAboveBackgroundDb.bot + ' dB.</p>';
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
  $('report-print').addEventListener('click', () => { if (!needsCall()) print('report'); });
  $('card-print').addEventListener('click', () => print('card'));
  function save(name, type, text) {
    const url = URL.createObjectURL(new Blob([text], { type })), a = el('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  const REPORT_CSS = ':root{--ink:#161e63;--bg:#fff;--cut:#c3260d}body{font:16px/1.5 Overpass,"Segoe UI",system-ui,sans-serif;color:var(--ink);background:#fff;margin:0 auto;padding:24px;max-width:680px}h1{font-size:34px;line-height:1.1;margin:.2em 0 .4em}h2{font-size:20px;margin:1.6em 0 .4em}' +
    'table{border-collapse:collapse;width:100%}caption{text-align:left}th,td{text-align:left;vertical-align:top;padding:6px 12px 6px 0;border-bottom:1px solid #8a90b8}dl div{display:flex;gap:12px}dt{min-width:170px}dd{margin:0;font-weight:700;overflow-wrap:anywhere}.free{overflow-wrap:anywhere}.fixed{table-layout:fixed}.nb{white-space:nowrap}.has-cut{color:var(--cut)}.scroll+p{margin-top:12px}svg{display:block;max-width:100%;height:auto;margin:0 0 10px;break-inside:avoid}tr{break-inside:avoid}h2{break-after:avoid}.fine{font-size:13px;overflow-wrap:anywhere}@page{size:A4;margin:16mm}@media print{body{padding:0;print-color-adjust:exact;-webkit-print-color-adjust:exact}}';
  const fileName = ext => 'let-me-finish-report-' + day(new Date()) + '.' + ext;
  $('report-html').addEventListener('click', () => {
    if (needsCall()) return;
    const d = reportData();
    save(fileName('html'), 'text/html', '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Let Me Finish report: ' + esc(d.botName || d.recording.name) + '</title><style>' + REPORT_CSS + '</style></head><body><main>' + reportHtml(d, test.S, 680, 1, 1) + '</main></body></html>\n');
    say('The report was saved as a file.');
  });
  $('report-json').addEventListener('click', () => { if (needsCall()) return; save(fileName('json'), 'application/json', JSON.stringify(reportData(), null, 1) + '\n'); say('The data were saved as a file.'); });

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
  /* The main result as a table with one bar for each number. The marks are those of the lanes: bot hatched, caller solid, silence empty. */
  function blameChart(c) {
    const cell = (who, n) => {
      const bar = el('i', { className: 'bar ' + who });
      bar.style.setProperty('--share', n / c.of);
      return el('td', {}, el('span', { className: 'amount' }, n ? bar : null, el('b', {}, String(n))));
    };
    const row = r => el('tr', {}, el('th', { scope: 'row' }, r.label, r.hint ? el('span', { className: 'fine' }, r.hint) : null), ...r.n.map(n => cell(r.who, n)));
    return el('div', { className: 'scroll' }, el('table', { className: 'blame' }, el('caption', {}, c.caption),
      el('thead', {}, el('tr', {}, ...['Given to', ...c.tools].map(t => el('th', { scope: 'col' }, t)))),
      el('tbody', {}, ...c.rows.map(row)), el('tbody', { className: 'other' }, row(c.other))));
  }
  function blameGrid(g) {
    const marks = c => !c ? hidden('not judged') : el('span', { className: 'five' }, ...c.flatMap((n, i) => Array.from({ length: n }, () => el('i', { className: WHO[i] }))), hidden(c.map((n, i) => n ? WHO[i] + ' ' + n : '').filter(Boolean).join(', ')));
    const one = t => el('div', { className: 'scroll' }, el('table', { className: 'grid' }, el('caption', {}, t.name),
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, hidden('Bot waits, caller pauses')), ...g.pauses.map(p => el('th', { scope: 'col' }, p)))),
      el('tbody', {}, ...t.cells.map((r, i) => el('tr', {}, el('th', { scope: 'row' }, g.waits[i]), ...r.map(c => el('td', {}, marks(c))))))));
    return el('details', { className: 'whole' }, el('summary', {}, g.title), el('p', { className: 'fine' }, g.note),
      el('p', { className: 'key' }, ...WHO.map(w => el('span', {}, el('i', { className: w }), ' given to ' + (w === 'nobody' ? w : 'the ' + w)))),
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
        el('p', {}, 'The plan was fixed before the run, on ' + inWords(R.protocol.date) + ': ', el('a', { href: R.protocol.file }, R.protocol.file), '. All results, all misses and all wrong alarms: ', el('a', { href: R.protocol.all }, R.protocol.all), '.'),
        el('p', { className: 'fine' }, 'SHA-256 of the plan: ', el('code', {}, R.protocol.sha256))));
    }
    if (R.deviations.length) box.append(el('div', { className: 'part' }, el('h4', {}, 'What we did differently from the plan'), el('ul', {}, ...R.deviations.map(t => el('li', {}, t)))));
    $('rule-text').append(...R.rule.map(cited));
    const c = R.ruleCheck;
    $('rule-status').textContent = c.status === 'done'
      ? 'We ran the real package (' + c.tool + ') on the call at the top of this page. It gives the interruption to ' + { caller: 'the caller', bot: 'the bot', nobody: 'nobody' }[c.blamed] + '.' + (c.n ? ' It does not do this in every call: in our measurement it blamed the caller in ' + c.caller + ' of ' + c.n + ' cut-ins.' : '')
      : 'This is our reading of the documentation. We have not run the real package yet. The sentence under the first call comes from our own version of these rules, computed on this page.';
    $('settings-table').append(el('div', { className: 'scroll' }, el('table', { className: 'plain' }, el('caption', {}, 'Opened on ' + inWords(R.settingsOpened) + (R.settingsOpenedAgain ? ', and again on ' + inWords(R.settingsOpenedAgain) + ' with the same values' : '')),
      el('thead', {}, el('tr', {}, ...['Silence', 'Product', 'What the documentation says'].map(c => el('th', { scope: 'col' }, c)))),
      el('tbody', {}, ...R.settings.map(s => el('tr', {}, el('th', { scope: 'row' }, s.seconds + ' s'), el('td', {}, el('a', { href: s.url }, s.name)), el('td', {}, s.text)))))));
    $('research').append(...R.research.map(cited));
    $('limit-standard').append(...cited(R.standard).childNodes);
    $('rules-version').textContent = A.RULES;
    /* Numbers inside sentences come from the constants that the page really uses. */
    const live = { minutes: MAX_MINUTES, megabytes: MAX_MB, lead: LEAD / 1000, resume: A.P.resumeMs / 1000, step: A.P.hopMs, refuse: A.P.refuseDb };
    all('[data-live]').forEach(n => { n.textContent = live[n.dataset.live]; });
  }
  function accuracy() {
    const b = R.parts.partB;
    $('file-check').textContent = b.status !== 'done' ? 'The check of our rule on real recorded speech has not been run yet. Please check each row by ear.'
      : b.pass ? 'On real recorded speech our rule reached the mark we had set before. Still check each row by ear.' : 'Experimental: on real recorded speech our rule did not reach the mark we had set before. Check each row by ear.';
  }

  /* ---------- start ---------- */
  async function start() {
    evidence();
    accuracy();
    trialDraw(null);
    refresh(true);
    try { await document.fonts.load('600 16px Overpass'); } catch (e) { /* the system font is fine */ }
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
