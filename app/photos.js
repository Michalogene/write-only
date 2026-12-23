// The photo clipped to a page. Too heavy for the drawer the words live in, so it has
// its own in the same browser. The words only carry its name.
const DAY = 864e5, EDGE = 4096, HEAVY = 5e6;                                  // what X takes: 4096 a side, 5 MB
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif", "image/bmp"];

let opening;
const open = () => (opening ||= new Promise((yes, no) => {
  const r = indexedDB.open("write-only-photos", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("photos");
  r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error);
}).catch((e) => { opening = null; throw e; }));
const ask = async (mode, what) => {
  const t = (await open()).transaction("photos", mode), r = what(t.objectStore("photos"));
  return new Promise((yes, no) => { t.oncomplete = () => yes(r.result); t.onerror = t.onabort = () => no(t.error); });
};

const encode = (canvas, type, q) => new Promise((yes, no) => canvas.toBlob((b) => (b ? yes(b) : no(new Error("no picture"))), type, q));
function draw(image, edge, paper) {
  const k = Math.min(1, edge / Math.max(image.width, image.height)), c = document.createElement("canvas"), x = c.getContext("2d");
  c.width = Math.max(1, Math.round(image.width * k)); c.height = Math.max(1, Math.round(image.height * k));
  if (paper) { x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); }
  x.imageSmoothingQuality = "high"; x.drawImage(image, 0, 0, c.width, c.height); return c;
}

export const isPhoto = (f) => TYPES.includes(f?.type);

/** Put a file away, redrawn: no larger than X takes, and without the place and time a camera writes in it. */
export async function add(file) {
  const image = await createImageBitmap(file); let blob;
  try {
    if (file.type !== "image/jpeg") blob = await encode(draw(image, EDGE), "image/png");     // a screenshot stays sharp, if it can
    for (let edge = EDGE; !blob || blob.size > HEAVY; edge *= .8) blob = await encode(draw(image, edge, true), "image/jpeg", .9);
  } finally { image.close(); }
  const name = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  await ask("readwrite", (s) => s.put(blob, name));
  return name;
}
export const get = (name) => ask("readonly", (s) => s.get(name)).then((b) => b || null);

/** The clipboard only takes PNG, which is heavy for a photograph: smaller, until X would have it. */
export async function forClipboard(blob) {
  if (blob.type === "image/png") return blob;
  const image = await createImageBitmap(blob); let png;
  try { for (let edge = 2048; !png || png.size > HEAVY; edge *= .8) png = await encode(draw(image, edge), "image/png"); } finally { image.close(); }
  return png;
}

/** Forget the photos no page holds any more. The latest are spared: Undo may want them, or another tab. */
export async function sweep(held) {
  const names = await ask("readonly", (s) => s.getAllKeys()), old = names.filter((n) => !held.has(n) && !(Date.now() - parseInt(n.slice(0, -5), 36) < DAY));
  if (old.length) await ask("readwrite", (s) => { for (const n of old) s.delete(n); return {}; });
}
