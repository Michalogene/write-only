// Everything lives in this browser, under one key. No server ever hears about it.
const KEY = "write-only";
const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const blank = () => ({ v: 1, sheet: { text: "", from: null, away: false }, drafts: [], posts: [], challenge: null, past: [], prefs: { mood: "rain", lamp: true, sound: false, premium: false } });

const str = (x) => typeof x === "string";
const photo = (x) => (str(x) && /^[a-z0-9]{6,20}$/.test(x) ? x : null);                 // the name of one in photos.js
/** Is there anything on this page? */
export const has = (e) => !!(e.text.trim() || e.photo);
const time = (x, or) => (Number.isFinite(x) && x > 0 ? x : or);

/** Accept only what we recognise, whatever the file claims to be. */
function tidy(raw) {
  const out = blank();
  if (!raw || typeof raw !== "object") return null;
  const list = (l, stamp) => (Array.isArray(l) ? l : []).filter((e) => e && str(e.text) && (e.text.trim() || photo(e.photo))).map((e) => ({ id: str(e.id) ? e.id : id(), text: e.text, ...(photo(e.photo) && { photo: e.photo }), [stamp]: time(e[stamp], Date.now()) }));
  out.drafts = list(raw.drafts, "at"); out.posts = list(raw.posts, "at");
  if (raw.sheet && str(raw.sheet.text)) out.sheet = { text: raw.sheet.text, photo: photo(raw.sheet.photo), from: str(raw.sheet.from) ? raw.sheet.from : null, away: raw.sheet.away === true, as: raw.sheet.away === true && ["copied", "saved", "shared", "words"].includes(raw.sheet.as) ? raw.sheet.as : null };
  const day = (d) => str(d) && /^\d{4}-\d\d-\d\d$/.test(d);
  if (raw.challenge && day(raw.challenge.start)) out.challenge = { start: raw.challenge.start };
  out.past = (Array.isArray(raw.past) ? raw.past : []).filter((c) => c && day(c.start)).map((c) => ({ start: c.start, lights: Math.max(0, Math.min(30, c.lights | 0)) }));
  const p = raw.prefs || {};
  out.prefs = { mood: ["rain", "snow", "morning"].includes(p.mood) ? p.mood : "rain", lamp: p.lamp !== false, sound: p.sound === true, premium: p.premium === true };
  return out;
}

export const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const noon = (key) => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d, 12); };
export const daysBetween = (a, b) => Math.round((noon(b) - noon(a)) / 864e5);
export const dayAt = (start, n) => { const d = noon(start); d.setDate(d.getDate() + n); return d; };

export class Store extends EventTarget {
  constructor() {
    super();
    this.saving = true;
    try { this.data = tidy(JSON.parse(localStorage.getItem(KEY))) || blank(); }
    catch { this.data = blank(); this.keepBroken(); }
    addEventListener("storage", (e) => {
      if (e.key !== KEY || !e.newValue) return;
      try { this.data = tidy(JSON.parse(e.newValue)) || this.data; this.dispatchEvent(new CustomEvent("change", { detail: "elsewhere" })); } catch {}
    });
  }
  // Never overwrite something we failed to read.
  keepBroken() { try { const raw = localStorage.getItem(KEY); if (raw) localStorage.setItem(KEY + "-unread-" + Date.now(), raw); } catch {} }

