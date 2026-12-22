import { Room } from "./room.js";
import { Store, dayKey, daysBetween, dayAt } from "./store.js";
import { measure, LIMIT } from "./count.js";
import { sound } from "./sound.js";
import { GEO } from "./geometry.js";

const $ = (q, el = document) => el.querySelector(q);
const store = new Store(), body = document.body, text = $("#text"), ink = $("#ink"), slot = $("#slot"), sheet = $("#sheet"), note = $("#note");
const touch = matchMedia("(pointer: coarse)"), calm = matchMedia("(prefers-reduced-motion: reduce)");
const wait = (ms) => new Promise((r) => setTimeout(r, calm.matches ? Math.min(ms, 20) : ms));
const room = new Room($("#room"));
const prompts = ["What did you notice today?", "Say it plainly.", "One thing, then goodnight.", "Start in the middle.", "What changed your mind?", "Something small and true.", "Who needs to hear this?"];
const desk = globalThis.chrome?.runtime?.id ? import("../extension/room.js") : null;   // only as the extension
let abroad = null, busy = false, over = false, rang = false, page = {};

// ------------------------------------------------------------------ paper

function layout() {
  const g = room.geo, m = room.map, tall = g.size[1] > g.size[0];
  const left = room.x(g.paper.left), width = room.x(g.paper.right) - left, base = room.y(g.paper.base);
  const size = Math.min(30, Math.max(16, (width * .885) / ((tall ? 28 : 33) * .6)));
  const cols = Math.floor((width * .9) / (size * .6)), w = Math.ceil(cols * size * .6) + 2, line = Math.round(size * 1.5);
  const roof = room.view.raise ? (room.view.h > 420 ? 50 : 12) : room.view.h < 520 ? 10 : 62;
  page = { base, line, size, head: line * 1.25, tail: line * .3, most: Math.max(line * 2, base - roof - line * 1.55) };
  Object.assign(slot.style, { left: left + "px", width: width + "px", top: "0px", height: base + "px" });
  for (const el of [text, ink]) Object.assign(el.style, { left: (width - w) / 2 + "px", width: w + "px", fontSize: size + "px", lineHeight: line + "px", bottom: page.tail + "px" });
  const put = (el, b, grow = 0) => Object.assign(el.style, { left: b.left - grow + "px", top: b.top - grow + "px", width: b.width + 2 * grow + "px", height: b.height + 2 * grow + "px" });
  for (const id of ["keep", "post", "count"]) put($("#" + id), room.box(g[id]));
  const cap = room.box(g.post).height;
  for (const id of ["keep", "post"]) $("#" + id).style.fontSize = Math.max(15, cap * .5) + "px";
  $("#count").style.fontSize = Math.max(14, room.box(g.count).height * .62) + "px";
  Object.assign($("#still img").style, { left: m.x + "px", top: m.y + "px", width: m.w + "px", height: m.h + "px" });
  const cells = g.thirty.cells, h = g.thirty.half;
  put($("#t-window"), room.box([[cells[25][0] - h[0], cells[25][1] - h[1]], [cells[4][0] + h[0], cells[4][1] + h[1]]]));
  put($("#t-lamp"), room.box(g.lamp)); put($("#t-cat"), room.box(g.cat)); $("#t-lamp").style.setProperty("--at", "26%");
  $("#t-radio").hidden = !g.radio; if (g.radio) put($("#t-radio"), room.box(g.radio));
  $("#t-drafts").hidden = $("#t-posts").hidden = tall;
  if (!tall) { put($("#t-drafts"), room.box([[0, .85], [.185, 1]])); put($("#t-posts"), room.box([[.825, .885], [1, 1]])); }
  const strip = room.box(g.post).top - base;                                 // the bare paper between the roller and the machine
  Object.assign($("#as-picture").style, { left: left + "px", width: width + "px", top: base + strip * .18 + "px", height: strip * .7 + "px", fontSize: Math.min(20, Math.max(15, size * .82)) + "px" });
  body.classList.toggle("raised", !!room.view.raise);
  roll();
}

/** Feed the paper so the last line always sits just above the platen. */
function roll() {
  const m = room.map; if (!m) return;
  const value = text.value;
  let h = Math.max(page.line, ink.offsetHeight);
  text.style.height = Math.min(h, page.most) + "px";
  if (h <= page.most && text.scrollHeight > text.clientHeight + 4) { h = text.scrollHeight; text.style.height = Math.min(h, page.most) + "px"; }
  ink.style.maxHeight = page.most + "px"; ink.scrollTop = text.scrollTop;
  const seen = Math.max(page.line * (value ? 2 : 1.6), Math.min(h, page.most));
  sheet.style.height = seen + page.head + page.tail + "px";
  const top = room.v(page.base - seen - page.head - page.tail);
  if (top !== room.sheet.top) { room.sheet.top = top; room.wake(500); }
}

