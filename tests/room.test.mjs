// The whole evening, start to finish, in a real browser.
//   npm i --no-save playwright && node tests/room.test.mjs http://127.0.0.1:4174/
import { createRequire } from "node:module";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const require = createRequire(process.env.TOOLS || import.meta.url);
const { chromium } = require("playwright");
const URL_ = process.argv[2] || "http://127.0.0.1:4174/", only = process.argv.slice(3);
const b = await chromium.launch({ channel: process.env.CHANNEL || "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
let failed = 0, passed = 0;
const ok = (what, got, want = true) => { const good = JSON.stringify(got) === JSON.stringify(want); good ? passed++ : (failed++, console.log("FAIL", what, "\n   got ", JSON.stringify(got), "\n   want", JSON.stringify(want))); };
const saved = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("write-only")));
async function room(opts = {}, seed) {
  const c = await b.newContext({ viewport: { width: 1280, height: 720 }, acceptDownloads: true, ...opts }), errors = [], outside = [];
  await c.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (r) => { outside.push(r.request().url()); return r.fulfill({ contentType: "text/html", body: "<title>X</title>" }); });
  if (seed) await c.addInitScript((s) => { if (!localStorage.getItem("write-only")) localStorage.setItem("write-only", JSON.stringify(s)); }, seed);
  c.setDefaultTimeout(9000); const p = await c.newPage(); p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.goto(URL_); await p.waitForSelector("body.awake.set", { timeout: 30000 }); await p.waitForTimeout(400);
  return { c, p, errors, outside };
}
const idle = (p) => p.waitForFunction(() => !document.body.classList.contains("busy"));

const evening = async () => {
  const { c, p, errors, outside } = await room();
  ok("ready to type at once", await p.evaluate(() => document.activeElement.id), "text");
  await p.keyboard.type("Quiet night."); ok("counts", await p.textContent("#count"), "268");
  await p.keyboard.type(" https://example.com/a/very/long/path/that/goes/on/and/on"); ok("a link is 23", await p.textContent("#count"), "244");
  await p.reload(); await p.waitForSelector("body.awake.set"); ok("survives a reload", (await p.inputValue("#text")).startsWith("Quiet night. https"));
  await p.fill("#text", "x".repeat(285)); ok("over the limit", [await p.textContent("#count"), await p.textContent("#ink b")].map((s) => s.replace("\u200b", "")), ["\u22125", "xxxxx"]);
  await p.click("#post"); ok("too long to send", await p.textContent("#note"), "5 characters too many."); ok("nothing opened", c.pages().length, 1);
  await p.fill("#text", ""); await p.click("#post"); ok("blank page", await p.textContent("#note"), "The page is still blank.");
  await p.fill("#text", "A first draft"); await p.keyboard.press("Control+s"); await idle(p); await p.waitForTimeout(100);
  ok("kept", [(await saved(p)).drafts.length, await p.inputValue("#text"), await p.textContent("#n-drafts")], [1, "", "1"]);
  await p.fill("#text", "In progress"); await p.click("[data-open=drafts]"); await p.click("#drafts >> text=Keep writing"); await p.waitForTimeout(100); await idle(p);
  ok("swapping keeps the other page", [await p.inputValue("#text"), (await saved(p)).drafts.map((d) => d.text)], ["A first draft", ["In progress", "A first draft"]]);
  await p.fill("#text", "Line one & 100% <b>\n\u00e9\u00e8 \u65e5\u672c #tag \ud83c\udf27"); const words = await p.inputValue("#text");
  const [x] = await Promise.all([c.waitForEvent("page"), p.click("#post")]); await x.waitForLoadState();
  ok("opens X, prefilled", x.url().startsWith("https://x.com/intent/tweet?text="), true); ok("exact words", new URL(x.url()).searchParams.get("text"), words);
  ok("no way back to us", await x.evaluate(() => window.opener), null); await x.close();
  ok("asks before counting it", [await p.textContent("#post"), await p.textContent("#keep"), (await saved(p)).posts.length], ["It\u2019s out", "Not yet", 0]);
  await p.reload(); await p.waitForSelector("body.awake.set"); ok("remembers it was asking", await p.textContent("#post"), "It\u2019s out");
  await p.click("#keep"); ok("not yet: the words are still there", [await p.inputValue("#text"), await p.textContent("#post")], [words, "Post"]);
  const [x2] = await Promise.all([c.waitForEvent("page"), p.keyboard.press("Control+Enter")]); await x2.close();
  await p.click("#post"); await p.waitForTimeout(200); await idle(p); const d = await saved(p);
  ok("sent", [d.posts.length, d.posts[0].text, d.sheet.text, d.drafts.map((q) => q.text)], [1, words, "", ["In progress"]]);
  ok("goodnight", (await p.textContent("#note")).startsWith("It\u2019s out. You can close this tab."));
  await p.click("[data-open=posts]"); ok("in the list", await p.textContent("#posts .slip p"), words);
  await p.click("#posts >> text=Remove"); ok("removed", (await saved(p)).posts.length, 0); await p.click("#note >> text=Undo"); ok("undo", (await saved(p)).posts.length, 1);
  const [pic] = await Promise.all([p.waitForEvent("download"), p.click("#posts >> text=Picture")]); ok("picture", /^write-only-.*\.jpg$/.test(pic.suggestedFilename())); await pic.saveAs(join(tmpdir(), "write-only-picture.jpg"));
  await p.keyboard.press("Escape"); ok("esc closes", await p.locator("dialog[open]").count(), 0);
  ok("nothing but X was ever contacted", outside.every((u) => u.startsWith("https://x.com/intent/tweet?text="))); ok("no errors", errors, []); await c.close();
};

