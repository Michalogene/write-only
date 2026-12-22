// The extension, in Chromium, against a stand-in for x.com.
//   npx playwright install chromium && node tests/door.test.mjs
import { createRequire } from "node:module";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(process.env.TOOLS || import.meta.url), { chromium } = require("playwright");
const root = resolve(fileURLToPath(import.meta.url), "../..");
const c = await chromium.launchPersistentContext(await mkdtemp(join(tmpdir(), "write-only-")), { channel: "chromium", args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`, "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"] });
c.setDefaultTimeout(12000);
let bad = 0, good = 0; const ok = (w, g, want = true) => { if (g === want) good++; else { bad++; console.log("FAIL", w, "| got", g, "| want", want); } };
await c.route(/^https:\/\/(\w+\.)?(x|twitter)\.com\//, (r) => r.fulfill({ contentType: "text/html", body: "<title>X</title><h1>X</h1>" }));
const [bg] = c.serviceWorkers().length ? c.serviceWorkers() : [await c.waitForEvent("serviceworker")], home = bg.url().replace("extension/background.js", "index.html");
const lands = async (url) => { const p = await c.newPage(); await p.goto(url).catch(() => {}); await p.waitForTimeout(700); const at = p.url(); await p.close(); return at; };
await Promise.all([
  ...["https://x.com/", "https://x.com/home", "https://twitter.com/home?a=1", "https://x.com/explore", "https://x.com/explore/tabs/trending", "https://x.com/notifications", "https://x.com/notifications/mentions"].map(async (u) => ok("closed " + u, await lands(u), home)),
  ...["https://x.com/intent/tweet?text=hi", "https://x.com/awdii_", "https://x.com/awdii_/status/1", "https://x.com/messages", "https://x.com/i/flow/login", "https://x.com/homer", "https://x.com/settings/account"].map(async (u) => ok("open " + u, await lands(u), u)),
]);
const p = await c.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await p.goto(home); await p.waitForSelector("body.set"); await p.waitForTimeout(500);
await p.fill("#text", "From the extension."); const [x] = await Promise.all([c.waitForEvent("page"), p.click("#post")]); await x.waitForLoadState(); ok("composer opens", new URL(x.url()).searchParams.get("text"), "From the extension.");
const shut = x.waitForEvent("close"); await x.evaluate(() => { history.pushState({}, "", "/home"); }).catch(() => {}); await shut.catch(() => {});
ok("after posting, the feed window closes", x.isClosed()); await p.waitForTimeout(300); ok("and the room asks", (await p.textContent("#note")).startsWith("Did it go out?")); await p.click("#post"); await p.waitForTimeout(1500);
const q = await c.newPage(); await q.goto("https://x.com/awdii_"); await q.evaluate(() => { history.pushState({}, "", "/home"); }).catch(() => {}); await q.waitForURL(home).catch(() => {}); ok("wandering into the feed leads here", q.url(), home); await q.close();
await p.click("[data-open=settings]"); await p.locator("#door label").click(); await p.waitForTimeout(500); ok("the door can be opened", await lands("https://x.com/home"), "https://x.com/home");
await p.locator("#door label").click(); await p.waitForTimeout(500); ok("and closed again", await lands("https://x.com/home"), home); ok("no errors", errors.join(), "");
await c.close(); console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
