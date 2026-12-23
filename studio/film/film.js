// The launch film, one frame at a time. It is the room itself, filmed: same shader, same machine, same words.
import { Room } from "/app/room.js";
import { GEO } from "/app/geometry.js";
import { measure } from "/app/count.js";
import { FPS, LONG, ONE, TWO, THREE, KEYS, T } from "./script.js";

const W = 1920, H = 1080, out = document.querySelector("#out"), x = out.getContext("2d", { willReadFrequently: false });
const clamp = (k, a = 0, b = 1) => Math.min(b, Math.max(a, k)), mix = (a, b, k) => a + (b - a) * k;
const ss = (a, b, t) => { const k = clamp((t - a) / (b - a)); return k * k * (3 - 2 * k); };
const s5 = (a, b, t) => { const k = clamp((t - a) / (b - a)); return k * k * k * (k * (k * 6 - 15) + 10); };
const outq = (a, b, t) => 1 - (1 - clamp((t - a) / (b - a))) ** 3;

// ---- the room, held still
Object.defineProperty(window, "devicePixelRatio", { value: 1 });
const stage = document.createElement("canvas"); stage.width = W; stage.height = H;
const room = new Room(stage), big = new URLSearchParams(location.search).get("big") !== "0";
room.run = () => {}; room.rehearse = () => {}; room.view = { w: W, h: H, raise: 0 }; room.layout = "wide";
if (big) {
  const { GEO: G2 } = await import("/studio/renders/film/geometry.js"); GEO.wide.boxes = G2.wide.boxes; GEO.wide.window = G2.wide.window;
  const plain = room.image.bind(room);
  room.image = (name) => {
    if (!/^wide-((room|cat|paper|keys|sash)-(lamp|night)|depth|hero-night|hero-thirty|mid-night)$/.test(name)) return plain(name);
    return new Promise((yes, no) => { const i = new Image(); i.onload = () => yes(i); i.onerror = no; i.src = `/studio/renders/film/plates/${name}.webp`; });
  };
}
const face = async (n, f) => { const k = new FontFace(n, `url(/assets/fonts/${f})`); document.fonts.add(await k.load()); };
await Promise.all([room.load(), face("Courier Prime", "courier-prime-latin-400-normal.woff2"), face("Averia", "averia-serif-libre-latin-400-normal.woff2")]);
while (!room.keysReady) await new Promise((r) => setTimeout(r, 50));
while (!room.able()) await new Promise((r) => setTimeout(r, 50));
room.closing = false; room.next = -1;
const g = GEO.wide, [vx, vy] = g.view, Zp = g.stand.paper, PW = 3200, PH = 1350;
const journey = Room.prototype.journey.bind(room);
let trip; room.journey = () => trip;

const deep = await (async () => {                       // how far a thing on the machine is
  const i = new Image(); i.src = "/assets/room/wide-depth.webp?6"; await i.decode();
  const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const q = c.getContext("2d"); q.drawImage(i, 0, 0);
  return (u, v) => 1 / (q.getImageData(u * i.width | 0, v * i.height | 0, 1, 1).data[0] / 255 * 2);
})();

// ---- the camera
/** Look at `at` on the sheet, `z` of the painting wide, from `eye` metres off the chair. */
function lens(cx, cy, z, eye = [0, 0, 0], Z = Zp) {
  const w = W / z * (Z - eye[1]) / Z, h = w * PH / PW;
  const sx = ((cx - .5) * vx * Z - eye[0]) / (Z - eye[1]), sy = ((g.horizon - cy) * vy * Z - eye[2]) / (Z - eye[1]);
  return { x: W / 2 - (.5 + sx / vx) * w, y: H / 2 - (g.horizon - sy / vy) * h, w, h };
}
const screen = (p, c = trip) => { const d = p[1] - c.eye[1], sx = (p[0] - c.eye[0]) / d, sy = (p[2] - c.eye[2]) / d; return [c.lens.x + (.5 + sx / vx) * c.lens.w, c.lens.y + (g.horizon - sy / vy) * c.lens.h, d]; };
const world = (sx, sy, d, c = trip) => [c.eye[0] + ((sx - c.lens.x) / c.lens.w - .5) * vx * d, c.eye[1] + d, c.eye[2] + (g.horizon - (sy - c.lens.y) / c.lens.h) * vy * d];
const paint = (u, v, Z) => [(u - .5) * vx * Z, Z, (g.horizon - v) * vy * Z];
const at = (u, v, Z) => screen(paint(u, v, Z));

