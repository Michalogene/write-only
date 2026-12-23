// node studio/film/shoot.mjs still 0,1.2,5 | film out.mp4 [from to]. Films the room on the localhost that is already running.
import { createRequire } from "node:module"; import { createServer } from "node:http"; import { spawn } from "node:child_process"; import { writeFileSync, mkdirSync } from "node:fs";
const { chromium } = createRequire(process.env.TOOLS || import.meta.url)("playwright"), [, , what, ...a] = process.argv, DIR = "studio/renders/film"; const LOOK = `${DIR}/look-${process.env.LOOK || "x"}`; mkdirSync(LOOK, { recursive: true });
const b = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist", "--force_high_performance_gpu", "--use-angle=d3d11"] }), p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
p.on("pageerror", (e) => { console.log("ERROR", e.stack); process.exit(1); }); p.on("console", (m) => /error|warn/.test(m.type()) && console.log(m.text()));
await p.goto(`http://localhost:4174/studio/film/${process.env.BIG === "0" ? "?big=0" : ""}`); await p.waitForFunction(() => window.ready, null, { timeout: 40000 });
writeFileSync(DIR + "/cues.json", JSON.stringify(await p.evaluate(() => cues())));
if (what === "still") for (const t of a[0].split(",")) { const s = await p.evaluate((t) => still(t), +t); writeFileSync(`${LOOK}/${(+t).toFixed(2).padStart(5, "0")}.jpg`, Buffer.from(s.split(",")[1], "base64")); }
if (what === "shot") { const s = await p.evaluate(([t, n]) => shot(t, n), [+a[1], +(a[2] || 1)]); writeFileSync(a[0], Buffer.from(s.split(",")[1], "base64")); }
if (what === "poster") { const s = await p.evaluate((t) => poster(t), +a[1]); writeFileSync(a[0], Buffer.from(s.split(",")[1], "base64")); }
if (what === "film") {
  const from = +(a[1] || 0), to = +(a[2] || 666);
  const ff = spawn("ffmpeg", ["-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", "1920x1080", "-r", "30", "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "8", "-pix_fmt", "yuv444p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-vf", "scale=out_color_matrix=bt709:out_range=tv", a[0]], { stdio: ["pipe", "inherit", "inherit"] });
  const srv = createServer((q, r) => { r.setHeader("Access-Control-Allow-Origin", "*"); r.setHeader("Access-Control-Allow-Private-Network", "true"); const c = []; q.on("data", (d) => c.push(d)); q.on("end", () => { if (q.method !== "POST") return r.end(); ff.stdin.write(Buffer.concat(c), () => r.end("ok")); }); }).listen(0);
  await new Promise((r) => srv.once("listening", r)); const from0 = Date.now();
  await p.evaluate(([f, t, u]) => film(f, t, u), [from, to, `http://localhost:${srv.address().port}`]);
  ff.stdin.end(); await new Promise((r) => ff.on("close", r)); srv.close(); console.log("filmed", to - from, "frames in", ((Date.now() - from0) / 1000).toFixed(0) + "s");
}
await b.close();
