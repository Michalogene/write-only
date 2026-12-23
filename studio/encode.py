"""
EXR plates -> small WebP files in assets/room.

Light is stored as v = (x / (1 + x)) ^ (1 / 2.2), so highlights far above white
survive in 8 bits and the page can undo it, add the lights up, and expose the sum.

  python studio/encode.py studio/renders assets/room
"""
import sys, os, json, numpy as np, OpenEXR
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageFilter

SRC, DST = sys.argv[1:3]; Q = int(sys.argv[3]) if len(sys.argv) > 3 else 88
os.makedirs(DST, exist_ok=True)

def load(n):
    c = OpenEXR.File(os.path.join(SRC, n + ".exr")).channels()
    return (c["RGBA"].pixels if "RGBA" in c else np.dstack([c[k].pixels for k in "RGBA"])).astype(np.float32)

def code(x):
    x = np.maximum(x, 0); return (x / (1 + x)) ** (1 / 2.2)

def u8(x): return Image.fromarray((np.clip(x, 0, 1) * 255 + .5).astype("uint8"))

def straight(a):
    """Un-premultiply, and bleed colour past the edges so filtering never finds a halo."""
    rgb, al = a[..., :3], a[..., 3:4]
    out = code(rgb / np.maximum(al, 1e-3)) * (al > .02); w = (al[..., 0] > .02).astype(np.float32)
    im = [u8(out[..., i]) for i in range(3)]; m = u8(w); fill, fw = 0, 0
    for r in (2, 6, 20):
        bw = np.asarray(m.filter(ImageFilter.GaussianBlur(r)), np.float32) / 255
        bc = np.dstack([np.asarray(i.filter(ImageFilter.GaussianBlur(r)), np.float32) / 255 for i in im])
        k = np.where(bw > .02, 1.0, 0.0) * (1 if r == 2 else np.where(np.asarray(fw) > 0, 0, 1))
        fill = fill + (bc / np.maximum(bw, .02)[..., None]) * k[..., None]; fw = np.asarray(fw) + k
    return np.where(w[..., None] > 0, out, fill), al[..., 0]

def save(im, name, q, **k):
    p = os.path.join(DST, name + ".webp"); im.save(p, quality=q, method=6, **k); return name, os.path.getsize(p) // 1024

def rgba(rgb, a): return Image.merge("RGBA", [*u8(rgb).split(), u8(a)])

def keys(L, light):                                  # one above the other: the even rows down, the odd ones, all
    return save(u8(code(np.vstack([load(f"{L}_keys{i}_{light}")[..., :3] for i in (0, 1, 2)]))), f"{L}-keys-{light}", Q - 4)