const TURN = T.back + .45;                              // out in the rain, where nobody sees the clock change
const HOME = { cx: .5, cy: .5, z: .75 };
const POST = { cx: .535, cy: .600, z: .375 };
/** The slow push that runs through the end of the film and into its beginning. */
function chair(tau) {
  const z = Math.min(.75, .640 * Math.exp(-.034 * tau - (tau > 0 ? .0100 * tau * tau : 0))), k = ss(0, 4.6, tau);
  const half = z / 2 * (H / W) * (PW / PH), cy = clamp(mix(.50, .435, k), half, 1 - half);
  return { cx: .5 + (tau > 0 ? .004 * k : 0), cy, z };
}
const blend = (a, b, k) => ({ cx: mix(a.cx, b.cx, k), cy: mix(a.cy, b.cy, k), z: Math.exp(mix(Math.log(a.z), Math.log(b.z), k)) });

let posing = false;
function camera(t) {
  if (posing) return { lens: lens(.503, .487, .70), eye: [0, 0, 0], indoors: 1, away: 0, turn: 1.5, ajar: 1.42, low: 0 };
  const idle = { indoors: 1, away: 0, turn: 0, ajar: 0, low: 0 }, home = t > TURN;
  const tau = home ? t - LONG : t;
  if (t < T.leave || t >= T.home) {
    let c = chair(tau);
    if (!home) { c = blend(c, POST, s5(4.42, 5.26, t)); c = blend(c, { ...POST, z: .355 }, ss(T.post, T.shut, t)); c = blend(c, HOME, s5(T.shut + .02, T.leave + .75, t)); }
    // a head is never quite still
    const sway = home ? ss(T.home, T.home + 1.4, t) : 1 - ss(T.post - .6, T.open, t), eye = t > T.open && t < T.shut ? [0, 0, 0] : [sway * .010 * Math.sin(tau * .62 + .4), 0, sway * .004 * Math.sin(tau * .83 + 1.1)];
    return { lens: lens(c.cx, c.cy, c.z, eye), eye, ...idle };
  }
  const o = t < T.back ? (t - T.leave) / (T.there - T.leave) : 1 - (t - T.back) / (T.home - T.back);
  const c = home ? blend(chair(tau), HOME, ss(T.home, T.home - .5, t)) : blend(blend(chair(tau), { ...POST, z: .355 }, 1), HOME, s5(T.shut + .02, T.leave + .75, t));
  room.map = lens(c.cx, c.cy, c.z); room.there = room.across(g);
  const j = journey(clamp(o));
  { // stay in the chair a little longer than the page does: what stands behind the machine was never painted
    const left = g.city.hero[4] - j.eye[1], up = s5(0, .52, o), dx = -.040 * up, dz = -.100 * up; j.eye = [j.eye[0] + dx, j.eye[1], j.eye[2] + dz];
    j.lens = { ...j.lens, x: j.lens.x + j.lens.w * dx / left / vx, y: j.lens.y - j.lens.h * dz / left / vy };
  }
  const c0 = g.thirty.cells[0], into = (q) => s5(T.light - 1.25, T.light + 1.1, q) * (1 + .035 * (q - T.light)), lean = t < T.back ? into(t) : into(T.back) * (1 - s5(T.back - .05, T.back + .85, t)), near = screen(paint(c0[0], c0[1], g.city.hero[4]), j), k = 1 + .92 * lean;
  j.lens = { ...j.lens, x: mix(near[0], 1235, clamp(lean / 1.03)) - (near[0] - j.lens.x) * k, y: mix(near[1], 420, clamp(lean / 1.03)) - (near[1] - j.lens.y) * k, w: j.lens.w * k, h: j.lens.h * k };
  return j;
}

