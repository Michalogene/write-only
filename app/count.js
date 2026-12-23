// Length the way X measures it: most characters weigh one, wide scripts and
// emoji weigh two, and any link weighs 23 however long it is.
import { LINK, ASCII_DOMAIN, TCO, NOT_BEFORE } from "./links.js";

export const LIMIT = 280, LONG = 25000;                                     // LONG: with X Premium
const LINK_WEIGHT = 23;

let EMOJI;
try {
  EMOJI = new RegExp("\\p{RGI_Emoji}|\\p{RGI_Emoji_Flag_Sequence}|[#*0-9]\\u20E3|[\\p{Emoji}--[#*0-9]](?:\\p{EMod}|\\uFE0F)", "gv");
} catch {
  const one = "\\p{Emoji}(?:\\p{EMod}|\\uFE0F)?";
  EMOJI = new RegExp(`\\p{RI}\\p{RI}|[#*0-9]\\uFE0F?\\u20E3|(?![#*0-9\\u00A9\\u00AE\\u2122])${one}(?:\\u200D${one})+|\\p{Emoji_Presentation}\\p{EMod}?|(?![#*0-9])\\p{Emoji}(?:\\uFE0F|\\p{EMod})`, "gu");
}

export function links(text) {
  const found = [];
  if (!text.includes(".")) return found;
  LINK.lastIndex = 0;
  let m;
  while ((m = LINK.exec(text))) {
    const before = m[2], url = m[3], protocol = m[4], domain = m[5], path = m[7];
    let end = LINK.lastIndex;
    const start = end - url.length;
    if ((protocol || "https://").length + url.length > 4096) continue;
    if (protocol) {
      const short = url.match(TCO);
      if (short) {
        if (short[1] && short[1].length > 40) continue;
        end = start + short[0].length;
      }
      found.push([start, end]);
      continue;
    }
    if (NOT_BEFORE.test(before)) continue;
    let last = null, from = 0;
    for (const [name] of domain.matchAll(ASCII_DOMAIN)) {
      const at = domain.indexOf(name, from);
      from = at + name.length;
      found.push((last = [start + at, start + from]));
    }
    if (last && path) last[1] = end;
  }
  return found;
}

const light = (c) => c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247);

function weigh(text, limit) {
  const jump = new Map();
  for (const m of text.matchAll(EMOJI)) jump.set(m.index, [m.index + m[0].length, 2]);
  for (const [a, b] of links(text)) jump.set(a, [b, LINK_WEIGHT]);
  let length = 0, cut = -1;
  for (let i = 0; i < text.length; ) {
    const special = jump.get(i), c = text.codePointAt(i);
    const next = special ? special[0] : i + (c > 0xffff ? 2 : 1);
    length += special ? special[1] : light(c) ? 1 : 2;
    if (length > limit && cut < 0) cut = i;
    i = next;
  }
  return { length, cut };
}

/** length: what X will say. cut: where the text stops fitting, or -1. */
export function measure(text, limit = LIMIT) {
  const clean = text.normalize();
  const r = weigh(clean, limit);
  if (r.cut >= 0 && clean !== text) {
    let lo = 0, hi = text.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (text.slice(0, mid).normalize().length < r.cut) lo = mid + 1; else hi = mid;
    }
    r.cut = lo;
  }
  return r;
}