def job(L, what, light, geo):
    a = load(f"{L}_{what}_{light}"); H, W = a.shape[:2]; n = f"{L}-{what}-{light}"
    if what == "room":
        rgb, al = straight(a); return save(rgba(rgb, al), n, Q, exact=True)
    ys, xs = np.where(a[..., 3] > .01); pad = 24 if what == "cat" else 2
    x0, x1, y0, y1 = max(0, xs.min() - pad), min(W, xs.max() + pad), max(0, ys.min() - pad), min(H, ys.max() + pad)
    geo["boxes"][what] = [x0 / W, y0 / H, x1 / W, y1 / H]
    rgb, al = straight(a[y0:y1, x0:x1]); im = rgba(rgb, al)
    if what == "paper": im = im.resize((im.width * 2 // 3, im.height * 2 // 3), Image.LANCZOS)
    return save(im, n, Q, exact=True)

def halo(a, *rings):                                 # wet air: whatever is lit carries a little of it around
    im = [Image.fromarray(a[..., i]) for i in range(3)]; W, H = im[0].size
    soft = lambda i, r: np.asarray(i.resize((max(1, W // r), max(1, H // r)), Image.BOX).resize((W, H), Image.BICUBIC))
    return sum(k * np.dstack([soft(i, r) for i in im]) for r, k in rings)

def sash(L, light, geo):
    """The two leaves, and under them the latch on its own: it turns before they move."""
    a, b = load(f"{L}_sash_{light}"), load(f"{L}_latch_{light}"); H, W = a.shape[:2]
    ys, xs = np.where(a[..., 3] > .01); x0, x1, y1 = max(0, xs.min() - 3), min(W, xs.max() + 4), min(H, ys.max() + 4)
    px, py = geo["window"]["latch"]; r = round(geo["window"]["arm"] * 1.15 / geo["view"][0] * W); cx, cy = round(px * W), round(py * H)      # a square around its pin
    h = y1 + 2 * r + 4; out = np.zeros((h, x1 - x0, 4), np.float32); out[:y1] = a[:y1, x0:x1]; out[y1+4:, :2*r] = b[cy-r:cy+r, cx-r:cx+r]
    geo["boxes"]["sash"] = [x0 / W, 0, x1 / W, y1 / H]; geo["window"]["leaf"] = y1 / h; geo["window"]["arms"] = [0, (y1 + 4) / h, 2 * r / (x1 - x0), 1]; geo["window"]["pin"] = [cx / W, cy / H, r / W, r / H]
    rgb, al = straight(out); im = rgba(rgb, al); return save(im, f"{L}-sash-{light}", Q - 4, exact=True)

def depth(L):                                         # 1 / metres, 0 where there is nothing
    a = load(f"{L}_depth"); d = np.where(a[..., 3] > .5, a[..., 0], 0); H, W = d.shape; k = 2 if L == "wide" else 1
    im = u8(d[::k, ::k] / 2); return save(Image.merge("RGB", [im] * 3), f"{L}-depth", 90)

def city(L, layer, sky):
    a = load(f"{L}_{layer}_{sky}"); n = f"{L}-{layer}-{sky}"
    if sky == "thirty": a = a[..., :3]; a = a + halo(a, (6, .16), (20, .10), (60, .07)); return save(u8(code(a)), n, Q - 6)
    if layer == "back": return save(u8(code(a[..., :3])), n, Q - 8)
    rgb, al = straight(a); return save(rgba(rgb, al), n, Q - (4 if layer == "hero" else 12), exact=True)

OUTJS = os.path.join(DST, "../../app/geometry.js") if len(sys.argv) < 5 else sys.argv[4]
GEO = {}                                             # what wasn't rendered this time stays as it was
if os.path.exists(OUTJS): GEO = json.loads(open(OUTJS, encoding="utf8").read().split("GEO = ", 1)[1].rstrip().rstrip(";"))
has = lambda n: os.path.exists(os.path.join(SRC, n + ".exr"))
TOWN = [(l, k) for l in ("back", "mid", "hero", "front") for k in ("night", "snow", "morning")] + [("hero", "thirty")]
for L in ("wide", "tall"):
    if has(f"{L}_hero_night"):
        with ThreadPoolExecutor(5) as ex:
            for f in [ex.submit(city, L, *t) for t in TOWN if has(f"{L}_{t[0]}_{t[1]}")]: print("%-22s %4d KB" % f.result())
        if L in GEO:
            new = json.load(open(os.path.join(SRC, L + ".json"))); GEO[L].pop("margin", None)
            for k in ("city", "near", "thirty"): GEO[L][k] = json.loads(json.dumps(new[k]), parse_float=lambda v: round(float(v), 5))
    if not has(f"{L}_room_lamp") and not has(f"{L}_sash_lamp") and not has(f"{L}_keys0_lamp"): continue
    geo = json.load(open(os.path.join(SRC, L + ".json"))); old = GEO.get(L, {}); geo = {**old, **geo, "boxes": {**old.get("boxes", {}), **geo["boxes"]}}
    todo = [(w, l) for w in ("room", "cat", "paper") for l in ("lamp", "night", "morning") if os.path.exists(os.path.join(SRC, f"{L}_{w}_{l}.exr"))]
    with ThreadPoolExecutor(6) as ex:
        a = [ex.submit(job, L, w, l, geo) for w, l in todo] + [ex.submit(keys, L, l) for l in ("lamp", "night", "morning") if has(f"{L}_keys0_{l}")] + [ex.submit(sash, L, l, geo) for l in ("lamp", "night", "morning") if has(f"{L}_sash_{l}")] + ([ex.submit(depth, L)] if has(f"{L}_depth") else [])
        for f in a: print("%-22s %4d KB" % f.result())
    GEO[L] = json.loads(json.dumps(geo, default=float), parse_float=lambda v: round(float(v), 5))
if os.path.exists(os.path.join(SRC, "front.json")):      # the building, dark and lit, already exposed
    f = json.load(open(os.path.join(SRC, "front.json"))); GEO["front"] = json.loads(json.dumps(f), parse_float=lambda v: round(float(v), 5))
    def film(x):
        x = np.maximum(x, 0); f = lambda v: np.clip((v * (2.51 * v + .03)) / (v * (2.43 * v + .59) + .14), 0, 1); pk = x.max(-1, keepdims=True) + 1e-5
        return (f(x) * .5 + x / pk * f(pk) * .5) ** (1 / 2.2)
    base = load("front_hero_night")[..., :3]; t = load("front_hero_thirty")[..., :3]
    print(*save(u8(film(base)), "front-dark", 86)); print(*save(u8(film(base + t * .9 + halo(t, (6, .20), (22, .12)))), "front-lit", 86))
with open(OUTJS, "w", encoding="utf8", newline="\n") as f:
    f.write("// Where everything is, as fractions of each painting. Written by studio/encode.py\nexport const GEO = " + json.dumps(GEO, separators=(",", ":")) + ";\n")