// ---- the page
const COLS = 21.5, CH = PW * (g.paper.right - g.paper.left) * .9 / COLS, SIZE = CH / .6, LINE = SIZE * 1.42, BASE = g.paper.base * PH;
const LINES = [ONE, TWO, "", THREE], typedAt = (t) => KEYS.filter((k) => k.t <= t && (t > T.home ? k.next : !k.next && t < T.pull + 9));
const rolled = (t) => {                                  // how many lines have been fed, with the little overshoot of a ratchet
  if (t > T.home) return 1; let n = 1;
  for (const k of KEYS) if (k.ch === "\n" && k.t <= t) { const d = (t - k.t) / .13; n += d >= 1.6 ? 1 : 1 - Math.exp(-4.2 * d) * Math.cos(4.4 * d); } return n;
};
const topOf = (n) => (BASE - Math.max(1.55, n) * LINE - LINE * 1.25) / PH;
function letters(t) {                                    // [line, column, character, how fresh]
  const list = []; if (t < T.home) [...ONE].forEach((ch, i) => list.push([0, i, ch, 9]));
  const col = {}; for (const k of typedAt(t)) { if (k.ch === "\n") continue; const c = col[k.line] = (col[k.line] ?? -1) + 1; list.push([k.line, c, k.ch, t - k.t]); }
  return list;
}
const uneven = (i, j) => (Math.sin(i * 12.9 + j * 78.2) * 43758.5) % 1;
function ink(q, list, line0, left) {
  q.font = `${SIZE}px "Courier Prime"`; q.textBaseline = "alphabetic"; q.textAlign = "left"; q.fillStyle = "#1c130d";
  for (const [l, c, ch, age] of list) {
    if (ch === " ") continue; const e = uneven(l, c); q.globalAlpha = .93 - .10 * Math.abs(e);
    q.shadowColor = "#1c130d"; q.shadowBlur = age < .09 ? 3 : 1.1; q.fillText(ch, left + c * CH, line0 + l * LINE + e * 1.1);
  }
  q.globalAlpha = 1; q.shadowBlur = 0;
}
const LEFT = (g.paper.left + (g.paper.right - g.paper.left) * .5) * PW - 19 * CH / 2 - CH * .2;
function words(t) {
  const n = rolled(t), list = letters(t); if (!list.length) return;
  const [x0, y0] = at(0, 0, Zp), [x1] = at(1, 0, Zp), k = (x1 - x0) / PW;
  x.save(); x.beginPath(); x.rect(0, 0, W, at(0, g.paper.base, Zp)[1]); x.clip(); x.globalCompositeOperation = "multiply"; x.setTransform(k, 0, 0, k, x0, y0);
  ink(x, list, BASE - LINE * .30 - (n - 1) * LINE - LINE * .28, LEFT); x.restore();
}

// ---- the names on the slabs, and the counter
const mid = (q) => [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2], Zs = Object.fromEntries(["post", "keep", "count"].map((k) => [k, deep(...mid(g[k]))]));
function slabs(t, L, blur) {
  const s = letters(t).length ? typedText(t) : "", left = 280 - measure(s).length, cap = (g.post[2][1] - g.post[1][1]);
  const put = (id, words, font, size, color, dy = 0, glow = 0) => {
    const [u, v] = mid(g[id]), a = at(u, v, Zs[id]), b = at(u, v + cap, Zs[id]); x.font = `${(b[1] - a[1]) * size}px "${font}"`; x.fillStyle = color; x.shadowColor = "#e0913d"; x.shadowBlur = glow * (b[1] - a[1]) * .2;
    x.fillText(words, a[0], a[1] + dy * (b[1] - a[1])); x.shadowBlur = 0;
  };
  const down = pushed(t), lit = .22 + .78 * L;
  x.save(); x.textAlign = "center"; x.textBaseline = "middle"; if (blur > .02) x.filter = `blur(${(blur * 9).toFixed(2)}px)`;
  x.globalAlpha = lit; put("keep", "Keep", "Averia", .5, "#3a2a1c", .09); put("post", "Post", "Averia", .5, "#ffe3c4", .09 + .05 * down);
  x.globalAlpha = 1; put("count", String(left), "Courier Prime", .54, L > .3 ? "#e9cf9f" : "#d9b77e", .02, 1); x.restore();
}
function typedText(t) {
  if (t > T.pull && t < T.home) return ""; let s = t > T.home ? "" : ONE;
  for (const k of typedAt(t)) s += k.ch; return s;
}
const pushed = (t) => ss(T.post - .05, T.post, t) * (1 - ss(T.post + .10, T.post + .24, t));

// ---- the keys go down
const caps = {}; function cap(name) { if (!caps[name]) { room.presses = []; room.press(name); caps[name] = room.presses[0]; room.presses = []; } return caps[name]; }
const LAST = { ".": ".", "?": "?", " ": " ", "\n": "Enter" };
function keysAt(t) {
  const down = new Map();
  for (const k of KEYS) { const d = t - k.t, a = d < 0 ? ss(-.045, 0, d) : 1 - ss(.045, .15, d); if (a > .004) { const n = LAST[k.ch] || k.ch.toUpperCase(); down.set(n, Math.max(a, down.get(n) || 0)); if (/[A-Z?]/.test(k.ch)) down.set("Shift", Math.max(a, down.get("Shift") || 0)); } }
  const p = pushed(t); if (p > .004) down.set("post", p);
  return [...down].slice(0, 10).map(([n, amt]) => ({ ...cap(n), amt }));
}

