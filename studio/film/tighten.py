"""The launch cut: the filmed pictures and the finished sound, closer together. Nothing is filmed or composed again.
   python studio/film/tighten.py out.mp4"""
import subprocess, sys, numpy as np
from scipy.io import wavfile
from scipy.ndimage import affine_transform
D, W, H, FPS = "studio/renders/film/", 1920, 1080, 30
# ---- picture: ("keep", from, to) or ("run", from, to, frames), in frames of the long film
CUT = [("keep", 0, 123), ("run", 123, 158, 20), ("keep", 158, 172), ("keep", 194, 218), ("keep", 222, 243), ("run", 243, 339, 46), ("keep", 339, 400), ("melt", 428, 434),
       ("run", 434, 472, 18), ("keep", 472, 498), ("run", 498, 534, 28), ("keep", 534, 549), ("run", 549, 568, 9), ("keep", 568, 666)]
out, where = [], []                                       # each frame: what it is made of, and its moment in the long film
for kind, a, b, *n in CUT:
    if kind == "keep": out += [[(f, 1.)] for f in range(a, b)]; where += list(range(a, b))
    elif kind == "melt":
        k = b - a
        for i in range(k): m = (i + 1) / (k + 1); out[i - k] = [(f, w * (1 - m)) for f, w in out[i - k]] + [(a + i, m)]
        where[-k // 2:] = range(b - k // 2, b)
    else:
        n = n[0]; g = np.linspace(0, 1, 2001); v = np.minimum(1, np.minimum(g, 1 - g) / .22); v = v * v * (3 - 2 * v); S = np.cumsum(v) / v.sum()
        p = a + np.arange(n + 1) + (b - a - n) * np.interp(np.arange(n + 1) / n, g, S); p[0], p[-1] = a, b
        for i in range(n):                                # the shutter stays open for all of what is skipped
            fs = range(int(p[i]), int(np.ceil(p[i + 1] - 1e-6))); w = [min(p[i + 1], f + 1) - max(p[i], f) for f in fs]; out.append([(f, q / sum(w)) for f, q in zip(fs, w)]); where.append(p[i])
N = len(out); print("frames", N, "seconds", round(N / FPS, 3))
at = lambda t: int(np.argmin(np.abs(np.array(where) - t * FPS))) / FPS
# ---- sound: the same cuts, each where nothing is being struck. (moment in the long film, seconds left out, seconds of crossfade)
SPLICE = [(4.60, 15, .20), (5.72, 22, .10), (7.32, 4, .06), (8.45, 50, .30), (13.20, 34, .40), (14.78, 20, .30), (17.20, 8, .20), (18.52, 10, .14)]
assert 666 - sum(s[1] for s in SPLICE) == N, (666 - sum(s[1] for s in SPLICE), N)
sr, y = wavfile.read(D + "sound.wav"); y = y.astype(float) / 32768; n = round(N / FPS * sr); mix = np.zeros((n, 2)); gone = 0; begin, fin = 0, 0.
for t, f, x in SPLICE + [(None, 0, 0)]:
    end = n if t is None else round((t - gone / FPS + x / 2) * sr); i = np.arange(begin, end); piece = y[i + round(gone / FPS * sr)].copy()
    if fin: k = round(fin * sr); piece[:k] *= np.sin(np.linspace(0, np.pi / 2, k))[:, None]
    if t is not None: k = round(x * sr); piece[-k:] *= np.cos(np.linspace(0, np.pi / 2, k))[:, None]; begin = end - k; fin = x; 
    mix[i[0]:i[0] + len(i)] += piece; gone += f
wavfile.write(D + "short.wav", sr, (np.clip(mix, -.89, .89) * 32767).astype(np.int16))
def heard(t): return t - sum(f for s, f, _ in SPLICE if s < t) / FPS
for name, t in dict(post=5.30, open=5.52, click=6.98, shut=7.12, page=7.42, latch=7.82, light=11.40, told=11.95, window=15.73, say=16.15, lamp_off=18.15, title=18.95, typing=20.78, lamp_on=22.08).items(): print(f"{name:9s} seen {at(t):6.2f}  heard {heard(t):6.2f}")
# ---- the last caption is left out: that strip of sky and roofs comes from 20 frames earlier, at the scale the lens had by then
q5 = lambda k: (lambda k: k ** 3 * (k * (k * 6 - 15) + 10))(np.clip(k, 0, 1))
zoom = lambda f: 1 + .92 * q5((f / FPS - 10.15) / 2.35) * (1 + .035 * (f / FPS - 11.40))
X0, X1, Y0, Y1 = 90, 900, 456, 600; mask = np.ones((Y1 - Y0, X1 - X0)); r = np.linspace(0, 1, 18); mask[:18] *= r[:, None]; mask[-18:] *= r[::-1, None]; mask[:, :18] *= r; mask[:, -18:] *= r[::-1]
LIN = (np.arange(256) / 255.) ** 2.2; LIN = LIN.astype(np.float32); held = {}
def whole(f): return held[f]
def picture(f):
    im = whole(f)
    if not 387 <= f < 400: return im
    im = im.copy(); s = whole(f - 20); k = zoom(f) / zoom(f - 20); off = [(Y0 - 420) / k + 420, (X0 - 1235) / k + 1235]
    for c in range(3): w = affine_transform(s[..., c].astype(np.float32), [1 / k, 1 / k], off, output_shape=mask.shape, order=1); im[Y0:Y1, X0:X1, c] = np.rint(im[Y0:Y1, X0:X1, c] * (1 - mask) + w * mask).astype(np.uint8)
    return im
src = subprocess.Popen(["ffmpeg", "-v", "error", *sum((["-i", D + i] for i in ("picture.mp4", "s1.mp4", "s2.mp4", "s3.mp4")), []), "-filter_complex",
    "[0:v]split[p][q];[p]trim=end_frame=225,setpts=PTS-STARTPTS[a];[q]trim=start_frame=480:end_frame=560,setpts=PTS-STARTPTS[c];[a][1:v][2:v][c][3:v]concat=n=5:v=1:a=0,scale=in_color_matrix=bt709:in_range=tv:out_range=pc,format=rgb24[v]",
    "-map", "[v]", "-f", "rawvideo", "-"], stdout=subprocess.PIPE)
dst = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", "30", "-i", "-", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv444p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "6", D + "short.mp4"], stdin=subprocess.PIPE)
last = -1
for parts in out:
    while last < max(f for f, _ in parts): last += 1; held[last] = np.frombuffer(src.stdout.read(W * H * 3), np.uint8).reshape(H, W, 3); held.pop(last - 64, None)
    im = picture(parts[0][0]) if len(parts) == 1 else np.rint(255 * np.power(sum(LIN[picture(f)] * np.float32(w) for f, w in parts), 1 / 2.2)).clip(0, 255).astype(np.uint8)
    dst.stdin.write(im.tobytes())
dst.stdin.close(); dst.wait(); src.kill()
rate = int(14.1e6 * 8 / (N / FPS) - 256e3 - 12e3); com = ["-c:v", "libx264", "-preset", "slow", "-b:v", str(rate), "-maxrate", "14M", "-bufsize", "20M", "-profile:v", "high", "-pix_fmt", "yuv420p", "-aq-mode", "3", "-g", "60", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-passlogfile", D + "pass"]
subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", D + "short.mp4", *com, "-pass", "1", "-an", "-f", "null", "-"], check=True)
subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", D + "short.mp4", "-i", D + "short.wav", *com, "-pass", "2", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", sys.argv[1]], check=True)