room.onframe = (s) => {
  const dy = (s.top - room.sheet.top - s.lift) * room.map.h;
  sheet.style.transform = Math.abs(dy) > .3 ? `translateY(${dy.toFixed(1)}px)` : "";
};
room.onmeasure = layout;
room.onshow = () => body.classList.add("awake", "set");

function show() {
  const value = text.value, { length, cut } = measure(value), left = LIMIT - length;
  const now = cut >= 0; over = now;
  ink.textContent = now ? value.slice(0, cut) : value;
  if (now) { const red = document.createElement("b"); red.textContent = value.slice(cut); ink.append(red); }
  ink.append("\u200b");
  body.classList.toggle("over", now); body.classList.toggle("empty", !value.trim());
  const c = $("#count"); c.textContent = String(left).replace("-", "\u2212"); c.classList.toggle("near", left <= 20 && left >= 0); c.classList.toggle("past", left < 0);
  c.setAttribute("aria-label", left >= 0 ? `${left} characters left` : `${-left} characters too many`);
  c.setAttribute("aria-live", left <= 20 ? "polite" : "off");
  if (left <= 20 && !rang && value) { rang = true; sound.bell(); }     // the margin bell
  if (left > 30) rang = false;
  roll();
}

const lift = (ms) => new Promise((done) => {
  if (calm.matches || !room.ready) return done();
  const from = performance.now(), end = room.sheet.top + (page.base ? .9 : 1);
  room.wake(ms + 400);
  (function up() { const k = Math.min(1, (performance.now() - from) / ms); room.sheet.lift = end * k * k * (1.6 - .6 * k); k < 1 ? requestAnimationFrame(up) : done(); })();
});

/** Out with this page, in with another. */
async function turn(next, ms = 520) {
  busy = true; body.classList.add("busy"); text.readOnly = true;
  if (ms) { sound.zip(); await lift(ms); }
  next(); text.value = store.sheet.text; rang = measure(text.value).length >= LIMIT - 20;
  room.s.top = room.geo.paper.base + .035; room.sheet.lift = room.s.lift = 0;
  text.placeholder = prompts[Math.floor(Math.random() * prompts.length)];
  show(); sound.feed(); room.wake(900);
  busy = false; body.classList.remove("busy"); text.readOnly = store.sheet.away;
}

// ------------------------------------------------------------------- words

let hush;
function say(words, { stay = false, act, link } = {}) {
  clearTimeout(hush); note.textContent = words;
  if (act) { const b = document.createElement("button"); b.textContent = act[0]; b.onclick = () => { act[1](); }; note.append(" ", b); }
  if (link) { const a = document.createElement("a"); a.textContent = link[0]; a.href = link[1]; a.target = "_blank"; a.rel = "noopener noreferrer"; note.append(" ", a); }
  // a modal drawer hides everything behind it, so the words move inside
  const open = $("dialog[open]"); (open || body).append(note); note.classList.toggle("over-all", !!open);
  note.classList.add("said");
  if (!stay) hush = setTimeout(quiet, act || link ? 9000 : 3600);
}
function quiet() { clearTimeout(hush); note.classList.remove("said"); }

// ------------------------------------------------------------------- post

const intent = (t) => "https://x.com/intent/tweet?text=" + encodeURIComponent(t);

/** X's composer: with your words in it, or empty when they travel as a picture. */
const where = () => (store.sheet.as ? "https://x.com/intent/tweet" : intent(store.sheet.text.trim()));

function openX() {
  const url = where();
  let w;
  if (touch.matches) w = open(url, "_blank");
  else {
    const W = 640, H = 640, x = Math.round(screenX + (outerWidth - W) / 2), y = Math.round(screenY + (outerHeight - H) / 2.4);
    w = open(url, "write-only-x", `popup,width=${W},height=${H},left=${x},top=${y}`);
  }
  if (w) { try { w.opener = null; } catch {} }
  return w ? null : url;
}

function slabs() {
  const away = store.sheet.away;
  $("#keep span").textContent = away ? "Not yet" : "Keep"; $("#post span").textContent = away ? "It\u2019s out" : "Post";
  body.classList.toggle("away", away); text.readOnly = away || busy;
  if (abroad && !away) { abroad = null; desk.then((d) => d.drop()); }               // answered here: that window has no more to say
}