const thirty = async () => {
  const day = 864e5, now = Date.now(), key = (t) => { const q = new Date(t); return `${q.getFullYear()}-${String(q.getMonth() + 1).padStart(2, "0")}-${String(q.getDate()).padStart(2, "0")}`; };
  const seed = { v: 1, sheet: { text: "Day four." }, drafts: [], posts: [{ id: "a", text: "one", at: now - 3 * day }, { id: "b", text: "two", at: now - 2 * day }, { id: "b2", text: "two again", at: now - 2 * day + 1 }, { id: "old", text: "before", at: now - 9 * day }], challenge: { start: key(now - 3 * day) }, prefs: {} };
  const { c, p, errors } = await room({}, seed);
  ok("day", await p.textContent("#day"), "Day 4 of 30"); await p.click("#day");
  ok("two lights", await p.locator("#cells li.on").count(), 2); ok("told", await p.textContent("#told"), "Day 4 of 30. 2 lights on. Today\u2019s window is still dark."); await p.keyboard.press("Escape");
  const [x] = await Promise.all([c.waitForEvent("page"), p.click("#post")]); await x.close(); await p.click("#post"); await p.waitForTimeout(200); await idle(p);
  ok("a light comes on", (await p.textContent("#note")).startsWith("It\u2019s out. A light came on")); await p.click("#t-window", { position: { x: 5, y: 5 } });
  ok("three lights", await p.locator("#cells li.on").count(), 3);
  const [mine] = await Promise.all([p.waitForEvent("download"), p.click("#save-building")]); const same = await readFile(await mine.path()); await p.keyboard.press("Escape");
  // a second post, the same day: the building is offered again, and it is the very picture the drawer gives
  await p.fill("#text", "Day four, again."); const [y] = await Promise.all([c.waitForEvent("page"), p.click("#post")]); await y.close(); await p.click("#post"); await p.waitForTimeout(200); await idle(p);
  ok("the building of the day is offered", await p.textContent("#note button"), "Save Day 4 of 30");
  const [day4] = await Promise.all([p.waitForEvent("download"), p.click("#note button")]); ok("the building of the day", [/^thirty-days-.*\.jpg$/.test(day4.suggestedFilename()), same.equals(await readFile(await day4.path()))], [true, true]);
  await p.click("#t-window", { position: { x: 5, y: 5 } });
  const [pic] = await Promise.all([p.waitForEvent("download"), p.click("#save-building")]); await pic.saveAs(join(tmpdir(), "write-only-building.jpg"));
  await p.click("#leave"); ok("stopped", (await saved(p)).challenge, null); await p.click("#note >> text=Undo"); ok("undone", (await saved(p)).challenge.start, seed.challenge.start); ok("no errors", errors, []);
  await c.close();
};

