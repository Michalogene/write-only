"""Quick look at EXR plates: python studio/view.py out.png a.exr[*gain] b.exr ..."""
import sys, numpy as np, OpenEXR
from PIL import Image
def load(p):
    c = OpenEXR.File(p).channels()
    a = c["RGBA"].pixels if "RGBA" in c else np.dstack([c[k].pixels for k in "RGBA"])
    return a.astype(np.float32)
tot = None
for s in sys.argv[2:]:
    p, _, g = s.partition("*"); a = load(p); a[..., :3] *= float(g or 1)
    tot = a if tot is None else np.dstack([tot[..., :3] + a[..., :3], np.maximum(tot[..., 3], a[..., 3])])
bg = np.array([.012, .02, .034]); x = tot[..., :3] + (1 - tot[..., 3:4]) * bg
x = np.clip((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0, 1) ** (1 / 2.2)
Image.fromarray((x * 255).astype("uint8")).save(sys.argv[1])