function next(blocked) {
  const { as } = store.sheet;
  if (as === "shared") return say(WAYS.shared, { stay: true, act: ["Share it again", asPicture] });
  if (desk) return say(as && abroad === "open" ? WAYS[as] : SAYS[abroad || "unsure"], { stay: true, act: abroad ? ["Show it", () => desk.then((d) => d.show())] : ["Open it again", as ? asPicture : direct] });
  if (as) return blocked ? say(`Your browser kept X closed. ${WAYS[as]}`, { stay: true, link: ["Open X", where()] }) : say(WAYS[as], { stay: true, act: ["Open it again", asPicture] });
  say(blocked ? "Your browser kept X closed." : "X is open next door. Press Post there, then tell me.", { stay: true, link: [blocked ? "Open X" : "Open it again", where()] });
}

function post() {
  if (busy) return;
  room.press("post", 130); sound.key(true); room.dim = 1;
  if (store.sheet.away) return out();
  if (!text.value.trim()) { say("The page is still blank."); return text.focus(); }
  if (over) { const n = measure(text.value).length - LIMIT; say(n === 1 ? "One character too many." : `${n} characters too many.`); return text.focus(); }
  store.type(text.value);
  if (desk) return direct();
  const blocked = openX();
  store.away(true); slabs(); text.blur(); next(blocked);
}

// How a page leaves as a picture. Pasting it, and pressing Post, are yours to do.
const WAYS = {
  copied: `The picture is copied. Paste it in X with ${/Mac|iPhone|iPad/.test(navigator.platform) ? "\u2318" : "Ctrl"}+V, then press Post there.`,
  saved: "The picture is in your downloads. Add it in X, then press Post there.",
  shared: "Once it\u2019s posted, tell me.",
};

/** The same page, as a postcard. Also how it goes again, once it has left. */
async function asPicture() {
  if (busy) return;
  const again = store.sheet.away;
  if (!again) {
    if (!text.value.trim()) { say("The page is still blank."); return text.focus(); }
    store.type(text.value);
  }
  room.dim = 1; sound.key(true); busy = true; body.classList.add("busy"); text.readOnly = true;
  const as = await pass(postcard(store.sheet.text), "write-only").catch(() => { say("The picture didn\u2019t come out."); return null; });
  busy = false; body.classList.remove("busy"); slabs();
  if (!as) return;
  text.blur();
  if (as === "shared") { store.away(true, as); slabs(); return next(); }
  store.away(true, as);
  if (desk) return direct();
  const blocked = openX();
  slabs(); next(blocked);
}

// As the extension, X opens in a window dressed like the room, and that window says how it went.
// `abroad` is what it is up to: a key of SAYS, or null when there is none.
const SAYS = { open: "X is open. Press Post there.", login: "X wants you to sign in first. Then press Post there.", look: "X wants you for this one. Press Post there.", unsure: "Did it go out?" };
const onstate = (s) => { abroad = s; if (store.sheet.away) next(); };

function direct() {
  const url = where(), look = !room.night ? "morning" : room.lampOn ? "lamp" : "dark";
  abroad = "open"; store.away(true, store.sheet.as); slabs(); text.blur(); next();
  return follow(desk.then((d) => d.deliver({ url, look, onstate })));
}

async function follow(ending) {
  const how = await ending.catch(() => "closed");
  if (how === "dropped" || !store.sheet.away) return;
  abroad = null;
  if (how === "sent") return out();
  if (how === "unsure") return next();
  store.away(false); slabs(); say("It didn\u2019t go. Your words are still here."); text.focus();
}

async function out() {
  const before = store.lights(), had = store.today(); let sent;
  quiet(); await turn(() => { sent = store.sent(); }, 640);
  slabs(); if (!sent) return;
  room.lit = store.lights(); room.wake(3000);
  const n = room.lit.findIndex((on, i) => on && !before[i]), t = store.today(), save = t !== null && t < 30 ? [`Save Day ${t + 1} of 30`, building] : ["Save a picture", () => picture(sent.text)];
  say(n >= 0 && had !== null ? (n === 29 ? "It\u2019s out, and the last window is lit." : "It\u2019s out. A light came on across the street.") : "It\u2019s out. You can close this tab.", { stay: true, act: save });
  if (n >= 0 && had !== null) setTimeout(() => { if (!text.value && note.classList.contains("said") && !store.sheet.away) say("You can close this tab now.", { stay: true, act: save }); }, 5200);
  if (room.night) setTimeout(() => { if (!text.value) { room.dim = .5; room.wake(1500); } }, 2600);
}

async function keep() {
  if (busy) return;
  room.press("keep", 130); sound.key(true);
  if (store.sheet.away) { store.away(false); slabs(); quiet(); say("No hurry."); return text.focus(); }
  if (!text.value.trim()) { say("Nothing to keep yet."); return text.focus(); }
  store.type(text.value);
  await turn(() => store.keep(), 460); say("Kept with your drafts."); if (!touch.matches) text.focus();
}