const copies = async () => {
  const { c, p, errors } = await room({}, { v: 1, sheet: { text: "On the sheet" }, drafts: [{ id: "d1", text: "Draft one", at: 5 }], posts: [{ id: "p1", text: "Post one", at: 6 }], challenge: { start: "2026-01-02" }, prefs: { mood: "snow" } });
  await p.click("[data-open=settings]"); const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#export")]); const f = join(tmpdir(), "write-only-test.json"); await dl.saveAs(f);
  const copy = JSON.parse(await readFile(f, "utf8")); ok("copy is complete", [copy.sheet.text, copy.drafts[0].text, copy.posts[0].text, copy.challenge.start], ["On the sheet", "Draft one", "Post one", "2026-01-02"]);
  await p.setInputFiles("#file", f); await p.waitForTimeout(150); ok("same copy adds nothing", [await p.textContent("#note"), (await saved(p)).drafts.length], ["You already had everything in it.", 1]);
  const bad = join(tmpdir(), "write-only-bad.json"); await writeFile(bad, '{"hello":1}'); await p.setInputFiles("#file", bad); await p.waitForTimeout(150); ok("wrong file", await p.textContent("#note"), "That file isn\u2019t one of ours.");
  await writeFile(bad, "not json <script>"); await p.setInputFiles("#file", bad); await p.waitForTimeout(150); ok("garbage changes nothing", (await saved(p)).posts.length, 1);
  await writeFile(bad, JSON.stringify({ drafts: [{ id: "d1", text: "Draft one, other laptop", at: 9 }, { text: "<img src=x onerror=alert(1)>" }, 7, null], posts: [{ id: "p1", text: "Post one", at: 6 }] })); await p.setInputFiles("#file", bad); await p.waitForTimeout(150);
  ok("merge loses nothing", (await saved(p)).drafts.map((d) => d.text).sort(), ["<img src=x onerror=alert(1)>", "Draft one", "Draft one, other laptop"]); await c.close();
  const n = await room(); await n.p.click("[data-open=settings]"); await n.p.setInputFiles("#file", f); await n.p.waitForTimeout(200); ok("everything returns in a new browser", [await n.p.inputValue("#text"), (await saved(n.p)).posts.length, await n.p.textContent("#n-drafts")], ["On the sheet", 1, "1"]);
  for (const m of ["morning", "snow", "rain"]) { await n.p.locator(`#moods label:has([value=${m}])`).click(); await n.p.waitForTimeout(500); ok(m, (await saved(n.p)).prefs.mood, m); }
  await n.p.click("#settings .back"); await n.p.click("#t-lamp", { position: { x: 90, y: 50 } }); ok("lamp off", (await saved(n.p)).prefs.lamp, false); await n.p.click("#t-radio", { position: { x: 100, y: 70 } }); ok("radio on", (await saved(n.p)).prefs.sound, true); await n.p.click("#t-cat"); await n.p.waitForTimeout(400);
  ok("no errors", [...errors, ...n.errors], []); await n.c.close();
};

