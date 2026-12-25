/* Made-up speech for the tests: bursts of noise and tone in the rhythm of syllables. Always the same (fixed seed). */
'use strict';
function maker(seed, sr) {
  const R = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  /* parts: [[start, end], ...] in ms. noise and level in linear amplitude. */
  function channel(ms, parts, o) {
    o = Object.assign({ amp: 0.2, noise: 0.0003 }, o);
    const x = new Float32Array(Math.round(ms * sr / 1000));
    for (let i = 0; i < x.length; i++) x[i] = o.noise * (R() + R() + R() - 1.5) * 2;
    parts.forEach(([a, b]) => {
      let t = a;
      while (t < b) {
        const w = Math.min(120 + R() * 200, b - t), i0 = Math.round(t * sr / 1000), n = Math.round(w * sr / 1000);
        let lp = 0;
        for (let i = 0; i < n && i0 + i < x.length; i++) {
          const env = Math.min(1, i / (sr * 0.004), (n - i) / (sr * 0.004));
          lp = 0.6 * lp + 0.4 * (R() * 2 - 1);
          x[i0 + i] += o.amp * env * (lp * 1.6 + 0.5 * Math.sin(2 * Math.PI * 140 * i / sr));
        }
        t += w + (b - t - w > 200 ? 20 + R() * 80 : 0);
      }
    });
    return x;
  }
  return { channel, R };
}
module.exports = { maker };