// ----------------------------------------------------------------- typing

const UNSHIFT = { "!": "1", "/": "?", ":": ";", "'": ";", '"': ";", "<": ",", ">": ".", "@": "2", "#": "3", "$": "4", "%": "5", "&": "7", "*": "8", "(": "9", ")": "0", "-": "0", "\u2019": ";" };
text.addEventListener("keydown", (e) => {
  if (e.isComposing || e.metaKey || e.ctrlKey) return;
  const k = e.key === "Shift" && e.code === "ShiftRight" ? "ShiftR" : e.key.length === 1 ? (UNSHIFT[e.key] || e.key.normalize("NFD")[0].toUpperCase()) : e.key;
  if (store.sheet.away) return;
  if (room.geo.keys[k]) { room.press(k, e.repeat ? 60 : 1200); if (!e.repeat && !/^(Shift|Caps)/.test(k)) sound.key(k === " " || k === "Enter"); }
});
addEventListener("keyup", () => room.presses.forEach((p) => { if (p.name.length < 10 && p.name !== "post" && p.name !== "keep") p.until = 0; }));
addEventListener("blur", () => room.presses.forEach((p) => (p.until = 0)));
text.addEventListener("input", () => {
  if (touch.matches) sound.key();
  if (room.dim !== 1) room.dim = 1;
  if (!store.sheet.away && note.classList.contains("said")) quiet();
  store.type(text.value); show();
});
text.addEventListener("scroll", () => (ink.scrollTop = text.scrollTop));
sheet.addEventListener("pointerdown", (e) => { if (e.target !== text && !text.readOnly) { e.preventDefault(); text.focus(); text.setSelectionRange(text.value.length, text.value.length); } });
addEventListener("keydown", (e) => {
  if ($("dialog[open]")) return;
  const cmd = e.metaKey || e.ctrlKey;
  if (cmd && e.key === "Enter") { e.preventDefault(); if (!e.repeat) post(); }
  else if (cmd && e.key.toLowerCase() === "s") { e.preventDefault(); if (!e.repeat) keep(); }
  else if (!cmd && !e.altKey && e.key.length === 1 && e.key !== " " && (document.activeElement === body) && !text.readOnly) text.focus();
});
// The keys on the machine work too.
$("#room").addEventListener("pointerdown", (e) => {
  if (text.readOnly || busy) return;
  const g = room.geo, near = Object.entries(g.keys).map(([k, p]) => [k, Math.hypot(room.x(p[0]) - e.clientX, (room.y(p[1]) - e.clientY) * 1.2)]).sort((a, b) => a[1] - b[1])[0];
  const bar = room.box([[g.keys[" "][0] - g.keyR * 6.5, g.keys[" "][1] - .012], [g.keys[" "][0] + g.keyR * 6.5, g.keys[" "][1] + .014]]);
  const onBar = e.clientX > bar.left && e.clientX < bar.left + bar.width && e.clientY > bar.top && e.clientY < bar.top + bar.height;
  const k = onBar ? " " : near[1] < g.keyR * room.map.w * 1.15 ? near[0] : null;
  if (!k) return;
  e.preventDefault(); text.focus();
  if (e.pointerType !== "mouse") return;
  room.press(k, 110); sound.key(k === " " || k === "Enter");
  if (k === "Backspace") document.execCommand("delete");
  else if (k === "Enter") document.execCommand("insertText", false, "\n");
  else if (k.length === 1) { const at = text.selectionStart, prev = text.value.slice(0, at); document.execCommand("insertText", false, /(^|[.?!\n]\s*)$/.test(prev) ? k : k.toLowerCase()); }
});
for (const [id, fn] of [["keep", keep], ["post", post]]) {
  const b = $("#" + id), up = () => { b.classList.remove("down"); room.release(id); };
  b.addEventListener("pointerdown", () => { b.classList.add("down"); room.press(id, 4000); });
  for (const ev of ["pointerup", "pointerleave", "pointercancel"]) b.addEventListener(ev, up);
  b.addEventListener("click", fn);
}

$("#as-picture").onclick = asPicture;

// ----------------------------------------------------------------- things

function lamp(on) { room.lampOn = on; room.dim = 1; store.pref("lamp", on); sound.switch(); light(); room.wake(1800); }
function radio(on) { sound.set(on, room.mood); store.pref("sound", on); light(); }
function light() {
  body.classList.toggle("unlit", !room.lampOn); body.classList.toggle("night", room.night); body.classList.toggle("morning", !room.night);
  $("#t-lamp").setAttribute("aria-pressed", room.lampOn); $("#t-radio").setAttribute("aria-pressed", sound.on);
  $("#s-lamp").checked = room.lampOn; $("#s-sound").checked = sound.on;
}
$("#t-lamp").onclick = () => lamp(!room.lampOn);
$("#t-radio").onclick = () => radio(!sound.on);
$("#t-cat").onclick = () => { room.pet(); sound.purr(); };
$("#t-window").onclick = () => reveal("thirty");
$("#t-drafts").onclick = () => reveal("drafts");
$("#t-posts").onclick = () => reveal("posts");