const phone = async () => {
  for (const [w, h] of [[390, 844], [360, 640], [430, 932], [820, 1180], [844, 390]]) {
    const { c, p, errors } = await room({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); const at = `${w}x${h}`;
    await p.fill("#text", "The rain has not stopped since four. I made tea, then forgot it, then made it again. ".repeat(3).trim());
    const r = await p.evaluate(() => { const q = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, h: b.height }; }; return { keep: q("#keep"), post: q("#post"), text: q("#text"), nav: q("#nav button"), wide: document.documentElement.scrollWidth, font: parseFloat(getComputedStyle(document.querySelector("#text")).fontSize) }; });
    ok(at + " fits", [r.keep.l >= 0, r.post.r <= w, r.post.b <= h, r.text.l >= 0, r.text.r <= w, r.wide <= w, r.font >= 16], Array(7).fill(true)); if (h > 500) ok(at + " text clear of the menu", r.text.t > r.nav.b - 2);
    ok(at + " no errors", errors, []); await c.close();
  }
};
const offline = async () => {
  const { c, p } = await room(); await p.click("[data-open=settings]"); await c.setOffline(true); await p.locator("#moods label:has([value=snow])").click(); await p.waitForTimeout(1800);
  ok("a view we can't fetch", [await p.textContent("#note"), await p.locator("[name=mood]:checked").inputValue(), (await saved(p)).prefs.mood], ["That view needs a connection the first time.", "rain", "rain"]); await c.close();
};
const poor = async () => {
  const c = await b.newContext({ viewport: { width: 1280, height: 720 } }); await c.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return t === "webgl2" ? null : g.call(this, t, ...a); }; });
  const p = await c.newPage(); await p.goto(URL_); await p.waitForSelector("body.nogl.set"); await p.keyboard.type("Still works."); ok("without WebGL", await p.textContent("#count"), "268"); await c.close();
};
/** Stand-ins for the clipboard and the share sheet, so a test never touches yours. */
const desk = (how) => {
  window.copies = []; window.shares = [];
  const size = async (b) => { const i = await createImageBitmap(b); return [b.type, i.width, i.height].join(" "); };
  Clipboard.prototype.write = async ([item]) => { if (how === "refuses") throw new DOMException("no", "NotAllowedError"); copies.push(await size(await item.getType("image/png"))); };
  if (how === "shares") { navigator.canShare = () => true; navigator.share = async ({ files: [f], ...rest }) => { if (window.cancel) throw new DOMException("no", "AbortError"); shares.push([await size(f), /^write-only-.*\.jpg$/.test(f.name), Object.keys(rest).length].join(" ")); }; }
};
const postcards = async () => {
  const s = await room(), { c, p } = s; await p.evaluate(desk, "copies");
  ok("a blank page has no picture", await p.isVisible("#as-picture"), false);
  const words = "x".repeat(200) + "\n" + "Longer than a post may be. ".repeat(6).trim(); await p.fill("#text", words); ok("too long to post, still a picture", [await p.evaluate(() => document.body.classList.contains("over")), await p.isVisible("#as-picture")], [true, true]);
  const [x] = await Promise.all([c.waitForEvent("page"), p.click("#as-picture")]); await x.waitForLoadState();
  ok("copied, then X opens empty", [await p.evaluate(() => window.copies), x.url()], [["image/png 1600 900"], "https://x.com/intent/tweet"]); await x.close();
  ok("told to paste", (await p.textContent("#note")).startsWith("The picture is copied. Paste it in X with ")); ok("asks before counting it", [await p.textContent("#post"), await p.isVisible("#as-picture"), (await saved(p)).posts.length], ["It\u2019s out", false, 0]);
  await p.reload(); await p.waitForSelector("body.awake.set"); await p.waitForTimeout(300); await p.evaluate(desk, "copies"); ok("remembers it was a picture", (await p.textContent("#note")).startsWith("The picture is copied."));
  const [x2] = await Promise.all([c.waitForEvent("page"), p.click("#note >> text=Open it again")]); await x2.waitForLoadState(); ok("again: copied again", [await p.evaluate(() => window.copies.length), x2.url()], [1, "https://x.com/intent/tweet"]); await x2.close();
  await p.click("#keep"); ok("not yet: the words are still there", [await p.inputValue("#text"), (await saved(p)).sheet.as], [words, null]);
  await p.evaluate(desk, "refuses"); const [x3, dl] = await Promise.all([c.waitForEvent("page"), p.waitForEvent("download"), p.click("#as-picture")]); await x3.close();
  ok("no clipboard: a download", [/^write-only-.*\.jpg$/.test(dl.suggestedFilename()), (await p.textContent("#note")).startsWith("The picture is in your downloads. Add it in X")], [true, true]);
  await p.click("#post"); await p.waitForTimeout(200); await idle(p); ok("counted, in words", [(await saved(p)).posts.map((q) => q.text), await p.inputValue("#text")], [[words], ""]);
  await p.fill("#text", "Too much. ".repeat(400)); await p.click("#as-picture"); await p.waitForFunction(() => document.querySelector("#note").textContent.includes("too long")); ok("a page no sheet can hold", [await p.textContent("#note"), await p.textContent("#post"), c.pages().length], ["That\u2019s too long for one picture.", "Post", 1]);
  ok("postcards: no errors", s.errors, []); await c.close();
};
const sharing = async () => {
  const { c, p, errors } = await room({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await p.evaluate(desk, "shares");
  await p.fill("#text", "From the phone."); const box = await p.evaluate(() => { const a = document.querySelector("#as-picture").getBoundingClientRect(), b = document.querySelector("#post").getBoundingClientRect(); return [a.top >= document.querySelector("#text").getBoundingClientRect().bottom, a.bottom <= b.top + 1, a.height >= 24]; }); ok("between the words and the keys", box, [true, true, true]);
  await p.evaluate(() => (window.cancel = true)); await p.tap("#as-picture"); await p.waitForTimeout(100); await idle(p); ok("changed your mind", [await p.textContent("#post"), await p.inputValue("#text"), (await saved(p)).sheet.away], ["Post", "From the phone.", false]);
  await p.evaluate(() => (window.cancel = false)); await p.tap("#as-picture"); await p.waitForSelector("body.away"); ok("through the share sheet, nothing else opened", [await p.evaluate(() => [window.shares, window.copies]), c.pages().length], [[["image/jpeg 1080 1350 true 0"], []], 1]);
  ok("asks", [await p.textContent("#note"), await p.textContent("#post")], ["Once it\u2019s posted, tell me. Share it again", "It\u2019s out"]);
  await p.tap("#post"); await p.waitForTimeout(200); await idle(p); ok("shared: counted", (await saved(p)).posts.map((q) => q.text), ["From the phone."]); ok("sharing: no errors", errors, []); await c.close();
};
const t0 = Date.now(); await Promise.all([evening, thirty, copies, phone, offline, poor, postcards, sharing].filter((f) => !only.length || only.includes(f.name)).map((f) => f().catch((e) => { failed++; console.log("FAIL", f.name, e.message.split("\n").slice(0, 6).join("\n")); })));
await b.close(); console.log(`${passed} passed, ${failed} failed, ${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(failed ? 1 : 0);
