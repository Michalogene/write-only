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

def job(L, what, light, geo):
    a = load(f"{L}_{what}_{light}"); H, W = a.shape[:2]; n = f"{L}-{what}-{light}"
    if what == "room":
        rgb, al = straight(a); return save(rgba(rgb, al), n, Q, exact=True)
    if what == "keys": return save(u8(code(a[..., :3])), n, Q - 4)
    ys, xs = np.where(a[..., 3] > .01); pad = 24 if what == "cat" else 2
    x0, x1, y0, y1 = max(0, xs.min() - pad), min(W, xs.max() + pad), max(0, ys.min() - pad), min(H, ys.max() + pad)
    geo["boxes"][what] = [x0 / W, y0 / H, x1 / W, y1 / H]
    rgb, al = straight(a[y0:y1, x0:x1]); im = rgba(rgb, al)
    if what == "paper": im = im.resize((im.width * 2 // 3, im.height * 2 // 3), Image.LANCZOS)
    return save(im, n, Q, exact=True)

def street(L, what):
    a = load(f"{L}_street_{what}")[..., :3]
    if what == "windows":                            # wet air: every lit window carries a little halo
        im = [Image.fromarray(a[..., i]) for i in range(3)]; W, H = im[0].size
        def soft(i, r): return np.asarray(i.resize((max(1, W // r), max(1, H // r)), Image.BOX).resize((W, H), Image.BICUBIC))
        for r, k in ((6, .16), (20, .10), (60, .07)): a = a + k * np.dstack([soft(i, r) for i in im])
    return save(u8(code(a)), f"{L}-street-{what}", Q - 8)

GEO = {}
for L in ("wide", "tall"):
    geo = json.load(open(os.path.join(SRC, L + ".json"))); geo["boxes"] = {}
    todo = [(w, l) for w in ("room", "cat", "paper", "keys") for l in ("lamp", "night", "morning") if os.path.exists(os.path.join(SRC, f"{L}_{w}_{l}.exr"))]
    with ThreadPoolExecutor(6) as ex:
        a = [ex.submit(job, L, w, l, geo) for w, l in todo] + [ex.submit(street, L, w) for w in ("night", "snow", "windows", "thirty", "morning")]
        for f in a: print("%-22s %4d KB" % f.result())
    GEO[L] = json.loads(json.dumps(geo, default=float), parse_float=lambda v: round(float(v), 5))
if os.path.exists(os.path.join(SRC, "front.json")):      # the building, dark and lit, already exposed
    f = json.load(open(os.path.join(SRC, "front.json"))); GEO["front"] = json.loads(json.dumps(f), parse_float=lambda v: round(float(v), 5))
    def film(x):
        x = np.maximum(x, 0); f = lambda v: np.clip((v * (2.51 * v + .03)) / (v * (2.43 * v + .59) + .14), 0, 1); pk = x.max(-1, keepdims=True) + 1e-5
        return (f(x) * .5 + x / pk * f(pk) * .5) ** (1 / 2.2)
    base = load("front_street_night")[..., :3]; t = load("front_street_thirty")[..., :3]; c = load("front_street_windows")[..., :3]
    ch = [Image.fromarray(t[..., i]) for i in range(3)]; W, H = ch[0].size
    halo = sum(k * np.dstack([np.asarray(i.resize((W // r, H // r), Image.BOX).resize((W, H), Image.BICUBIC)) for i in ch]) for r, k in ((6, .20), (22, .12)))
    print(*save(u8(film(base + c)), "front-dark", 86)); print(*save(u8(film(base + c + t * .62 + halo * .8)), "front-lit", 86))
with open(os.path.join(DST, "../../app/geometry.js") if len(sys.argv) < 5 else sys.argv[4], "w", encoding="utf8", newline="\n") as f:
    f.write("// Where everything is, as fractions of each painting. Written by studio/encode.py\nexport const GEO = " + json.dumps(GEO, separators=(",", ":")) + ";\n")