// ---------------------------------------------------------------- drawers

const when = (t) => {
  const n = daysBetween(dayKey(t), dayKey()), d = new Date(t), hour = d.toLocaleTimeString("en", { hour: "numeric", minute: "2-digit" });
  if (n <= 0) return d.getHours() >= 18 && n === 0 ? `Tonight, ${hour}` : `Today, ${hour}`;
  if (n === 1) return `Yesterday, ${hour}`;
  return n < 7 ? d.toLocaleDateString("en", { weekday: "long" }) + `, ${hour}` : d.toLocaleDateString("en", { day: "numeric", month: "long", ...(d.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) });
};
const button = (label, fn) => { const b = document.createElement("button"); b.textContent = label; b.onclick = fn; return b; };
const close = () => $("dialog[open]")?.close();

function slip(item, acts) {
  const li = document.createElement("li"), p = document.createElement("p"), f = document.createElement("footer"), t = document.createElement("time");
  li.className = "slip"; p.textContent = item.text; t.dateTime = new Date(item.at).toISOString(); t.textContent = when(item.at);
  f.append(t, ...acts); li.append(p, f); return li;
}
function list(which) {
  const ul = $("ul", $("#" + which)), items = store.data[which];
  const drop = (d) => () => { const undo = store.drop(which, d.id); sync(); list(which); say(which === "drafts" ? "Thrown away." : "Removed from this list. It is still on X.", { act: ["Undo", () => { undo(); sync(); list(which); quiet(); }] }); };
  ul.replaceChildren(...items.map((d) => slip(d, which === "drafts"
    ? [button("Throw away", drop(d)), button("Keep writing", () => { close(); turn(() => store.take(d.id), text.value.trim() ? 420 : 0).then(() => { slabs(); quiet(); text.focus(); }); })]
    : [button("Copy", async (e) => { try { await navigator.clipboard.writeText(d.text); e.target.textContent = "Copied"; setTimeout(() => (e.target.textContent = "Copy"), 1600); } catch { say("Your browser wouldn\u2019t copy that."); } }), button("Picture", () => picture(d.text)), button("Use again", () => { close(); turn(() => store.fresh(d.text), text.value.trim() ? 420 : 0).then(() => { slabs(); quiet(); text.focus(); }); }), button("Remove", drop(d))])));
  if (!items.length) { const p = document.createElement("li"); p.className = "none"; p.textContent = which === "drafts" ? "Nothing waiting. Press Keep and a page will stay here until you want it." : "Nothing sent from here yet."; ul.append(p); }
}

function across() {
  const on = store.lights(), today = store.today(), n = on.filter(Boolean).length, c = store.data.challenge, box = $("#cells"), F = GEO.front;
  const lights = n === 0 ? "No lights yet" : n === 1 ? "One light on" : `${n} lights on`;
  if (!box.children.length) for (let i = 0; i < 30; i++) {
    const li = document.createElement("li"), b = document.createElement("button"), l = document.createElement("i"), [x, y] = F.cells[i], [hx, hy] = F.half;
    Object.assign(li.style, { left: (x - hx) * 100 + "%", top: (y - hy) * 100 + "%", width: hx * 200 + "%", height: hy * 200 + "%" });
    // the lit photograph, seen only through this window
    const gw = 1 + .68, gh = 1 + .56, W = 1 / (hx * 2) / gw, H = 1 / (hy * 2) / gh, ox = x - hx * gw, oy = y - hy * gh;
    l.style.backgroundSize = `${W * 100}% ${H * 100}%`; l.style.backgroundPosition = `${(ox / (1 - 1 / W)) * 100}% ${(oy / (1 - 1 / H)) * 100}%`;
    li.append(l, b); box.append(li);
  }
  [...box.children].forEach((li, i) => {
    const b = $("button", li), p = c && store.data.posts.find((q) => daysBetween(c.start, dayKey(q.at)) === i);
    li.classList.toggle("on", on[i]); li.classList.toggle("today", i === today);
    b.setAttribute("aria-label", c ? `Day ${i + 1}, ${dayAt(c.start, i).toLocaleDateString("en", { day: "numeric", month: "long" })}: ${on[i] ? "lit" : i > today ? "to come" : "dark"}` : `Day ${i + 1}`);
    b.tabIndex = on[i] ? 0 : -1;
    b.onclick = b.onpointerenter = b.onfocus = () => { if (p) $("#that-day").textContent = `${dayAt(c.start, i).toLocaleDateString("en", { day: "numeric", month: "long" })}\n${p.text.length > 150 ? p.text.slice(0, 148).trimEnd() + "\u2026" : p.text}`; };
  });
  $("#that-day").textContent = "";
  const done = c && today >= 30, last = store.data.past.at(-1);
  $("#told").textContent = !c ? "The building across the street has thirty windows. Write one post a day. Each time, a light comes on." + (last ? ` Last time you lit ${last.lights}.` : "")
    : done ? (n === 30 ? "Thirty days, and every window is lit." : `Thirty days have passed. ${lights}.`)
    : `Day ${today + 1} of 30. ${lights}.` + (on[today] ? " You\u2019re done for today." : " Today\u2019s window is still dark.");
  $("#begin").hidden = !!c && !done; $("#begin").textContent = done ? "Begin again" : room.night ? "Begin tonight" : "Begin today";
  $("#leave").hidden = !c || done; $("#save-building").hidden = !c || !n;
}
$("#begin").onclick = () => { store.begin(); sync(); across(); };
$("#leave").onclick = () => { const undo = store.leave(); sync(); across(); say("The lights are off.", { act: ["Undo", () => { undo(); sync(); across(); quiet(); }] }); };

