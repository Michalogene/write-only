import { VERT, FRAG } from "./glass.js";
import { GEO } from "./geometry.js";

const BASE = new URL("../assets/room/", import.meta.url).href;
const EDITION = "?6";                                    // pictures are kept for good, so new ones need a new name
const smooth = (k) => { k = Math.min(1, Math.max(0, k)); return k * k * k * (k * (k * 6 - 15) + 10); };
const between = (a, b, k) => a + (b - a) * k;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const ease = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const PLATES = ["roomA", "roomB", "catA", "catB", "sheetA", "sheetB", "keysA", "keysB", "sashA", "sashB", "back", "mid", "hero", "front", "thirty", "depth"];
const TOWN = ["back", "mid", "hero", "front"];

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
    this.s = { lamp: 1, amb: 1, expo: 1, blur: 0, top: 0.55, lift: 0, eyes: 0, look: [0, 0], lit: new Float32Array(30), twitch: 0, wag: 0, out: 0 };
    this.outTo = 0;               // 1 to be across the street
    this.hot = -1; this.next = -1;               // the window under the pointer, and the one that is today's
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
    this.quick = gl.getExtension("KHR_parallel_shader_compile"); this.go = null;
    try { this.here = this.settle(this.build(false)); } catch (e) { console.warn("The room can't be lit here.", e.message); return false; }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.tex = {};
    PLATES.forEach((name, i) => {
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, this.tex[name] = gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    });
    return true;
  }

  /** Hand the shader to the driver. It may take a second or two over it. */
  build(go) {
    const gl = this.gl, p = gl.createProgram(), parts = [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG(go)]].map(([type, src]) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); return s; });
    gl.bindAttribLocation(p, 0, "p"); gl.linkProgram(p); return { p, parts };
  }
  /** Take it back, ready to paint with. Waits if it isn't done. */
  settle({ p, parts }) {
    const gl = this.gl, loc = {}, lit = [];
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(parts.map((s) => gl.getShaderInfoLog(s)).join("") + gl.getProgramInfoLog(p));
    gl.useProgram(p);
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const { name } = gl.getActiveUniform(p, i); loc[name.replace("[0]", "")] = gl.getUniformLocation(p, name); }
    for (let i = 0; i < 30; i++) lit[i] = gl.getUniformLocation(p, `lit[${i}]`);
    PLATES.forEach((name, i) => gl.uniform1i(loc[name], i));
    return { p, loc, lit };
  }
  /** Get the way out ready while nobody is asking for it, and paint it once unseen: the first time is the slow one. */
  rehearse() {
    if (this.go?.loc) return;
    if (!this.ready || this.s.out || !this.able()) { clearTimeout(this.later); this.later = setTimeout(() => this.rehearse(), 500); return; }
    this.s.out = .3; this.draw(); this.s.out = 0; this.draw();
  }
  /** Can the window be opened yet? */
  able() {
    if (this.go?.loc) return true;
    this.go ??= this.build(true);
    if (this.quick && !this.gl.getProgramParameter(this.go.p, this.quick.COMPLETION_STATUS_KHR)) return false;
    this.go = this.settle(this.go); return true;
  }

  image(name) {
    const get = (last) => new Promise((yes, no) => {
      const im = new Image(); im.decoding = "async"; im.onload = () => yes(im); im.src = BASE + name + ".webp" + EDITION;
      im.onerror = () => (last ? (this.images.delete(name), no(new Error(name))) : setTimeout(() => get(true).then(yes, no), 900));
    });
    if (!this.images.has(name)) this.images.set(name, get());
    return this.images.get(name);
  }

  async upload(slot, name) {
    const im = await this.image(name), gl = this.gl;
    return () => {
      (this.wide ??= {})[slot] = im.width;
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
      this.upload("sheetA", `${L}-paper-${a}`), this.upload("sheetB", `${L}-paper-lamp`), this.upload("sashA", `${L}-sash-${a}`), this.upload("sashB", `${L}-sash-lamp`), this.upload("depth", `${L}-depth`),
      ...TOWN.map((k) => this.upload(k, `${L}-${k}-${sky}`)), this.upload("thirty", `${L}-hero-thirty`),
    ]);
    if (job !== this.job) return;
    if (this.ready) { this.closing = true; this.wake(900); await new Promise((r) => setTimeout(r, calm.matches ? 0 : 240)); if (job !== this.job) return; }
    first.forEach((put) => put()); 
    this.shown = { mood: this.mood, layout: L }; this.closing = false;
    if (!this.ready) { this.ready = true; this.s.eyes = 0; }
    this.measure(); this.run(); this.onshow?.();
    this.keysReady = false;
    const keys = await Promise.all([this.upload("keysA", `${L}-keys-${a}`), this.upload("keysB", `${L}-keys-lamp`)]);
    if (job === this.job) { keys.forEach((put) => put()); this.keysReady = true; if (this.quick) this.rehearse(); }
  }

  /** Go through the window, or come back. */
  travel(out) { this.outTo = +out; if (calm.matches && this.able()) this.s.out = this.outTo; this.wake(400); }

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
    const full = Math.max(h, this.view.full || 0), small = !tall && h < 520;             // on a phone held sideways, size matters more than seeing it all
    const k = Math.max(w / (small ? H * 16 / 9 : W), (tall ? full * .94 : full) / H);
    const pw = W * k, ph = H * k;
    let y;
    if (raise) y = h - g.post[2][1] * ph - 12;                         // the machine sits on the phone's keyboard
    else y = tall ? Math.min(0, Math.max(h - ph, h * .985 - .925 * ph)) : (h - ph) * (small ? .6 : 1);                                   // if something has to go, it is sky, never the keys
    this.map = { x: (w - pw) / 2, y, w: pw, h: ph }; this.there = this.across(g);
    const dpr = Math.min(devicePixelRatio || 1, 2), cap = Math.sqrt(2.6e6 / (w * h * dpr * dpr)), q = dpr * Math.min(1, cap) * (this.quality || 1);
    const cw = Math.round(w * q), ch = Math.round(h * q);
    if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch; }
    this.onmeasure?.();
  }

  /** Where the city falls once you are through the window: the building to one side, words on the other. */
  across(g) {
    const { w, h } = this.view, [x0, y0, x1, y1] = g.near, r = g.size[0] / g.size[1], tall = r < 1, c = g.thirty.cells;
    const cover = Math.max(h * 1.03 / (y1 - y0), w * 1.03 / (x1 - x0) / r), wide = (c[4][0] - c[0][0]) * 1.32;
    const H = tall ? Math.max(cover, Math.min(w * .78 / wide / r, h * .60 / (c[25][1] - c[0][1]) / 1.3)) : cover, W = H * r;
    const keep = (at, a, b, size, room) => Math.min(-a * size, Math.max(room - b * size, at));     // never past the edge of the painting
    return { x: keep(w * (tall ? .5 : .70) - c[2][0] * W, x0, x1, W, w), y: keep(tall ? h * .265 - c[0][1] * H : (h - (y0 + y1) * H) / 2, y0, y1, H, h), w: W, h: H };
  }

  /**
   * The way out, `out` of it done. You get up, the latch turns, the window opens outwards, and you leave through it over the roofs.
   * eye: metres from the chair (right, forward, up). lens: where the painting would sit if you had stayed.
   */
  journey(out) {
    const m = this.map, to = this.there, g = this.geoShown, tall = g.size[1] > g.size[0], c = g.thirty.cells, [vx, vy] = g.view, far = g.city.hero[4], reach = far * .325;
    const e = smooth(out), go = smooth((out - .10) / .90), fwd = reach * (Math.exp(6 * go) - 1) / (Math.exp(6) - 1), past = Math.max(0, fwd - g.window.z) / reach;
    const up = smooth(out / .52), eye = [(tall ? -.10 : .045) * up + past * (tall ? -1.5 : 2.2), fwd, (tall ? .19 : .115) * up + past * 2];
    // where the building should be on the screen, and so how the lens has to sit
    const bx = c[2][0], by = (c[2][1] + c[27][1]) / 2, k = Math.pow(to.h / m.h, e), w = m.w * k, h = m.h * k, left = (far - fwd) / far;
    const x = between(m.x + bx * m.w, to.x + bx * to.w, e) - bx * w, y = between(m.y + by * m.h, to.y + by * to.h, e) - by * h;
    const lens = { w: w * left, h: h * left };
    lens.x = x + .5 * w - lens.w * (.5 - eye[0] / (far - fwd) / vx); lens.y = y + g.horizon * h - lens.h * (g.horizon + eye[2] / (far - fwd) / vy);
    return { lens, eye, indoors: 1 - smooth((fwd - g.stand.wall + .22) / .24), away: smooth((out - .60) / .36), turn: smooth(out / .13) * 1.5, ajar: smooth((out - .07) / .47) * 1.62, low: smooth(out / .3) };
  }
  /** The mouse sways the city a little. This many window pixels, for whatever is laid over it. */
  sway() { const k = 1.1 * (1 - .6), l = this.s.look; return [-l[0] * .011 * k * this.there.w, -l[1] * .006 * k * this.there.h]; }
  get geoShown() { return GEO[this.shown?.layout || this.layout]; }

  /** painting (0..1) to window pixels, and back */
  x(u) { return this.map.x + u * this.map.w; }
  y(v) { return this.map.y + v * this.map.h; }
  v(y) { return (y - this.map.y) / this.map.h; }
  box(pts) { const xs = pts.map((p) => this.x(p[0])), ys = pts.map((p) => this.y(p[1])); const l = Math.min(...xs), t = Math.min(...ys); return { left: l, top: t, width: Math.max(...xs) - l, height: Math.max(...ys) - t }; }

  press(name, hold = 90) {
    const g = this.geo, round = g.size[0] / g.size[1];
    let at = g.keys[name], fall = .0028 / .8 / g.view[1], plate = 0, square = 2, over = [0, 9, 0, 1], r;
    if (name === "post" || name === "keep") {
      const q = g[name]; at = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2]; r = [(q[2][0] - q[3][0]) / 2 * 1.06, (q[2][1] - q[1][1]) / 2 * 1.28]; fall = 0; square = 8;
    } else if (name === " ") {
      r = [g.keyR * 7.95, g.keyR * round * .54]; at = [at[0], at[1] + g.keyR * round * .33]; fall *= .0026 / .0028; square = 8;
    } else if (at) {
      const first = "1QAZ", rows = [...first].map((k) => g.keys[k][1]), row = rows.indexOf(at[1]), bar = g.keys[" "], side = name.length > 1;
      const size = (i) => (g.keys["2WSX"[i]][0] - g.keys[first[i]][0]) * .0102 / .0252;      // the nearer the row, the bigger its keys
      const wide = size(row), high = wide * round * .72;
      r = [wide, high]; plate = row % 2;
      if (row < 3 && !side) over = [(g.keys[first[row + 1]][0] - at[0]) / wide, (rows[row + 1] - at[1]) / high, size(row + 1) / wide * 2.4706, size(row + 1) / wide];
      else if (row < 3) over = [0, (rows[row + 1] - at[1]) / high, 99, size(row + 1) / wide];
      else if (Math.abs(at[0] - bar[0]) < g.keyR * 7.95) over = [0, (bar[1] - g.keyR * round * .19 - at[1]) / high, 0, 1];
      at = [at[0], at[1] - high * .06];
    }
    if (!at || !this.keysReady) return;
    const old = this.presses.find((p) => p.name === name);
    if (old) { old.until = this.now() + hold; return; }
    if (this.presses.length > 9) this.presses.shift();
    this.presses.push({ name, at: [...at, ...r], how: [fall, plate, square], over, amt: 0, until: this.now() + hold });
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
    if (this.beat && now - this.beat < 250) this.slow = (this.slow || 16) * .94 + (now - this.beat) * .06;
    // never on the way through the window, and painted again at once: a canvas that changes size is wiped
    if (this.slow > 30 && (this.quality || 1) > .5 && this.s.out === this.outTo) { this.quality = (this.quality || 1) * .8; this.slow = 16; this.measure(); this.draw(); }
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
    const wait = this.outTo && !s.out && !this.able(), way = wait ? 0 : this.outTo - s.out;
    if (wait) this.lively = Math.max(this.lively || 0, this.now() + 300);
    if (way) { s.out = rest ? this.outTo : s.out + Math.sign(way) * Math.min(Math.abs(way), dt / (way > 0 ? 3.3 : 2.1)); this.lively = Math.max(this.lively || 0, this.now() + 300); }
    s.air = smooth((s.out - .07) / .47);          // how far the window is open, for the ears
    const now = this.now();
    for (const p of this.presses) { const down = p.until > now || p.amt < .6 && !p.hit; p.amt = ease(p.amt, down ? 1 : 0, down ? 60 : 16, dt); if (p.amt > .6) p.hit = true; }
    this.presses = this.presses.filter((p) => !p.hit || p.amt > .01 || p.until > now);
    this.onframe?.(s);
  }

  draw(to) {
    const gl = this.gl, s = this.s, g = GEO[this.shown.layout], out = to ? 0 : s.out, { p: prog, loc: L, lit } = out > 0 && this.able() ? this.go : this.here,
      trip = out > 0 ? this.journey(out) : { lens: to?.map || this.map, eye: [0, 0, 0], indoors: 1, away: 0, turn: 0, ajar: 0, low: 0 }, m = trip.lens, [w, h] = to?.view || [this.view.w, this.view.h];
    const f = (k, ...v) => L[k] && gl["uniform" + v.length + "f"](L[k], ...v);
    const cw = this.canvas.width, ch = this.canvas.height, mood = this.shown.mood, tall = g.size[1] > g.size[0];
    gl.useProgram(prog); gl.viewport(0, 0, cw, ch);
    f("map", m.x / w, m.y / h, m.w / w, m.h / h); f("px", cw, ch); f("eye", ...trip.eye); f("horizon", g.horizon);
    f("indoors", trip.indoors); f("away", trip.away); f("ajar", trip.ajar); f("turn", trip.turn);
    const W = g.window, across = m.w / w * cw, dense = (k) => (this.wide?.[k] || 1200) / (g.city[k][2] - g.city[k][0]);      // painted pixels across the whole width
    for (const k of TOWN) f(k + "Box", ...g.city[k].slice(0, 4));
    f("townZ", ...TOWN.map((k) => g.city[k][4])); f("townFine", ...TOWN.map((k) => Math.log2(dense(k) / 2130)));
    f("townLod", ...TOWN.map((k) => Math.max(0, Math.log2(dense(k) * (g.city[k][4] - trip.eye[1]) / g.city[k][4] / across))));
    f("leaves", W.hinges[0], W.meet, W.hinges[1], W.z); f("sashBox", ...g.boxes.sash); f("armBox", ...W.arms); f("pinBox", ...W.pin); f("leafEnd", W.leaf); f("sill", W.foot - .02); f("bare", ...(tall ? [.42, .556, .5, .985] : [.39, .558, .704, .8]));
    f("stand", g.stand.cat, g.stand.paper, g.stand.wall); f("roomLod", Math.max(0, Math.log2(g.size[0] / across)));
    f("view", ...g.view);
    f("catBox", ...g.boxes.cat); f("sheetBox", ...g.boxes.paper); f("keysBox", ...g.boxes.keys);
    const c = g.thirty.cells; f("cells", 0, 0, ...g.thirty.half); f("cell0", c[0][0], c[0][1]);
    for (let i = 0; i < 30; i++) gl.uniform1f(lit[i], s.lit[i] + (i === this.hot && s.lit[i] > .5 ? .45 * trip.away : i === this.next ? (1 - s.lit[i]) * (.13 + .07 * Math.sin(this.clock * 1.9)) : 0));       // somebody has left a candle in today's
    const at = new Float32Array(40), how = new Float32Array(40), over = new Float32Array(40);
    this.presses.forEach((p, i) => { at.set(p.at, i * 4); how.set([p.amt, ...p.how], i * 4); over.set(p.over, i * 4); });
    gl.uniform4fv(L.pressAt, at); gl.uniform4fv(L.pressHow, how); gl.uniform4fv(L.pressOver, over);
    f("ears", ...g.ears[0], ...g.ears[1]); f("tails", ...g.tail[2], ...g.tail[1]); f("steamAt", ...g.steam);
    f("lampAt", (g.lamp[0][0] + g.lamp[1][0]) / 2, g.lamp[0][1] * .6 + g.lamp[1][1] * .4);
    f("t", this.clock); f("still", calm.matches ? 0 : 1);
    const eyes = s.eyes * s.eyes * (3 - 2 * s.eyes);
    f("amb", mood === "morning" ? 1.12 : 1.15); f("lamp", s.lamp * (mood === "morning" ? .8 : 1)); f("city", mood === "morning" ? 0 : 1);
    f("adapt", s.expo); f("expo", (1 + (s.expo - 1) * .10) * eyes); f("blur", to ? 0 : s.blur);
    f("rain", +(mood === "rain")); f("snow", +(mood === "snow")); f("morning", +(mood === "morning")); f("tall", +tall);
    f("top", to?.top ?? between(s.top - s.lift, Math.max(s.top, g.paper.base - .03), trip.low)); f("foot", s.lift > .001 && !to ? g.paper.base - s.lift + .06 : 2);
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
