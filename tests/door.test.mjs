// The extension, in Chromium, against a stand-in for x.com. Nothing here reaches X.
//   npx playwright install chromium && node tests/door.test.mjs
import { createRequire } from "node:module";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(process.env.TOOLS || import.meta.url), { chromium } = require("playwright");
const root = resolve(fileURLToPath(import.meta.url), "../.."), t0 = Date.now();
let bad = 0, good = 0; const ok = (w, g, want = true) => { if (g === want) good++; else { bad++; console.log("FAIL", w, "| got", g, "| want", want); } };

// X's composer as its own code builds it: no names, a label, a dialog over the feed, and a slide into the feed once sent.
// `mood` is how X behaves this time. `first` is what a page of X can see before anything is drawn.
const COMPOSER = (mood) => `<title>X</title><body><script>window.first = [document.documentElement.dataset.writeOnly, location.hash, getComputedStyle(document.body).visibility].join("|")</script>
<main><h1>The feed</h1></main><div id="app"></div><script>
  const mood = ${JSON.stringify(mood)}, app = document.querySelector("#app"), label = mood === "unknown" ? "Tout poster" : "Post";
  const text = new URLSearchParams(location.search).get("text") || sessionStorage.getItem("text") || ""; sessionStorage.setItem("text", text);
  const toast = (type) => '<li data-sonner-toast data-type="' + type + '">Something happened.<button data-button>View</button></li>';
  const home = (html) => { app.innerHTML = html; history.pushState({}, "", "/home"); };
  function compose() {
    history.replaceState({}, "", "/compose/post");
    app.innerHTML = mood === "old" ? '<div role="dialog"><div contenteditable="true"></div><button data-testid="tweetButton">Whatever</button></div>' : '<div data-composer="v2"><button id="x">Close</button><button>Drafts</button><div contenteditable="true"></div><button aria-disabled="true">' + label + '</button></div>';
    const b = [...app.querySelectorAll("button")].at(-1), page = app.querySelector("[contenteditable]");
    if (app.querySelector("#x")) app.querySelector("#x").onclick = () => home("");
    setTimeout(() => { for (const l of text.split("\\n")) { const p = document.createElement("p"); p.textContent = l; page.append(p); } if (text) b.removeAttribute("aria-disabled"); }, 300);
    if (!text) page.onkeydown = (e) => { if (e.ctrlKey && e.key === "v") { page.append("[picture]"); b.removeAttribute("aria-disabled"); } };
    b.onclick = (e) => { fetch("/pressed", { method: "POST", body: e.isTrusted + "|" + [...page.children].map((p) => p.textContent).join("\\n") }); b.setAttribute("aria-disabled", "true"); setTimeout(() => {
      if (mood === "refuses") return b.removeAttribute("aria-disabled");
      if (mood === "errs") { b.removeAttribute("aria-disabled"); return app.insertAdjacentHTML("beforeend", toast("error")); }
      if (mood === "hangs") return;
      home(mood === "quiet" ? "" : mood === "fails" ? toast("error") : mood === "old" ? '<div data-testid="toast"><a href="/me/status/1">View</a></div>' : toast("default"));
    }, 700); };
  }
  if (mood === "login") { history.replaceState({}, "", "/i/jf/onboarding/web?mode=login"); window.signedIn = compose; } else if (mood !== "lost") setTimeout(compose, 400);
</script>`;

/** A browser of its own, with the extension in it and a room open. Painting the room several
    times over is slow, so only one of them does. */