function reveal(which) {
  if (busy || $("dialog[open]")) return;
  if (which === "thirty") across(); else if (which !== "settings") list(which);
  if (!store.sheet.away) quiet();
  text.blur(); room.blurTo = 1; room.wake(900); body.classList.add("reading"); $("#" + which).showModal(); $("#" + which).scrollTop = 0;
}
for (const b of document.querySelectorAll("[data-open]")) b.onclick = () => reveal(b.dataset.open);
for (const d of document.querySelectorAll("dialog")) {
  $(".back", d).onclick = () => d.close();
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  d.addEventListener("close", () => { body.append(note); if (note.classList.contains("over-all")) { note.classList.remove("over-all"); quiet(); } room.blurTo = 0; room.wake(900); body.classList.remove("reading"); if (store.sheet.away) next(); else if (!touch.matches) text.focus(); });
}

// ------------------------------------------------------------------- room

for (const r of document.querySelectorAll("[name=mood]")) r.onchange = () => {
  const set = () => { store.pref("mood", room.mood); sound.mood(room.mood); room.lampOn = room.night; store.pref("lamp", room.lampOn); light(); }, moved = room.change(r.value);
  set(); moved.catch(() => { set(); $(`[name=mood][value=${room.mood}]`).checked = true; say("That view needs a connection the first time."); });
};
$("#s-lamp").onchange = (e) => lamp(e.target.checked);
$("#s-sound").onchange = (e) => radio(e.target.checked);

function download(blob, name) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); }
$("#export").onclick = () => { if (!store.sheet.away) store.type(text.value); download(new Blob([store.export()], { type: "application/json" }), `write-only-${dayKey()}.json`); say("Saved to your downloads."); };
$("#import").onclick = () => $("#file").click();
$("#file").onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  const n = store.import(await f.text().catch(() => ""));
  if (n === null) return say("That file isn\u2019t one of ours.");
  text.value = store.sheet.text; show(); sync(); say(n === 0 ? "You already had everything in it." : n === 1 ? "One page is back." : `${n} pages are back.`);
};

async function picture(words) { const canvas = await postcard(words); if (canvas) hand(canvas, "write-only"); }

/** The words as rows, none wider than the paper. */
function typed(words, size, wide) {
  const c2 = document.createElement("canvas").getContext("2d"), lines = []; c2.font = `${size}px "Courier Prime"`;
  for (const para of words.split("\n")) {
    let row = "";
    for (const bit of para.match(/\s+|\S+/gu) || [""]) {
      if (c2.measureText((row + bit).trimEnd()).width <= wide) { row += bit; continue; }
      if (row.trim()) { lines.push(row.trimEnd()); row = ""; }
      for (const ch of bit.trimStart()) { if (c2.measureText(row + ch).width > wide) { lines.push(row); row = ""; } row += ch; }
    }
    lines.push(row.trimEnd());
  }
  return lines;
}

