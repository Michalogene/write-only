// Our counter against X's own library: npm i --no-save twitter-text && node tests/count.test.mjs
import { createRequire } from "node:module";
import { measure } from "../app/count.js";
const require = createRequire(process.env.TWITTER_TEXT || import.meta.url);
const tt = require("twitter-text"), official = tt.default || tt;

const known = [["", 0], ["hello", 5], ["https://example.com/" + "a".repeat(300), 23], ["see example.com and x.com/home", 4 + 23 + 5 + 23], ["日本語", 6], ["👨‍👩‍👧‍👦", 2], ["e\u0301", 1], ["me@example.com", 14]];
let bad = 0;
for (const [t, n] of known) if (measure(t).length !== n) { bad++; console.log("known", JSON.stringify(t), measure(t).length, "≠", n); }

const bits = ["a", "word ", " ", "\n", ".", ",", "é", "e\u0301", "ñ", "“", "”", "…", "—", "'", "日", "한", "ع", "😀", "👍🏽", "👨‍👩‍👧", "🇫🇷", "❤️", "❤", "©", "™", "☕", "1️⃣", "#", "@", "#tag ", "@you ", "http://", "https://", "x.com", "example.com", "https://example.com/a?b=c#d", "t.co/abc", "https://t.co/abcdef", "co.uk", "sub.site.io/path_(x)", "/", "?", "=", "&", "www.", "-", "_", "café.fr", "münchen.de", ".com", "node.js", "e.g.", "$TSLA", "(", ")", "4.5", "v1.2.app", "🏳️‍🌈", "🫠", "\u200d", "\ufe0f"];
let seed = 42; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const N = 20000; const seen = new Map();
for (let i = 0; i < N; i++) {
  const t = Array.from({ length: 1 + Math.floor(rnd() * 14) }, () => bits[Math.floor(rnd() * bits.length)]).join("");
  const a = measure(t).length, b = official.parseTweet(t).weightedLength;
  if (a !== b) { bad++; if (seen.size < 12) seen.set(t, [a, b]); }
}
for (const [t, r] of seen) console.log(JSON.stringify(t), "ours", r[0], "X", r[1]);
console.log(bad ? `${bad} differences in ${N}` : `ok: ${known.length} known cases and ${N} random texts agree with X`);
process.exit(bad ? 1 : 0);
