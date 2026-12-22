import { VERT, FRAG } from "./glass.js";
import { GEO } from "./geometry.js";

const BASE = new URL("../assets/room/", import.meta.url).href;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const ease = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const PLATES = ["roomA", "roomB", "catA", "catB", "sheetA", "sheetB", "keysA", "keysB", "street", "windows", "thirty"];

/** Paints the room and keeps track of where things are in it. */
export class Room {
  constructor(canvas) {
    this.canvas = canvas;
    this.mood = "rain";
    this.lampOn = true;
    this.dim = 1;                 // the lamp turned low, after you've posted
    this.blurTo = 0;
    this.lit = new Array(30).fill(false);
    this.sheet = { top: 0.4, lift: 0 };          // where the paper should be, as fractions of the painting
    this.s = { lamp: 1, amb: 1, expo: 1, blur: 0, top: 0.55, lift: 0, eyes: 0, look: [0, 0], lit: new Float32Array(30), twitch: 0, wag: 0 };
    this.aim = [0, 0];
    this.presses = [];
    this.frames = [];
    this.images = new Map();
    this.view = { w: innerWidth, h: innerHeight, raise: 0 };
    this.clock = 40;
    this.layout = this.pick();
    this.ready = false;
    this.ok = this.start();
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.ready = false; });
    canvas.addEventListener("webglcontextrestored", () => { this.ok = this.start(); this.load(); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) this.run(); });
    if (matchMedia("(hover: hover)").matches) addEventListener("pointermove", (e) => {
      this.aim = [e.clientX / innerWidth - .5, e.clientY / innerHeight - .5]; this.wake(1200);
    }, { passive: true });
  }

  get geo() { return GEO[this.layout]; }
  get night() { return this.mood !== "morning"; }
  pick() { return this.view.w / Math.max(this.view.h, this.view.full || 0) < .82 ? "tall" : "wide"; }

  start() {
    const gl = this.gl = this.canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "low-power" });
    if (!gl) return false;
    const make = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    try {
      const p = this.prog = gl.createProgram();
      gl.attachShader(p, make(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, make(gl.FRAGMENT_SHADER, FRAG));
      gl.bindAttribLocation(p, 0, "p"); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      gl.useProgram(p);
    } catch (e) { console.warn("The room can't be lit here.", e.message); return false; }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.loc = {};
    const n = gl.getProgramParameter(this.prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const { name } = gl.getActiveUniform(this.prog, i); this.loc[name.replace("[0]", "")] = gl.getUniformLocation(this.prog, name); }
    this.tex = {};
    PLATES.forEach((name, i) => {
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, this.tex[name] = gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      gl.uniform1i(this.loc[name], i);
    });
    return true;
  }

  image(name) {
    const get = (last) => new Promise((yes, no) => {
      const im = new Image(); im.decoding = "async"; im.onload = () => yes(im); im.src = BASE + name + ".webp";
      im.onerror = () => (last ? (this.images.delete(name), no(new Error(name))) : setTimeout(() => get(true).then(yes, no), 900));
    });
    if (!this.images.has(name)) this.images.set(name, get());
    return this.images.get(name);
  }

  async upload(slot, name) {
    const im = await this.image(name), gl = this.gl;
    return () => {
      gl.activeTexture(gl.TEXTURE0 + PLATES.indexOf(slot)); gl.bindTexture(gl.TEXTURE_2D, this.tex[slot]);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };
  }

  /** Fetch the plates for this mood, then change the light while the eyes are closed. */
  async load() {
    if (!this.ok) return;
    const L = this.layout, a = this.night ? "night" : "morning", sky = { rain: "night", snow: "snow", morning: "morning" }[this.mood];
    const job = this.job = {};
    const first = await Promise.all([
      this.upload("roomA", `${L}-room-${a}`), this.upload("roomB", `${L}-room-lamp`), this.upload("catA", `${L}-cat-${a}`), this.upload("catB", `${L}-cat-lamp`),
      this.upload("sheetA", `${L}-paper-${a}`), this.upload("sheetB", `${L}-paper-lamp`), this.upload("street", `${L}-street-${sky}`), this.upload("windows", `${L}-street-windows`), this.upload("thirty", `${L}-street-thirty`),
    ]);
    if (job !== this.job) return;
    if (this.ready) { this.closing = true; this.wake(900); await new Promise((r) => setTimeout(r, calm.matches ? 0 : 240)); if (job !== this.job) return; }
    first.forEach((put) => put());
    this.shown = { mood: this.mood, layout: L }; this.closing = false;
    if (!this.ready) { this.ready = true; this.s.eyes = 0; }
    this.measure(); this.run(); this.onshow?.();
    this.keysReady = false;
    const keys = await Promise.all([this.upload("keysA", `${L}-keys-${a}`), this.upload("keysB", `${L}-keys-lamp`)]);
    if (job === this.job) { keys.forEach((put) => put()); this.keysReady = true; }
  }

  async change(mood) {
    if (mood === this.mood) return;
    const old = this.mood; this.mood = mood;
    try { await this.load(); } catch (e) { if (this.mood === mood) this.mood = old; throw e; }
  }

  /** view: the part of the window we can see. raise: true when a phone keyboard is open. */
  resize(view) {
    Object.assign(this.view, view);
    const L = this.pick();
    if (L !== this.layout) { this.layout = L; this.load(); }
    this.measure(); this.wake(400);
  }

  measure() {
    const { w, h, raise } = this.view, g = GEO[this.shown?.layout || this.layout], [W, H] = g.size, tall = H > W;
    const full = Math.max(h, this.view.full || 0), k = Math.max(w / W, (tall ? full * .94 : full) / H);
    const pw = W * k, ph = H * k;
    let y;
    if (raise) y = h - g.post[2][1] * ph - 12;                         // the machine sits on the phone's keyboard
    else y = tall ? Math.min(0, Math.max(h - ph, h * .985 - .925 * ph)) : (h - ph) * .6;
    this.map = { x: (w - pw) / 2, y, w: pw, h: ph };
    const dpr = Math.min(devicePixelRatio || 1, 2), cap = Math.sqrt(2.6e6 / (w * h * dpr * dpr)), q = dpr * Math.min(1, cap) * (this.quality || 1);
    const cw = Math.round(w * q), ch = Math.round(h * q);
    if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch; }
    this.onmeasure?.();
  }

  /** painting (0..1) to window pixels, and back */
  x(u) { return this.map.x + u * this.map.w; }
  y(v) { return this.map.y + v * this.map.h; }
  v(y) { return (y - this.map.y) / this.map.h; }
  box(pts) { const xs = pts.map((p) => this.x(p[0])), ys = pts.map((p) => this.y(p[1])); const l = Math.min(...xs), t = Math.min(...ys); return { left: l, top: t, width: Math.max(...xs) - l, height: Math.max(...ys) - t }; }

  press(name, hold = 90) {
    const g = this.geo; const down = .0028 / .8 / g.view[1];
    let at = g.keys[name], r = [g.keyR * 1.12, g.keyR * 1.0 * g.size[0] / g.size[1]];
    if (name === " ") r = [g.keyR * 7.6, r[1] * .7];
    if (name === "post" || name === "keep") {
      const q = g[name]; at = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2]; r = [(q[2][0] - q[3][0]) / 2 * 1.10, (q[2][1] - q[1][1]) / 2 * 1.36];
    }
    if (!at || !this.keysReady) return;
    const old = this.presses.find((p) => p.name === name);
    if (old) { old.until = this.now() + hold; return; }
    if (this.presses.length > 9) this.presses.shift();
    this.presses.push({ name, at: [at[0], at[1] + down, ...r], amt: 0, until: this.now() + hold });
    this.wake(500);
  }
  release(name) { const p = this.presses.find((q) => q.name === name); if (p) p.until = 0; }
  now() { return performance.now(); }

  pet() { this.s.twitch = 1; this.s.wag = 1; this.wake(2500); }
  wake(ms = 600) { this.lively = Math.max(this.lively || 0, this.now() + ms); this.run(); }

  run() {
    if (this.running || !this.ready || document.hidden) return;
    this.running = true; this.last = this.now();
    const loop = () => {
      if (!this.ready || document.hidden) { this.running = false; return; }
      const now = this.now(), quick = now < this.lively;
      if (!quick && calm.matches) { this.step(.05); this.draw(); this.running = false; return; }
      if (quick || now - this.last > 31) {
        const dt = Math.min(.05, (now - this.last) / 1000); this.last = now;
        this.step(dt); this.draw(); this.pace(now, quick);
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  // If the machine is struggling, paint fewer pixels rather than fewer frames.
  pace(now, quick) {
    if (!quick) { this.beat = 0; return; }
    if (this.beat) { this.slow = (this.slow || 16) * .94 + (now - this.beat) * .06; if (this.slow > 30 && (this.quality || 1) > .5) { this.quality = (this.quality || 1) * .8; this.slow = 16; this.measure(); } }
    this.beat = now;
  }

  step(dt) {
    const s = this.s, rest = calm.matches;
    if (!rest) this.clock += dt;
    const lampTo = this.lampOn ? this.dim : 0;
    s.lamp = ease(s.lamp, lampTo, lampTo > s.lamp ? 9 : 13, dt);
    // eyes get used to the dark, slowly
    const want = this.shown?.mood === "morning" ? 1 : this.lampOn ? 1 + (1 - this.dim) * .8 : 3.3;
    s.expo = ease(s.expo, want, want > s.expo ? 1.1 : 5, dt);
    s.eyes = ease(s.eyes, this.closing ? 0 : 1, this.closing ? 16 : 3.2, dt);
    s.blur = ease(s.blur, this.blurTo, 7, dt);
    s.top = ease(s.top, this.sheet.top, 15, dt); s.lift = this.sheet.lift;
    s.look[0] = ease(s.look[0], rest ? 0 : this.aim[0], 2.2, dt); s.look[1] = ease(s.look[1], rest ? 0 : this.aim[1], 2.2, dt);
    s.twitch = ease(s.twitch, 0, 7, dt); s.wag = ease(s.wag, 0, 1.1, dt);
    if (!rest && Math.random() < dt * .11) s.twitch = .7;
    for (let i = 0; i < 30; i++) s.lit[i] = ease(s.lit[i], this.lit[i] ? 1 : 0, 1.6, dt);
    const now = this.now();
    for (const p of this.presses) { const down = p.until > now || p.amt < .6 && !p.hit; p.amt = ease(p.amt, down ? 1 : 0, down ? 60 : 16, dt); if (p.amt > .6) p.hit = true; }
    this.presses = this.presses.filter((p) => !p.hit || p.amt > .01 || p.until > now);
    this.onframe?.(s);
  }

  draw(to) {
    const gl = this.gl, L = this.loc, s = this.s, g = GEO[this.shown.layout], m = to?.map || this.map, [w, h] = to?.view || [this.view.w, this.view.h];
    const f = (k, ...v) => L[k] && gl["uniform" + v.length + "f"](L[k], ...v);
    const cw = this.canvas.width, ch = this.canvas.height, mood = this.shown.mood, tall = g.size[1] > g.size[0];
    gl.viewport(0, 0, cw, ch);
    f("map", m.x / w, m.y / h, m.w / w, m.h / h); f("px", cw, ch); f("view", ...g.view);
    f("catBox", ...g.boxes.cat); f("sheetBox", ...g.boxes.paper); f("keysBox", ...(tall ? [0, .6, 1, 1] : [.25, .64, .75, 1]));
    const c = g.thirty.cells; f("cells", 0, 0, ...g.thirty.half); f("cell0", c[25][0], c[25][1]);
    for (let i = 0; i < 30; i++) gl.uniform1f(this.litLoc?.[i] ?? ((this.litLoc ??= [])[i] = gl.getUniformLocation(this.prog, `lit[${i}]`)), s.lit[i]);
    const at = new Float32Array(40), by = new Float32Array(10);
    this.presses.forEach((p, i) => { at.set(p.at, i * 4); by[i] = p.amt; });
    gl.uniform4fv(L.pressAt, at); gl.uniform1fv(L.pressBy, by);
    f("ears", ...g.ears[0], ...g.ears[1]); f("tails", ...g.tail[2], ...g.tail[1]); f("steamAt", ...g.steam);
    f("lampAt", (g.lamp[0][0] + g.lamp[1][0]) / 2, g.lamp[0][1] * .6 + g.lamp[1][1] * .4);
    f("t", this.clock); f("still", calm.matches ? 0 : 1);
    const eyes = s.eyes * s.eyes * (3 - 2 * s.eyes);
    f("amb", mood === "morning" ? 1.12 : 1.15); f("lamp", s.lamp * (mood === "morning" ? .8 : 1)); f("city", mood === "morning" ? 0 : 1);
    f("adapt", s.expo); f("expo", (1 + (s.expo - 1) * .10) * eyes); f("blur", to ? 0 : s.blur); f("margin", g.margin);
    f("rain", +(mood === "rain")); f("snow", +(mood === "snow")); f("morning", +(mood === "morning")); f("tall", +tall);
    f("top", to?.top ?? s.top - s.lift); f("foot", s.lift > .001 && !to ? g.paper.base - s.lift + .06 : 2);
    f("twitch", s.twitch * Math.sin(this.clock * 26) * .5 + s.twitch * .6); f("breath", Math.sin(this.clock * 1.55)); f("wag", s.wag * Math.sin(this.clock * 5.2) + .35 * Math.sin(this.clock * .7) * Math.max(0, Math.sin(this.clock * .11)));
    f("look", ...(to ? [0, 0] : s.look));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Where the room falls in a picture w by h. */
  frame(w, h) {
    const [W, H] = this.geo.size, k = Math.max(w / W, h / H);
    return { x: (w - W * k) / 2, y: H > W ? -Math.min(H * k - h, .10 * H * k) : (h - H * k) * .72, w: W * k, h: H * k };
  }
  /** The room as a picture, w by h, with room for `top` of paper. Returns a 2D canvas. */
  picture(w, h, top) {
    const map = this.frame(w, h);
    const old = [this.canvas.width, this.canvas.height];
    this.canvas.width = w; this.canvas.height = h;
    this.draw({ map, view: [w, h], top });
    const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(this.canvas, 0, 0);
    [this.canvas.width, this.canvas.height] = old; this.draw();
    return { canvas: c, map };
  }
}