/** A postcard of the room with these words on the paper, or nothing, having said why. */
async function postcard(words) {
  if (!room.ready) return say("The room can\u2019t be drawn in this browser.");
  await document.fonts.ready;
  const tall = room.geo.size[1] > room.geo.size[0], [w, h] = tall ? [1080, 1350] : [1600, 900], g = room.geo, to = room.frame(w, h);
  const pw = (g.paper.right - g.paper.left) * to.w, full = pw * .885 / ((tall ? 28 : 33) * .6), wide = pw * .9, space = to.y + g.paper.base * to.h - 24;
  let size, line, lines;
  for (size = full; ; size *= .92) {                                         // a long page is typed smaller, so it stays on the sheet
    line = size * 1.5; lines = typed(words, size, wide);
    if (lines.length * line + line * 1.55 <= space) break;
    if (size < full * .5) return say("That\u2019s too long for one picture.");
  }
  const need = lines.length * line + line * 1.55, top = g.paper.base - Math.max(need, full * 6) / to.h;
  const { canvas, map } = room.picture(w, h, top), x = canvas.getContext("2d");
  x.font = `${size}px "Courier Prime"`; x.textBaseline = "alphabetic"; x.fillStyle = "#211812"; x.shadowColor = "#21181266"; x.shadowBlur = 1;
  const left = map.x + g.paper.left * map.w + (pw - Math.floor(wide / (size * .6)) * size * .6) / 2, foot = map.y + g.paper.base * map.h - line * .3;
  lines.forEach((l, i) => x.fillText(l, left, foot - (lines.length - 1 - i) * line - line * .34));
  const at = (q) => [map.x + (q[0][0] + q[2][0]) / 2 * map.w, map.y + (q[0][1] + q[2][1]) / 2 * map.h], cap = (g.post[2][1] - g.post[1][1]) * map.h;
  x.textAlign = "center"; x.textBaseline = "middle"; x.shadowBlur = 0;
  x.font = `${cap * .5}px "Averia"`; x.fillStyle = "#3a2a1c"; x.fillText("Keep", ...at(g.keep)); x.fillStyle = "#ffe3c4"; x.fillText("Post", ...at(g.post));
  x.font = `${cap * .30}px "Courier Prime"`; x.fillStyle = "#e9cf9f"; x.fillText("write-only", ...at(g.count));
  return canvas;
}
const blob = (canvas, type) => new Promise((yes, no) => canvas.toBlob((b) => (b ? yes(b) : no(new Error("no picture"))), type, .93));
const photo = async (canvas, name) => new File([await blob(canvas, "image/jpeg")], `${name}-${dayKey()}.jpg`, { type: "image/jpeg" });

/** Send a picture on its way to X: the share sheet on a phone, else the clipboard, else a download.
    Says which, or nothing when you changed your mind. `making` is a promise: Safari wants the clipboard asked at once. */
async function pass(making, name) {
  if (touch.matches && navigator.canShare) {
    const canvas = await making; if (!canvas) return null;
    const file = await photo(canvas, name);
    if (navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return "shared"; } catch (e) { if (e.name === "AbortError") return null; } }
  }
  const png = making.then((c) => blob(c, "image/png")); png.catch(() => {});
  try { await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]); return "copied"; } catch {}
  const canvas = await making; if (!canvas) return null;
  const file = await photo(canvas, name); download(file, file.name); return "saved";
}
async function hand(canvas, name) {
  const file = await photo(canvas, name);
  if (touch.matches && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; } }
  download(file, file.name); say("The picture is in your downloads.");
}
/** The building across the street, as it is today. */
const building = () => facade().then((c) => hand(c, "thirty-days")).catch(() => say("The building can\u2019t be drawn just now."));
$("#save-building").onclick = building;
async function facade() {
  const load = (n) => new Promise((yes, no) => { const i = new Image(); i.onload = () => yes(i); i.onerror = no; i.src = new URL(`../assets/room/${n}.webp`, import.meta.url).href; });
  const [dark, lit] = await Promise.all([load("front-dark"), load("front-lit")]), c = document.createElement("canvas"), x = c.getContext("2d"), on = store.lights(), F = GEO.front;
  const s = 1350 / dark.height, dw = dark.width * s; c.width = 1080; c.height = 1350; x.drawImage(dark, (1080 - dw) / 2, 0, dw, 1350);
  const one = document.createElement("canvas"), y = one.getContext("2d"), rw = F.half[0] * 2 * 1.68 * dw, rh = F.half[1] * 2 * 1.56 * 1350; one.width = Math.ceil(rw); one.height = Math.ceil(rh);
  on.forEach((l, i) => {
    if (!l) return; const ox = F.cells[i][0] * dw - rw / 2, oy = F.cells[i][1] * 1350 - rh / 2;
    y.globalCompositeOperation = "source-over"; y.clearRect(0, 0, rw, rh); y.drawImage(lit, -ox, -oy, dw, 1350);
    y.globalCompositeOperation = "destination-in"; y.save(); y.translate(rw / 2, rh / 2); y.scale(rw / 2, rh / 2); const r = y.createRadialGradient(0, 0, .52, 0, 0, 1); r.addColorStop(0, "#000"); r.addColorStop(1, "#0000"); y.fillStyle = r; y.fillRect(-1, -1, 2, 2); y.restore();
    x.drawImage(one, ox + (1080 - dw) / 2, oy);
  });
  const n = on.filter(Boolean).length, words = store.today() >= 30 ? `Thirty days. ${n} ${n === 1 ? "light" : "lights"}.` : `Day ${store.today() + 1} of 30.`;
  const fade = x.createLinearGradient(0, 1130, 0, 1350); fade.addColorStop(0, "#0a0908" + "00"); fade.addColorStop(1, "#0a0908" + "f0"); x.fillStyle = fade; x.fillRect(0, 1130, 1080, 220);
  x.font = '40px "Averia"'; x.fillStyle = "#f0dcb6"; x.textAlign = "center"; x.fillText(words, 540, 1296);
  return c;
}