async function browser(painted = false, tries = 3) {
  const c = await chromium.launchPersistentContext(await mkdtemp(join(tmpdir(), "write-only-")), { channel: "chromium", args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`, "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", ...(painted ? [] : ["--disable-3d-apis"])] });
  c.setDefaultTimeout(14000);
  const s = { c, mood: "sends", presses: [], errors: [] };
  await c.route(/^https:\/\/(\w+\.)?(x|twitter)\.com\//, (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === "/pressed") { s.presses.push(r.request().postData()); return r.fulfill({ body: "" }); }
    r.fulfill({ contentType: "text/html", body: /^\/(intent|compose)\//.test(u.pathname) && u.searchParams.get("text") !== "hi" ? COMPOSER(s.mood) : "<title>X</title><h1>X</h1>" });
  });
  const p = s.p = await c.newPage();
  for (const until = Date.now() + 15000; Date.now() < until && !s.home;) { await p.goto("https://x.com/home").catch(() => {}); if (await p.locator("#room").count()) s.home = p.url(); else await p.waitForTimeout(250); }   // the closed door leads to the room p.on("pageerror", (e) => s.errors.push(e.message)); p.on("console", (m) => m.type() === "error" && s.errors.push(m.text()));
  s.enter = async () => {
    await p.waitForSelector("body.set"); await p.waitForTimeout(500);
    // A window made by the extension leaves for x.com before Playwright can stand in the way, so here it opens blank first.
    await p.evaluate(() => { const make = chrome.windows.create.bind(chrome.windows); chrome.windows.create = async (o) => { window.asked = o; const w = await make({ ...o, url: "about:blank" }); await new Promise((r) => setTimeout(r, 500)); await chrome.tabs.update(w.tabs[0].id, { url: o.url }); return w; }; });
  };
  if (!s.home && tries > 1) { await c.close(); return browser(painted, tries - 1); }       // now and then Chromium starts without the extension
  if (!s.home) throw new Error("the extension never answered: " + p.url() + " " + s.errors.join().slice(0, 300));
  await s.enter();
  s.note = () => p.textContent("#note"); s.says = (words) => p.waitForFunction((w) => document.querySelector("#note.said")?.textContent.startsWith(w) && !document.body.classList.contains("busy"), words, { polling: 100 }).then(() => true, async () => `${await s.note()} (wanted: ${words})`);
  s.posts = () => p.evaluate(() => (JSON.parse(localStorage.getItem("write-only"))?.posts || []).map((q) => q.text));
  s.page = async () => [await p.textContent("#post"), await p.inputValue("#text"), await p.evaluate(() => document.querySelector("#text").readOnly)].join("|");
  /** Press our Post, with X in a given mood. Returns the window X got. */
  s.open = async (words, mood) => {
    s.mood = mood; s.presses.length = 0; await p.bringToFront(); await p.fill("#text", words);
    const [x] = await Promise.all([c.waitForEvent("page"), p.click("#post")]); await x.waitForURL(/x\.com/); return x;
  };
  s.press = (x) => x.locator("[data-composer] button, [data-testid=tweetButton]").last().click();          // you, on X's button
  s.shut = async (x) => { if (!x.isClosed()) await x.waitForEvent("close").catch(() => {}); return x.isClosed(); };
  return s;
}
const worn = (x) => x.evaluate(() => document.documentElement.dataset.writeOnly);
const sees = (x, q) => x.locator(q).evaluate((e) => e.checkVisibility({ checkVisibilityCSS: true }));

const sending = async (moods = ["sends", "quiet"], painted = true) => {
  const s = await browser(painted), { p } = s;
  for (const how of moods) {
    const words = `Said ${how}.\nTwo lines, \u65e5\u672c & \ud83c\udf27`, x = await s.open(words, how);
    ok(how + ": covered before anything is drawn", await x.evaluate(() => window.first), "lamp||hidden");
    ok(how + ": waits, covered", [await worn(x), await sees(x, "main h1")].join(), "lamp,false"); ok(how + ": the room knows", await s.says("X is open. Press Post there."));
    await x.waitForSelector("[contenteditable] p"); await x.waitForTimeout(1200);
    ok(how + ": only the composer", [await worn(x), await sees(x, "main h1"), await sees(x, "[contenteditable]")].join(), "lamp,false,true");
    if (process.env.SHOTS) await x.screenshot({ path: join(process.env.SHOTS, `x-${how}.png`) });
    ok(how + ": nothing pressed for you", s.presses.length, 0); await s.press(x);
    ok(how + ": closes by itself", await s.shut(x)); ok(how + ": your press, once, your words", s.presses.join(), "true|" + words);
    ok(how + ": told", await s.says("It\u2019s out.")); ok(how + ": counted", (await s.posts())[0], words); ok(how + ": a clean page", await s.page(), "Post||false");
  }
  ok("sending: no errors", s.errors.join(), ""); return s;
};
/** As a picture, in the same dressed window; then the building of the day. */
const picturing = async (s) => {
  const { c, p } = s; s.mood = "sends"; s.presses.length = 0; await p.bringToFront();
  await p.evaluate(() => { window.copies = []; Clipboard.prototype.write = async ([item]) => { const b = await item.getType("image/png"), i = await createImageBitmap(b); copies.push([b.type, i.width, i.height].join(" ")); }; });
  await p.click("#t-window", { position: { x: 5, y: 5 } }); await p.click("#begin"); await p.keyboard.press("Escape"); await p.fill("#text", "Said as a picture.");
  const [x] = await Promise.all([c.waitForEvent("page"), p.click("#as-picture")]); await x.waitForURL(/x\.com/);
  ok("picture: copied", await p.evaluate(() => window.copies.join()), "image/png 1600 900"); ok("picture: X opens empty", await p.evaluate(() => new URL(new URL(window.asked.url).searchParams.get("to")).href), "https://x.com/intent/tweet#write-only-lamp-picture");
  ok("picture: told to paste", await s.says("The picture is copied. Paste it in X with Ctrl+V")); await x.waitForSelector("[contenteditable]", { state: "attached" }); await x.waitForTimeout(500);
  ok("picture: only the composer", [await worn(x), await sees(x, "main h1"), await sees(x, "[contenteditable]")].join(), "lamp,false,true"); ok("picture: nothing pasted or pressed for you", [await x.textContent("[contenteditable]"), s.presses.length].join(), ",0");
  const hint = () => x.evaluate(() => document.documentElement.dataset.writeOnlyHint || ""); ok("picture: says what is left, in X\u2019s window", await hint(), "One thing left: press Ctrl+V to add your picture."); if (process.env.SHOTS) await x.screenshot({ path: join(process.env.SHOTS, "x-hint.png") });
  await x.focus("[contenteditable]"); await x.keyboard.press("Control+v"); await x.waitForTimeout(100); ok("picture: then says no more", await hint(), ""); await s.press(x); ok("picture: closes by itself", await s.shut(x)); ok("picture: your press, once", s.presses.length, 1);
  ok("picture: told", await s.says("It\u2019s out.")); ok("picture: counted", (await s.posts())[0], "Said as a picture."); ok("day: offered", await p.textContent("#note button"), "Save Day 1 of 30");
  const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#note button")]); ok("day: the building", /^thirty-days-.*\.jpg$/.test(dl.suggestedFilename())); ok("picturing: no errors", s.errors.join(), ""); return s;
};
const others = async () => (await sending(["old", "unknown"], false)).c.close();

const reloading = async () => {
  const s = await browser(), { p } = s;
  // the room is reloaded while X is open
  const x = await s.open("Through a reload.", "sends"); await x.waitForSelector("[contenteditable] p");
  ok("a small window", await p.evaluate(() => [window.asked.type, window.asked.width, window.asked.focused].join()), "popup,760,true");
  await p.reload(); await s.enter(); ok("reloaded: still knows", await s.says("X is open."));
  await p.click("#note >> text=Show it"); await p.waitForTimeout(300); ok("show it: the same window", [x.isClosed(), await s.note()].join(), "false,X is open. Press Post there. Show it");
  await s.press(x); ok("reloaded: closes", await s.shut(x)); ok("reloaded: told", await s.says("It\u2019s out.")); ok("reloaded: no errors", s.errors.join(), ""); await s.c.close();
};

const refusing = async () => {
  const s = await browser(), { p } = s;
  for (const how of ["refuses", "errs"]) {
    const x = await s.open("Held back.", how); await x.waitForFunction(() => document.querySelector("[data-composer] button:last-child:not([aria-disabled])")); await s.press(x);
    ok(how + ": says so", await s.says("X wants you for this one.")); ok(how + ": X as it is", [await worn(x), await sees(x, "main h1")].join(), ",true"); ok(how + ": pressed once", s.presses.length, 1);
    await x.close(); ok(how + ": then closed, it asks", await s.says("Did it go out?")); await p.click("#keep"); ok(how + ": the words are still here", await s.page(), "Post|Held back.|false");
  }
  const x = await s.open("Lost on the way.", "fails"); await x.waitForSelector("[contenteditable] p"); await x.waitForTimeout(300); await s.press(x);
  ok("fails: never the feed", await s.shut(x)); ok("fails: it asks", await s.says("Did it go out?")); ok("fails: not counted", (await s.posts()).length, 0); await p.click("#keep");
  const y = await s.open("Half way.", "hangs"); await y.waitForSelector("[contenteditable] p"); await y.waitForTimeout(300); await s.press(y); await y.waitForTimeout(300); await y.close();
  ok("closed while sending: it asks", await s.says("Did it go out?")); await p.click("#post"); ok("and takes your word", await s.says("It\u2019s out."));
  const z = await s.open("Once more.", "hangs"); await z.waitForSelector("[contenteditable] p"); await z.waitForTimeout(300); await s.press(z); await z.close(); await s.says("Did it go out?"); s.mood = "sends";
  const [again] = await Promise.all([s.c.waitForEvent("page"), p.click("#note >> text=Open it again")]); await again.waitForSelector("[contenteditable] p"); await again.waitForTimeout(300); await s.press(again);
  ok("open it again: sent", await s.shut(again)); ok("open it again: told", await s.says("It\u2019s out.")); ok("open it again: counted once", (await s.posts()).join("|"), "Once more.|Half way."); ok("refusing: no errors", s.errors.join(), ""); await s.c.close();
};

const asking = async () => {
  const s = await browser(), { p } = s;
  const x = await s.open("Who are you?", "login"); ok("login: says so", await s.says("X wants you to sign in first.")); ok("login: X as it is", [await worn(x), await sees(x, "main h1")].join(), ",true");
  await x.evaluate(() => window.signedIn()); await x.waitForSelector("[contenteditable] p"); await x.waitForTimeout(400); ok("signed in: covered again", [await worn(x), await sees(x, "main h1")].join(), "lamp,false");
  await s.press(x); ok("signed in: sent", await s.shut(x)); ok("signed in: told", await s.says("It\u2019s out."));
  const y = await s.open("Anyone?", "lost"), from = Date.now(); ok("no composer: says so", await s.says("X wants you for this one.")); ok("no composer: within seconds", Date.now() - from < 10000); ok("no composer: X as it is", [await worn(y), await sees(y, "main h1")].join(), ",true");
  await y.close(); ok("no composer: closed", await s.says("It didn\u2019t go.")); ok("no composer: the words", await s.page(), "Post|Anyone?|false");
  // X loads its feed for good in that window, and the closed door sends it here
  const z = await s.open("Round trip.", "lost"); await z.goto("https://x.com/home").catch(() => {}); ok("the feed loaded there: closes", await s.shut(z)); ok("the feed loaded there: told", await s.says("It didn\u2019t go."));
  ok("asking: no errors", s.errors.join(), ""); await s.c.close();
};

const leaving = async () => {
  const s = await browser(), { c, p } = s;
  const a = await s.open("Changed my mind.", "sends"); await a.waitForSelector("[contenteditable] p"); ok("locked meanwhile", await s.page(), "It\u2019s out|Changed my mind.|true"); await a.close();
  ok("closed: told", await s.says("It didn\u2019t go.")); ok("closed: yours again", await s.page(), "Post|Changed my mind.|false");
  const b = await s.open("X\u2019s own cross.", "sends"); await b.click("#x"); ok("X\u2019s own cross: closes", await s.shut(b)); ok("X\u2019s own cross: not a post", await s.says("It didn\u2019t go.")); ok("X\u2019s own cross: not counted", (await s.posts()).length, 0);
  const d = await s.open("Not yet.", "sends"); await p.click("#keep"); ok("not yet: X closes", await s.shut(d)); ok("not yet: yours again", await s.page(), "Post|Not yet.|false");
  const e = await s.open("I say so.", "sends"); await p.click("#post"); ok("it\u2019s out: X closes", await s.shut(e)); ok("it\u2019s out: told", await s.says("It\u2019s out.")); ok("it\u2019s out: counted once", (await s.posts()).join(), "I say so.");
  // X anywhere else is left alone, and the door still works
  const lands = async (url) => { const q = await c.newPage(); await q.goto(url).catch(() => {}); await q.waitForTimeout(700); const at = q.url(); await q.close(); return at; };
  await Promise.all([
    ...["https://x.com/", "https://x.com/home", "https://twitter.com/home", "https://www.x.com/", "https://x.com/explore/tabs/for-you", "https://x.com/notifications", "https://x.com/home?a=1"].map(async (u) => ok("closed " + u, await lands(u), s.home)),
    ...["https://x.com/awdii_", "https://x.com/messages", "https://x.com/awdii_/status/2134777119599477175", "https://x.com/compose/post?text=hi", "https://x.com/homestead", "https://x.com/intent/tweet?text=hi"].map(async (u) => ok("open " + u, await lands(u), u)),
  ]);
  s.mood = "sends"; const n = await c.newPage(); await n.goto("https://x.com/intent/tweet?text=Elsewhere"); await n.waitForSelector("[contenteditable] p");
  ok("an ordinary composer is untouched", [await n.evaluate(() => window.first), await worn(n), await sees(n, "main h1"), await n.evaluate(() => document.documentElement.attributes.length + sessionStorage.length)].join(), "||visible,,true,1"); await n.close();
  const q = await c.newPage(); await q.goto("https://x.com/awdii_"); await q.evaluate(() => { history.pushState({}, "", "/home"); }).catch(() => {}); await q.waitForURL(s.home).catch(() => {}); ok("wandering into the feed leads here", q.url(), s.home); await q.close();
  // no room behind it: an ordinary X again
  const f = await c.newPage(); await f.goto("https://x.com/intent/tweet?text=Alone#write-only-lamp"); await f.waitForFunction(() => !document.documentElement.dataset.writeOnly).catch(() => {}); ok("a mark without a room wears off", String(await worn(f)), "undefined"); await f.close();
  await p.bringToFront(); await p.click("[data-open=settings]"); await p.locator("#door label").click(); await p.waitForTimeout(500); ok("the door can be opened", await lands("https://x.com/home"), "https://x.com/home");
  await p.locator("#door label").click(); await p.waitForTimeout(500); ok("and closed again", await lands("https://x.com/home"), s.home); ok("leaving: no errors", s.errors.join(), ""); await c.close();
};

// You leave with X still open: the room goes first, then you come back to a new one.
const returning = async () => {
  const s = await browser(), { c } = s;
  const again = async () => { const q = await c.newPage(); q.on("pageerror", (e) => s.errors.push(e.message)); await q.goto(s.home); await q.waitForSelector("body.set"); await q.waitForTimeout(900); return q; };
  const page = (q) => q.evaluate(() => [document.querySelector("#post").textContent, document.querySelector("#text").value, document.querySelector("#text").readOnly].join("|"));
  const x = await s.open("I only wrote it.", "sends"); await x.waitForSelector("[contenteditable] p"); await s.p.close();
  let q = await again(); ok("left without posting: Post is back", await page(q), "Post|I only wrote it.|false"); ok("left without posting: X\u2019s window goes", await s.shut(x));
  await q.evaluate(() => { const d = JSON.parse(localStorage.getItem("write-only")); d.sheet.away = true; localStorage.setItem("write-only", JSON.stringify(d)); }); await q.close();      // the whole browser was closed at once
  q = await again(); ok("after a restart: Post is back", await page(q), "Post|I only wrote it.|false"); await q.close();
  s.p = await again(); s.mood = "sends"; await s.p.evaluate(() => { const make = chrome.windows.create.bind(chrome.windows); chrome.windows.create = async (o) => { const w = await make({ ...o, url: "about:blank" }); await new Promise((r) => setTimeout(r, 500)); await chrome.tabs.update(w.tabs[0].id, { url: o.url }); return w; }; });
  const [y] = await Promise.all([c.waitForEvent("page"), s.p.click("#post")]); await y.waitForSelector("[contenteditable] p"); await y.waitForTimeout(400);
  const other = await again(); ok("a second room waits too", await page(other), "It\u2019s out|I only wrote it.|true"); ok("and leaves X open", y.isClosed(), false); await other.close(); await s.p.close();
  await y.waitForFunction(() => !document.documentElement.dataset.writeOnly); await s.press(y); await y.waitForTimeout(1200);           // posted with no room left to see it
  q = await again(); ok("posted meanwhile: it asks", await page(q), "It\u2019s out|I only wrote it.|true"); ok("returning: no errors", s.errors.join(), ""); await c.close();
};

// The one rule: no script of ours presses, types or submits anything on X.
const hands = async () => {
  for (const f of (await readdir(join(root, "extension"))).filter((n) => n.endsWith(".js")))
    ok(f + " never presses", (await readFile(join(root, "extension", f), "utf8")).match(/\.click\s*\(|dispatchEvent|requestSubmit|\.submit\s*\(|execCommand|new \w*Event\s*\(|\bfetch\s*\(|XMLHttpRequest|debugger/)?.[0] || "clean", "clean");
};

const all = { sending: async () => (await picturing(await sending())).c.close(), others, reloading, refusing, asking, leaving, returning, hands }, only = process.argv.slice(2);
await Promise.all(Object.entries(all).filter(([n]) => !only.length || only.includes(n)).map(([n, f]) => f().catch((e) => { bad++; console.log("FAIL", n, e.message.split("\n").slice(0, 6).join("\n")); })));
console.log(`${good} passed, ${bad} failed, ${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(bad ? 1 : 0);