  save(what) {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); this.saving = true; }
    catch { if (this.saving) { this.saving = false; this.dispatchEvent(new Event("full")); } }
    this.dispatchEvent(new CustomEvent("change", { detail: what }));
  }
  /** Ask the browser not to tidy us away. Worth asking only once there is something to lose. */
  settle() { if (!this.asked && navigator.storage?.persist) { this.asked = true; navigator.storage.persist().catch(() => {}); } }

  get sheet() { return this.data.sheet; }
  type(text) { this.data.sheet.text = text; if (!text) this.data.sheet.from = null; this.save("sheet"); }
  photo(name) { this.data.sheet.photo = name; if (name) this.settle(); this.save("sheet"); }
  /** Waiting on X or not. `as` is how a page left when it was more than a link could carry: its picture "copied",
      "saved" or "shared", or its "words" copied. */
  away(on, as = null) { this.data.sheet.away = on; this.data.sheet.as = on ? as : null; this.save("sheet"); }

  keep() {
    const { text, from, photo } = this.data.sheet; if (!has(this.data.sheet)) return null;
    const old = from && this.data.drafts.find((d) => d.id === from), d = { id: old ? from : id(), text, ...(photo && { photo }), at: Date.now() };
    this.data.drafts = [d, ...this.data.drafts.filter((x) => x !== old)];
    this.data.sheet = { text: "", from: null, away: false }; this.settle(); this.save("drafts"); return d;
  }
  /** Put a draft in the machine. Whatever was there is kept, not lost. */
  take(draftId) {
    const d = this.data.drafts.find((x) => x.id === draftId); if (!d) return;
    if (this.data.sheet.from !== d.id) this.keep();
    this.data.sheet = { text: d.text, photo: d.photo || null, from: d.id, away: false }; this.save("drafts");
  }
  fresh(text) { this.keep(); this.data.sheet = { text, from: null, away: false }; this.save("drafts"); }
  sent() {
    const { text, from, photo } = this.data.sheet; if (!has(this.data.sheet)) return null;
    const p = { id: id(), text, ...(photo && { photo }), at: Date.now() };
    this.data.posts.unshift(p); this.data.drafts = this.data.drafts.filter((d) => d.id !== from);
    this.data.sheet = { text: "", from: null, away: false }; this.settle(); this.save("posts"); return p;
  }
  /** Remove from a list; returns a way back. */
  drop(list, itemId) {
    const l = this.data[list], i = l.findIndex((x) => x.id === itemId); if (i < 0) return () => {};
    const [x] = l.splice(i, 1); const held = this.data.sheet.from === itemId; if (held) this.data.sheet.from = null;
    this.save(list);
    return () => { this.data[list].splice(Math.min(i, this.data[list].length), 0, x); if (held && !this.data.sheet.from) this.data.sheet.from = itemId; this.save(list); };
  }
  pref(k, v) { this.data.prefs[k] = v; this.save("prefs"); }

  // ---- thirty days
  begin() {
    if (this.data.challenge) this.data.past.push({ start: this.data.challenge.start, lights: this.lights().filter(Boolean).length });
    this.data.challenge = { start: dayKey() }; this.settle(); this.save("challenge");
  }
  leave() {
    const c = this.data.challenge, past = this.data.past.slice(); if (!c) return () => {};
    this.data.challenge = null; this.save("challenge");
    return () => { this.data.challenge = c; this.data.past = past; this.save("challenge"); };
  }
  /** Which of the thirty windows are lit: one for every day with a post. */
  lights() {
    const on = new Array(30).fill(false), c = this.data.challenge;
    if (c) for (const p of this.data.posts) { const n = daysBetween(c.start, dayKey(p.at)); if (n >= 0 && n < 30) on[n] = true; }
    return on;
  }
  /** 0 to 29 while it runs, 30 or more once it is over, null if it never began. */
  today() { return this.data.challenge ? Math.max(0, daysBetween(this.data.challenge.start, dayKey())) : null; }

  /** The photos still on a page. */
  photos() { return new Set([this.data.sheet, ...this.data.drafts].map((e) => e.photo).filter(Boolean)); }

  // ---- copies
  export() { return JSON.stringify({ app: "write-only", saved: new Date().toISOString(), ...this.data }, null, 2); }
  /** Merge a copy in. Nothing already here is ever removed. */
  import(json) {
    let raw; try { raw = JSON.parse(json); } catch { return null; }
    if (!raw || typeof raw !== "object" || !(Array.isArray(raw.drafts) || Array.isArray(raw.posts))) return null;
    const inc = tidy(raw), d = this.data; let added = 0;
    for (const list of ["drafts", "posts"]) {
      const ids = new Map(d[list].map((x) => [x.id, x]));
      for (const x of inc[list]) {
        const mine = ids.get(x.id);
        if (!mine) { d[list].push(x); added++; }
        else if (mine.text !== x.text && !d[list].some((y) => y.text === x.text)) { d[list].push({ ...x, id: id() }); added++; }
      }
      d[list].sort((a, b) => b.at - a.at);
    }
    if (has(inc.sheet)) {
      if (!has(d.sheet)) { d.sheet = { ...inc.sheet, away: false, as: null }; added++; }
      else if (inc.sheet.text.trim() && d.sheet.text !== inc.sheet.text && !d.drafts.some((x) => x.text === inc.sheet.text)) { d.drafts.unshift({ id: id(), text: inc.sheet.text, ...(inc.sheet.photo && { photo: inc.sheet.photo }), at: Date.now() }); added++; }
    }
    if (!d.challenge && inc.challenge) d.challenge = inc.challenge;
    for (const c of inc.past) if (!d.past.some((x) => x.start === c.start)) d.past.push(c);
    this.settle(); this.save("import"); return added;
  }
}