// ------------------------------------------------------------------ keeping up

function sync() {
  const { drafts, posts } = store.data; $("#n-drafts").textContent = drafts.length || ""; $("#n-posts").textContent = posts.length || "";
  const t = store.today(); $("#day").hidden = t === null; if (t !== null) $("#day").textContent = t < 30 ? `Day ${t + 1} of 30` : "Thirty days";
  room.lit = store.lights(); room.wake(1500);
}
store.addEventListener("change", (e) => {
  if (e.detail === "sheet") return;
  if (e.detail === "elsewhere") { if (text.value !== store.sheet.text) { text.value = store.sheet.text; show(); } slabs(); }
  sync();
});
store.addEventListener("full", () => say("This browser has stopped saving. Save a copy from Room.", { stay: true }));

function fit() {
  const vv = visualViewport, full = innerHeight, open = vv && touch.matches && document.activeElement === text && full - vv.height > 140 && vv.scale < 1.05;
  const top = open ? Math.round(vv.offsetTop) : 0;
  document.documentElement.style.setProperty("--vt", top + "px");
  for (const id of ["#room", "#machine", "#nav", "#things"]) $(id).style.transform = top ? `translateY(${top}px)` : "";
  const h = open ? Math.round(vv.height) : full;
  $("#room").style.height = h + "px";
  if (!open) base = full;
  room.resize({ w: innerWidth, h, full: Math.max(base, h), raise: open });
}
let base = innerHeight;
addEventListener("resize", fit); visualViewport?.addEventListener("resize", fit); visualViewport?.addEventListener("scroll", fit);
text.addEventListener("focus", () => setTimeout(fit, 60)); text.addEventListener("blur", () => setTimeout(fit, 60));
document.addEventListener("visibilitychange", () => { if (!document.hidden) sync(); });

// ------------------------------------------------------------------- begin

const { prefs } = store.data;
room.mood = prefs.mood; room.lampOn = prefs.lamp; room.s.lamp = prefs.lamp ? 1 : 0; room.s.expo = prefs.lamp || !room.night ? 1 : 3.3;
$(`[name=mood][value=${prefs.mood}]`).checked = true;
text.value = store.sheet.text; text.placeholder = prompts[new Date().getDate() % prompts.length];
rang = measure(text.value).length >= LIMIT - 20;
room.lit = store.lights(); room.s.lit.set(room.lit.map(Number));
light(); fit(); show(); sync(); slabs();
$("#s-sound").checked = prefs.sound;
if (prefs.sound) addEventListener("pointerdown", (e) => { if (!sound.on && !e.target.closest("#t-radio, #settings")) radio(true); }, { once: true });   // browsers want a touch first
if (store.sheet.away) next();
if (!room.ok) body.classList.add("nogl", "set"); else room.load().catch(() => { body.classList.add("nogl", "set"); });
document.fonts.ready.then(() => { layout(); if (!touch.matches && !store.sheet.away && !$("dialog[open]")) { text.focus({ preventScroll: true }); text.setSelectionRange(text.value.length, text.value.length); } });
if (/Mac|iPhone|iPad/.test(navigator.platform)) for (const k of document.querySelectorAll("#mod, .mod")) k.textContent = "\u2318";
if (location.hostname.endsWith(".github.io")) { const s = $("#source"); $("a", s).href = `https://github.com/${location.hostname.split(".")[0]}/${location.pathname.split("/")[1] || location.hostname}`; s.hidden = false; }
if (desk) desk.then(async (d) => { await d.settle({ store, say, onback: next }); const still = store.sheet.away && store.sheet.as !== "shared" && await d.resume(onstate); if (still) follow(still.ending); });
else if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