// ---- the page that leaves
const sky = document.createElement("canvas"); sky.width = W; sky.height = H;
const gl = sky.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
const NX = 26, NY = 32, PAGE_W = (g.paper.right - g.paper.left) * vx * Zp, PAGE_H = .300;
const prog = (() => {
  const p = gl.createProgram(), add = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); };
  add(gl.VERTEX_SHADER, `#version 300 es
in vec3 at; in vec2 uv; in vec2 pic; in vec3 lit; out vec2 q, c; out vec3 l; void main(){ q=uv; c=pic; l=lit; gl_Position=vec4(at,1.); }`);
  add(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float; in vec2 q, c; in vec3 l; out vec4 o; uniform sampler2D page, light; uniform float gone, floorY, away; uniform vec3 night;
void main(){ if (gl_FragCoord.y < floorY) discard;
  vec3 lamp = texture(light, clamp(c, .004, .996)).rgb; vec3 t = texture(page, q).rgb; if (!gl_FrontFacing) t = mix(vec3(1.), texture(page, q, 2.5).rgb, .16);
  vec3 a = pow(lamp, vec3(2.2)) * mix(1., l.x, gone), b = night * l.y + vec3(1.,.62,.30) * l.z * .30;
  o = vec4(pow(mix(a, b, away), vec3(1./2.2)) * t, 1.); }`);
  gl.linkProgram(p); gl.useProgram(p); return p;
})();
const loc = (n) => gl.getUniformLocation(prog, n), buf = gl.createBuffer(), idx = gl.createBuffer(), quad = [];
for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; quad.push(a, b, a + 1, a + 1, b, b + 1); }
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(quad), gl.STATIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
[["at", 3, 0], ["uv", 2, 3], ["pic", 2, 5], ["lit", 3, 7]].forEach(([n, k, off]) => { const l = gl.getAttribLocation(prog, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, 40, off * 4); });
const LIGHT = [.386, 0, .614, .5778];
function put(unit, source, name) {
  gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  const e = gl.getExtension("EXT_texture_filter_anisotropic"); if (e) gl.texParameterf(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 8); gl.uniform1i(loc(name), unit);
}
const TOP4 = topOf(4);
{ // what is written on it, and how the lamp falls where it stood
  const c = document.createElement("canvas"), k = 1.6, y0 = TOP4 * PH, px = g.paper.left * PW; c.width = Math.round((g.paper.right - g.paper.left) * PW * k); c.height = Math.round(c.width * PAGE_H / PAGE_W);
  const q = c.getContext("2d"); q.fillStyle = "#fff"; q.fillRect(0, 0, c.width, c.height); q.setTransform(k, 0, 0, k, -px * k, -y0 * k);
  ink(q, letters(T.post), BASE - LINE * .30 - 3 * LINE - LINE * .28, LEFT); put(0, c, "page");
  trip = { lens: lens(.5, .289, .34 * 1.0), eye: [0, 0, 0], indoors: 1, away: 0, turn: 0, ajar: 0, low: 0 };
  const w = W / .7; trip.lens = { x: W / 2 - .5 * w, y: 0, w, h: w * PH / PW };
  set(5); room.s.top = .001; room.presses = []; room.draw();
  const l = document.createElement("canvas"), m = trip.lens; l.width = 512; l.height = 720;
  l.getContext("2d").drawImage(stage, m.x + LIGHT[0] * m.w, m.y + .004 * m.h, (LIGHT[2] - LIGHT[0]) * m.w, (LIGHT[3] - .004) * m.h, 0, 0, 512, 720); put(1, l, "light");
}
/** Pass smoothly through [o, value] pairs. */
const through = (pts, o) => { let i = 0; while (i < pts.length - 2 && o > pts[i + 1][0]) i++; const p = (k) => pts[clamp(k, 0, pts.length - 1)], [a, va] = p(i), [b, vb] = p(i + 1), k = clamp((o - a) / (b - a)), h = b - a;
  const m = (j) => (j <= 0 || j >= pts.length - 1 ? 0 : (p(j + 1)[1] - p(j - 1)[1]) / (p(j + 1)[0] - p(j - 1)[0])) * h, k2 = k * k, k3 = k2 * k; return (2 * k3 - 3 * k2 + 1) * va + (k3 - 2 * k2 + k) * m(i) + (3 * k2 - 2 * k3) * vb + (k3 - k2) * m(i + 1); };
function flight(t) {
  if (t < T.pull || t > T.light + .03) return false;
  const o = clamp((t - T.leave) / (T.there - T.leave)), d = t - T.pull;
  const rise = .315 * (1 - Math.exp(-((d / .15) ** 1.7))), start = [0, Zp, (g.horizon - TOP4) * vy * Zp - PAGE_H / 2 + rise];
  const c0 = g.thirty.cells[0], goal = trip.away > 0 || o > .3 ? at(c0[0], c0[1], g.city.hero[4]) : [600, 200];
  const D = Math.exp(through([[0, Math.log(.93)], [.18, Math.log(.90)], [.34, Math.log(1.12)], [.46, Math.log(1.6)], [.58, Math.log(2.1)], [.72, Math.log(3.4)], [.86, Math.log(9)], [1, Math.log(54)]], o));
  const pull = s5(.62, .97, o), sx = mix(through([[0, 960], [.2, 985], [.36, 930], [.5, 900], [.64, 1010], [.8, 1010], [1, 1000]], o), goal[0], pull), sy = mix(through([[0, 330], [.2, 330], [.36, 400], [.5, 520], [.64, 430], [.8, 330], [1, 300]], o), goal[1], pull);
  const fly = ss(.18, .85, d), b = world(sx, sy, D), P = start.map((v, i) => mix(v, b[i], fly));
  const e = d - .2, wild = ss(.12, .7, d), pitch = wild * (-.30 + .42 * Math.sin(e * 3.1 + .2)) - ss(.42, .60, o) * .45, yaw = wild * (.50 * Math.sin(e * 2.3 + .5)) + ss(.62, 1, o) * .9, roll = wild * (.20 * Math.sin(e * 2.7 + 2.4)) + ss(.66, 1, o) * .9;
  const size = mix(1, 1.9, ss(.72, 1, o)), bend = wild * .030, cy = Math.cos(yaw), sny = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  const place = (u, v) => {
    let X = (u - .5) * PAGE_W, Z = (.5 - v) * PAGE_H, Y = bend * (Math.sin(v * 4.6 - e * 8.5 + u * 1.4) * (.35 + v * .8) + .55 * Math.sin(u * 4 + e * 6.1));
    [X, Z] = [X * cr - Z * sr, X * sr + Z * cr]; [Y, Z] = [Y * cp - Z * sp, Y * sp + Z * cp]; [X, Y] = [X * cy - Y * sny, X * sny + Y * cy];
    return [P[0] + X * size, P[1] + Y * size, P[2] + Z * size];
  };
  const data = new Float32Array((NX + 1) * (NY + 1) * 10); let n = 0;
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
    const u = i / NX, v = j / NY, p = place(u, v), a = place(u + .02, v), b2 = place(u, v + .02), [X, Y, dist] = screen(p);
    const e1 = a.map((q, k) => q - p[k]), e2 = b2.map((q, k) => q - p[k]); let N = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const l = Math.hypot(...N) || 1; N = N.map((q) => q / l);
    const L = [-.42 - p[0], .35 - p[1], .30 - p[2]], ld = Math.hypot(...L), face = Math.abs((N[0] * L[0] + N[1] * L[1] + N[2] * L[2]) / ld), f = Math.abs(N[1]);
    const lu = (.5 + p[0] / p[1] / vx - LIGHT[0]) / (LIGHT[2] - LIGHT[0]), lv = (g.horizon - p[2] / p[1] / vy - .004) / (LIGHT[3] - .004);
    data.set([X / W * 2 - 1, 1 - Y / H * 2, clamp(dist / 120, 0, .999), u, v, lu, lv, (.42 + .72 * face) * clamp(1.25 - .32 * ld, .3, 1.1), .55 + .60 * f + .22 * N[2], Math.exp(-Math.max(0, p[1] - 1.1) * .55)], n); n += 10;
  }
  gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.enable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
  gl.uniform1f(loc("gone"), ss(.05, .5, d)); gl.uniform1f(loc("away"), ss(1.30, 2.1, P[1])); gl.uniform3f(loc("night"), .27, .33, .46);
  gl.uniform1f(loc("floorY"), d < .30 ? H - at(0, g.paper.base, Zp)[1] : -1);
  gl.drawElements(gl.TRIANGLES, quad.length, gl.UNSIGNED_SHORT, 0); return true;
}

// ---- X's own composer, in its window, with nothing behind it but lamplight
const soft = await (async () => { const css = await (await fetch("/extension/dress.css")).text(), i = new Image(); i.src = css.match(/href='(data:image\/webp;base64,[^']+)'/)[1]; await i.decode(); return i; })();
const XMARK = new Path2D("M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z");
const ARROW = new Path2D("M0 0L0 17.2L4.1 13.4L6.6 19.4L9.3 18.2L6.8 12.4L12.2 12.2Z");
const UI = '"Segoe UI", Arial, sans-serif';
function composer(t) {
  const k = outq(T.open, T.open + .24, t) * (1 - ss(T.shut, T.shut + .13, t)); if (k <= 0) return;
  const w = 980, h = 800, s = mix(.94, 1, k), X = (W - w) / 2, Y = (H - h) / 2 + 6, R = 14, bar = 54;
  x.save(); x.globalAlpha = k; x.translate(W / 2, H / 2 + (1 - k) * 26); x.scale(s, s); x.translate(-W / 2, -H / 2);
  x.shadowColor = "#000c"; x.shadowBlur = 90; x.shadowOffsetY = 30; x.fillStyle = "#1f1b18"; x.beginPath(); x.roundRect(X, Y, w, h, R); x.fill(); x.shadowColor = "transparent"; x.shadowBlur = 0; x.shadowOffsetY = 0;
  x.save(); x.beginPath(); x.roundRect(X, Y, w, h, R); x.clip(); x.imageSmoothingQuality = "high"; x.filter = "blur(34px)"; x.drawImage(soft, X - 70, Y - 30, w + 140, h + 110); x.filter = "none";
  x.fillStyle = "#1f1c1a"; x.fillRect(X, Y, w, bar); x.restore();
  x.fillStyle = "#f2efe9"; x.save(); x.translate(X + 22, Y + 16); x.scale(.92, .92); x.fill(XMARK); x.restore();
  x.font = `23px ${UI}`; x.textBaseline = "middle"; x.textAlign = "left"; x.fillStyle = "#cfc8be"; x.fillText("x.com", X + 58, Y + bar / 2 + 1);
  x.strokeStyle = "#cfc8be"; x.lineWidth = 1.6; const cxr = X + w - 32, cyr = Y + bar / 2; x.beginPath(); x.moveTo(cxr - 7, cyr - 7); x.lineTo(cxr + 7, cyr + 7); x.moveTo(cxr + 7, cyr - 7); x.lineTo(cxr - 7, cyr + 7); x.stroke(); x.strokeRect(cxr - 62, cyr - 7, 14, 14); x.beginPath(); x.moveTo(cxr - 115, cyr); x.lineTo(cxr - 100, cyr); x.stroke();
  // the composer
  const a = X + 70, b = Y + bar + 66, cw = w - 140, ch = h - bar - 132; x.fillStyle = "#000"; x.beginPath(); x.roundRect(a, b, cw, ch, 26); x.fill();
  x.strokeStyle = "#eff3f4"; x.lineWidth = 2.6; x.beginPath(); x.moveTo(a + 34, b + 34); x.lineTo(a + 52, b + 52); x.moveTo(a + 52, b + 34); x.lineTo(a + 34, b + 52); x.stroke();
  x.textAlign = "right"; x.font = `600 24px ${UI}`; x.fillStyle = "#1d9bf0"; x.fillText("Drafts", a + cw - 34, b + 43);
  x.fillStyle = "#cfd9de"; x.beginPath(); x.arc(a + 66, b + 122, 34, 0, 7); x.fill(); x.save(); x.beginPath(); x.arc(a + 66, b + 122, 34, 0, 7); x.clip(); x.fillStyle = "#829aab"; x.beginPath(); x.arc(a + 66, b + 112, 13, 0, 7); x.fill(); x.beginPath(); x.ellipse(a + 66, b + 152, 25, 22, 0, 0, 7); x.fill(); x.restore();
  x.textAlign = "left"; x.textBaseline = "alphabetic"; x.fillStyle = "#e7e9ea"; x.font = `42px ${UI}`; LINES.forEach((l, i) => x.fillText(l, a + 124, b + 134 + i * 56));
  x.font = `600 24px ${UI}`; x.fillStyle = "#1d9bf0"; x.fillText("Everyone can reply", a + 36, b + ch - 122); x.strokeStyle = "#2f3336"; x.lineWidth = 1.5; x.beginPath(); x.moveTo(a + 34, b + ch - 96); x.lineTo(a + cw - 34, b + ch - 96); x.stroke();
  x.strokeStyle = "#1d9bf0"; x.lineWidth = 2.6; x.lineJoin = "round"; const iy = b + ch - 48; let ix = a + 36;       // picture, poll, face, date
  x.beginPath(); x.roundRect(ix, iy - 13, 27, 26, 5); x.moveTo(ix + 1, iy + 8); x.lineTo(ix + 9, iy); x.lineTo(ix + 16, iy + 7); x.lineTo(ix + 20, iy + 3); x.lineTo(ix + 26, iy + 9); x.stroke(); ix += 56;
  x.beginPath(); for (const [d, l] of [[-9, 12], [0, 25], [9, 18]]) { x.moveTo(ix, iy + d); x.lineTo(ix + l, iy + d); } x.stroke(); ix += 54;
  x.beginPath(); x.arc(ix + 13, iy, 13, 0, 7); x.moveTo(ix + 19, iy + 3); x.arc(ix + 13, iy + 2, 6, .2, Math.PI - .2); x.stroke(); x.fillStyle = "#1d9bf0"; x.fillRect(ix + 7, iy - 6, 3, 4); x.fillRect(ix + 16, iy - 6, 3, 4); ix += 56;
  x.beginPath(); x.roundRect(ix, iy - 12, 25, 25, 5); x.moveTo(ix, iy - 4); x.lineTo(ix + 25, iy - 4); x.stroke();
  const press = ss(T.click - .04, T.click, t), pw = 132, ph = 60, px = a + cw - 34 - pw, py = b + ch - 48 - ph / 2;
  x.fillStyle = press > .5 ? "#c9cdcf" : "#eff3f4"; x.beginPath(); x.roundRect(px, py, pw, ph, 30); x.fill(); x.fillStyle = "#0f1419"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = `700 27px ${UI}`; x.fillText("Post", px + pw / 2, py + ph / 2);
  // your hand
  const m = s5(T.open + .42, T.click - .16, t), hx = mix(X + w * .60, px + pw * .56, m), hy = mix(Y + h * .52, py + ph * .52, m) - 46 * Math.sin(m * Math.PI) * .5, hk = ss(T.open + .2, T.open + .4, t);
  x.globalAlpha = k * hk; x.save(); x.translate(hx, hy); x.scale(2.15 - .16 * press, 2.15 - .16 * press); x.shadowColor = "#0009"; x.shadowBlur = 8; x.shadowOffsetY = 3; x.fillStyle = "#fff"; x.fill(ARROW); x.shadowColor = "transparent"; x.strokeStyle = "#111"; x.lineWidth = 1.1; x.stroke(ARROW); x.restore(); x.restore();
}

// ---- the few words
function line(text, X, Y, size, a, align = "center", rise = 0) {
  if (a <= .003) return; x.save(); x.globalAlpha = a; x.font = `${size}px "Averia"`; x.textAlign = align; x.textBaseline = "alphabetic"; x.letterSpacing = `${-size * .012}px`;
  x.shadowColor = "#05070c"; x.fillStyle = "#f3e1bd"; x.shadowBlur = size * .55; x.fillText(text, X, Y + rise); x.shadowBlur = size * .12; x.fillText(text, X, Y + rise); x.restore();
}
const shown = (a, b, t, i = .45, o = .3) => ss(a, a + i, t) * (1 - ss(b - o, b, t));

// ---- the light in the room at t
function set(t) {
  const s = room.s, tau = t > TURN ? t - LONG : t;
  s.out = t > T.open && t < T.shut ? 0 : 1e-6; s.eyes = 1; s.look = [0, 0]; s.lift = 0; room.clock = 61.3 + tau;
  const off = t - T.off, on = t - T.on;
  s.lamp = off < 0 ? 1 : on < 0 ? Math.exp(-off * 21) : clamp(1 - Math.exp(-on * 34) * 1.0, 0, 1);
  s.expo = off < 0 ? 1 : on < 0 ? mix(1, 3.1, 1 - Math.exp(-off * 1.7)) : mix(3.1, 1, clamp(on / .10));
  s.blur = .16 * ss(T.open - .05, T.open + .2, t) * (1 - ss(T.shut, T.shut + .2, t));
  for (let i = 0; i < 30; i++) s.lit[i] = 0;
  const l = t - T.light; if (l > 0 && on < .0) s.lit[0] = (l < .05 ? .55 : l < .10 ? .25 : 1 - .75 * Math.exp(-(l - .10) * 9)) * (1 + .55 * Math.exp(-Math.max(0, l - .3) * 2.2) * ss(.1, .3, l));
  const twitch = (at) => { const d = t - at; return d > 0 && d < 1.2 ? Math.exp(-d * 6) : 0; };
  s.twitch = twitch(1.35) * .7 + twitch(4.02) * 1.15 + twitch(17.1) + twitch(20.2) * .9; s.wag = (t > T.post ? Math.exp(-(t - T.post) * 1.1) : 0) + (t > T.off + .5 ? Math.exp(-(t - T.off - .5) * .9) : 0);
  s.top = t < T.pull ? topOf(rolled(t)) : t < T.home - .35 ? g.paper.base + .035 : mix(g.paper.base + .035, topOf(1), 1 - Math.exp(-Math.max(0, t - T.home + .35) * 9));
}

let shake = [0, 0];
function paintAt(t) {
  trip = camera(t); set(t); if (t < T.pull) trip.low = 0; else if (t < T.home) trip.low = Math.max(trip.low, 0);
  // each key shakes the machine a little
  let kick = 0; for (const k of KEYS) { const d = t - k.t; if (d >= 0 && d < .2) kick += (k.ch === "\n" ? 2.6 : 1.1) * Math.exp(-d * 34) * Math.cos(d * 95); }
  { const d = t - T.post; if (d >= 0 && d < .4) kick += 7 * Math.exp(-d * 17) * Math.cos(d * 62); }
  trip.lens = { ...trip.lens, x: trip.lens.x + shake[0], y: trip.lens.y + shake[1] + kick * trip.lens.w / 3000 };
  room.map = trip.lens; room.presses = keysAt(t); room.draw();
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = "source-over"; x.filter = "none"; x.drawImage(stage, 0, 0);
  const inside = trip.eye[1] < .35;
  if (inside) { x.save(); x.globalAlpha = 1 - ss(.10, .35, trip.eye[1]); if (room.s.blur > .02) x.filter = `blur(${(room.s.blur * 9).toFixed(2)}px)`; if (t < T.pull || t > T.home) words(t); x.restore(); if (trip.eye[1] < .30) { x.save(); slabs(t, room.s.lamp, room.s.blur); x.restore(); } }
  if (flight(t)) x.drawImage(sky, 0, 0);
  composer(t);
  const u = (a) => 14 * (1 - outq(a, a + .6, t)), gone = T.back + .10;
  line("Day 1 of 30.", 130, 330, 140, shown(T.told, gone, t), "left", u(T.told));
  line("One light on.", 136, 436, 76, shown(T.told + .28, gone, t), "left", u(T.told + .28)); line("You\u2019re done for today.", 136, 534, 76, shown(T.told + .95, gone, t), "left", u(T.told + .95));
  line("You can close this tab now.", W / 2, 138, 104, shown(T.say, T.hush + .2, t, .4, .25), "center", u(T.say));
  line("Write-Only", 306, 192, 130, shown(T.name, T.on - .12, t, .7, .35), "left", 0); line("Write to X without", 312, 290, 62, shown(T.name + .55, T.on - .12, t, .7, .35), "left", 0); line("ever seeing the feed.", 312, 364, 62, shown(T.name + .55, T.on - .12, t, .7, .35), "left", 0);
}

// ---- the shutter
const subs = (t) => (t > T.pull - .05 && t < T.pull + .6 ? 14 : t > T.pull && t < T.there + .1 ? 9 : t > T.back - .05 && t < T.home + .1 ? 9 : t > 4.4 && t < 5.7 ? 6 : 4);
window.still = async (t, n = 4) => { exposed(t, n); return out.toDataURL("image/jpeg", .93); };
/** The picture that stands for it: the same moment, the camera at rest. */
window.poster = async (t) => { posing = true; exposed(t, 24); posing = false; return out.toDataURL("image/png"); };
window.shot = async (t, n) => { exposed(t, n); return out.toDataURL("image/png"); };
const sum = new Float32Array(W * H * 3);
const lin = new Float32Array(256).map((_, i) => (i / 255) ** 2.2), back = new Uint8Array(4097).map((_, i) => 0); for (let i = 0; i < 4097; i++) back[i] = 0;
function exposed(t, n = subs(t)) {
  sum.fill(0); let im;
  for (let k = 0; k < n; k++) { shake = n > 1 ? [((k * .7549 + .25) % 1) - .5, ((k * .5698 + .4) % 1) - .5] : [0, 0]; paintAt((((t + (posing ? 0 : (k / n) * .55 / FPS)) % LONG) + LONG) % LONG); im = x.getImageData(0, 0, W, H); const d = im.data; for (let i = 0, j = 0; i < d.length; i += 4, j += 3) { sum[j] += lin[d[i]]; sum[j + 1] += lin[d[i + 1]]; sum[j + 2] += lin[d[i + 2]]; } }
  const d = im.data; for (let i = 0, j = 0; i < d.length; i += 4, j += 3) for (let c = 0; c < 3; c++) d[i + c] = Math.min(255, 255 * Math.pow(sum[j + c] / n, 1 / 2.2) + (Math.random() + Math.random() - 1) * 1.6 + .5);
  x.setTransform(1, 0, 0, 1, 0, 0); x.putImageData(im, 0, 0); return im;
}
window.film = async (from, to, url, step = 1) => { for (let f = from; f < to; f += step) await fetch(`${url}/${f}`, { method: "POST", body: exposed(f / FPS).data }); };
window.cues = () => ({ LONG, KEYS, T });
window.ready = true;
