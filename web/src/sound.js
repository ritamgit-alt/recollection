// Paper, made from filtered noise. No recordings, and silent until the visitor turns it on.
export function createSound() {
  let ctx, noise, bed, out, on = false;
  function build() {
    ctx = new AudioContext();
    noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = noise.getChannelData(0);
    let grain = 0;
    for (let i = 0; i < d.length; i++) { if (Math.random() < 0.0022) grain = 0.3 + Math.random() * 0.7; grain *= 0.9985; d[i] = (Math.random() * 2 - 1) * (0.12 + grain); }
    out = ctx.createGain(); out.gain.value = 0; out.connect(ctx.destination);
    const src = ctx.createBufferSource(), band = ctx.createBiquadFilter(), high = ctx.createBiquadFilter();
    src.buffer = noise; src.loop = true;
    band.type = 'bandpass'; band.frequency.value = 3100; band.Q.value = 0.5; high.type = 'highpass'; high.frequency.value = 700;
    bed = ctx.createGain(); bed.gain.value = 0;
    src.connect(band).connect(high).connect(bed).connect(out); src.start();
  }
  return {
    set(v) {
      on = v;
      if (v && !ctx) build();
      if (!ctx) return;
      if (v) ctx.resume();
      out.gain.setTargetAtTime(v ? 0.55 : 0, ctx.currentTime, 0.05);
    },
    rustle(level) { if (on) bed.gain.setTargetAtTime(level * 0.9, ctx.currentTime, 0.06); },
    flick(strength = 0.35) {
      if (!on) return;
      const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noise; s.playbackRate.value = 0.8 + Math.random() * 0.5;
      f.type = 'bandpass'; f.Q.value = 0.8; f.frequency.setValueAtTime(1500, t); f.frequency.exponentialRampToValueAtTime(5200, t + 0.12);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(strength, t + 0.025); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 2, 0.25);
    },
  };
}
