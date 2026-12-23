// The radio. Nothing is recorded: rain, keys, bell and purr are all made here.
let ctx, out, bed, noise, pane, loud, open = 0, on = false;

function wake() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    out = ctx.createDynamicsCompressor(); out.threshold.value = -20; out.ratio.value = 3; out.connect(ctx.destination);
    loud = gain(1); pane = filter("lowpass", 1500, .2, loud); window_(open);       // the weather comes in through the window
    noise = ctx.createBuffer(2, ctx.sampleRate * 6, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {                    // soft brown-pink noise
      const d = noise.getChannelData(c); let a = 0, b = 0;
      for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; a = a * .985 + w * .06; b = b * .72 + w * .22; d[i] = a * .9 + b * .42; }
      const n = ctx.sampleRate * .4 | 0;             // hide the seam
      for (let i = 0; i < n; i++) { const k = i / n; d[i] = d[i] * k + d[d.length - n + i] * (1 - k); }
    }
  }
  if (ctx.state === "suspended") ctx.resume();
}
const gain = (v, to = out) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
const filter = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
function loop(to, rate = 1) { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.loopEnd = 5.6; s.playbackRate.value = rate; s.connect(to); s.start(0, Math.random() * 4); return s; }
function burst(t, len, vol, type, f, q, pan = 0, to = out) {
  const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(to);
  const g = ctx.createGain(); g.connect(p); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .002); g.gain.exponentialRampToValueAtTime(.0001, t + len);
  const s = ctx.createBufferSource(); s.buffer = noise; s.connect(filter(type, f, q, g)); s.start(t, Math.random() * 5, len + .05);
}
function tone(t, f, len, vol, type = "sine", to = out) {
  const g = ctx.createGain(); g.connect(to); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + len);
  const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(g); o.start(t); o.stop(t + len + .05); return o;
}

/** 0 with the window shut, 1 wide open: brighter and nearer. */
function window_(k) { pane.frequency.setTargetAtTime(1500 * Math.pow(12, k), ctx.currentTime, .06); loud.gain.setTargetAtTime(1.25 + .65 * k, ctx.currentTime, .06); }

function weather(mood) {
  if (bed) { const old = bed; old.g.gain.setTargetAtTime(0, ctx.currentTime, .5); clearTimeout(old.timer); setTimeout(() => old.src.forEach((s) => s.stop()), 3000); bed = null; }
  if (!on || !mood) return;
  const g = gain(0, pane); g.gain.setTargetAtTime(1, ctx.currentTime, .9);
  const b = bed = { g, src: [] };
  if (mood === "rain") {
    b.src.push(loop(filter("lowpass", 900, .3, gain(.34, g))), loop(filter("bandpass", 3400, .5, gain(.085, g)), 1.31));
    const drip = () => { if (bed !== b) return; const t = ctx.currentTime, f = 900 + Math.random() * 1900; if (Math.random() < .8) { burst(t, .03 + Math.random() * .03, .05 + Math.random() * .07, "bandpass", f, 7, Math.random() * 1.6 - .8, g); } b.timer = setTimeout(drip, 40 + Math.random() * 260); };
    drip();
  } else if (mood === "snow") {
    const f = filter("lowpass", 260, .6, gain(.42, g)), l = ctx.createOscillator(), d = ctx.createGain(); l.frequency.value = .07; d.gain.value = 110; l.connect(d); d.connect(f.frequency); l.start(); b.src.push(loop(f, .6), l);
  } else {
    b.src.push(loop(filter("lowpass", 420, .3, gain(.12, g)), .8));
    const bird = () => {
      if (bed !== b) return; const p = ctx.createStereoPanner(); p.pan.value = Math.random() * 1.6 - .8; p.connect(filter("lowpass", 5200, .3, g));
      const base = 2500 + Math.random() * 1500, n = 2 + Math.random() * 4 | 0; let t = ctx.currentTime + .05;
      for (let i = 0; i < n; i++) { const o = tone(t, base, .10, .011, "sine", p); o.frequency.setValueAtTime(base * (1 + Math.random() * .2), t); o.frequency.exponentialRampToValueAtTime(base * (.8 + Math.random() * .5), t + .09); t += .11 + Math.random() * .07; }
      b.timer = setTimeout(bird, 2500 + Math.random() * 8000);
    }; b.timer = setTimeout(bird, 1200);
  }
}

export const sound = {
  get on() { return on; },
  set(value, mood) { on = value; if (on) { wake(); tone(ctx.currentTime, 180, .05, .05, "triangle"); burst(ctx.currentTime, .04, .3, "bandpass", 1500, 1); } if (ctx) weather(on ? mood : null); },
  mood(m) { if (on) weather(m); },
  key(big) { if (!on) return; const t = ctx.currentTime, r = Math.random(); burst(t, .035, big ? .30 : .34, "bandpass", 1700 + r * 900, 1.4, r * .3 - .15); burst(t + .006, .07, big ? .7 : .42, "lowpass", 240 + r * 70, 1.2); if (big) tone(t, 92, .08, .10); },
  feed() { if (!on) return; const t = ctx.currentTime; for (let i = 0; i < 3; i++) burst(t + i * .035, .02, .16, "bandpass", 2600, 3); },
  zip() { if (!on) return; const t = ctx.currentTime; for (let i = 0; i < 15; i++) burst(t + i * .021, .018, .15, "bandpass", 1900 + i * 110, 3); burst(t + .02, .4, .16, "highpass", 2400, .5); },
  bell() { if (!on) return; const t = ctx.currentTime; tone(t, 2093, 1.5, .05); tone(t, 4310, .8, .018); tone(t, 6270, .4, .008); },
  switch() { if (!on) return; const t = ctx.currentTime; burst(t, .018, .35, "bandpass", 2900, 2); burst(t + .05, .02, .22, "bandpass", 2100, 2); },
  air(k = 0) { if (k === open) return; open = k; if (ctx) window_(k); },
  latch() { if (!on) return; const t = ctx.currentTime; burst(t + .08, .03, .34, "bandpass", 1500, 3); burst(t + .30, .05, .5, "lowpass", 420, 1.5); tone(t + .30, 118, .10, .07, "triangle"); burst(t + .36, 1.5, .20, "bandpass", 520, .6); },
  purr() {
    if (!on) return; const t = ctx.currentTime, g = gain(0), f = filter("lowpass", 210, 1, g), s = loop(f, .7), l = ctx.createOscillator(), d = ctx.createGain(), a = gain(.5, f);
    s.disconnect(); s.connect(a); l.type = "sawtooth"; l.frequency.value = 25; d.gain.value = .5; l.connect(d); d.connect(a.gain); l.start();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.9, t + .35); g.gain.setValueAtTime(.9, t + 1.7); g.gain.linearRampToValueAtTime(0, t + 2.6); s.stop(t + 2.7); l.stop(t + 2.7);
  },
};
