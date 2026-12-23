"""The sound of the film. Nothing is recorded and nothing is borrowed: every drop, key and note is worked out here.
   python studio/film/sound.py studio/renders/film/cues.json out.wav
The track is a ring: whatever rings past the end is heard at the beginning, so the loop has no seam."""
import sys, json, numpy as np
from scipy.signal import butter, sosfilt, lfilter
from scipy.io import wavfile
C = json.load(open(sys.argv[1])); T, KEYS, SR = C["T"], C["KEYS"], 48000; N = round(C["LONG"] * SR); R = np.random.default_rng(30)
time = np.arange(N) / SR
db = lambda d: 10 ** (d / 20)
def ss(a, b, t=time): k = np.clip((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k)
def add(bus, at, s, g=1., pan=0.):
    s = np.asarray(s, float) * g; i = (round(at * SR) + np.arange(len(s))) % N; a = (pan + 1) * np.pi / 4
    if s.ndim == 1: s = np.stack([s * np.cos(a), s * np.sin(a)], 1) * 1.2
    np.add.at(bus, i, s)
def bus(): return np.zeros((N, 2))
F = np.fft.rfftfreq(N, 1 / SR)
def ring(shape, seed):                                   # noise with a given colour that joins up with itself
    r = np.random.default_rng(seed); out = []
    for _ in range(2):
        z = shape * np.exp(2j * np.pi * r.random(len(F))) * r.rayleigh(1, len(F)); y = np.fft.irfft(z, N); out.append(y / y.std())
    return np.stack(out, 1)
def drift(seed, k=5, depth=1.):                          # slow, and the same at both ends
    r = np.random.default_rng(seed); return 1 + depth * sum(r.normal() / (1 + i) * np.sin(2 * np.pi * (i + 1) * time / C["LONG"] + r.random() * 6.3) for i in range(k)) / 2
def filt(x, f, kind="low", o=2): return sosfilt(butter(o, f, kind, fs=SR, output="sos"), x, axis=0)
def tone_curve(x, f): X = np.fft.rfft(x, axis=0); return np.fft.irfft(X * f(F)[:, None], N, axis=0)
lp = lambda c, o=2: (lambda f: 1 / np.sqrt(1 + (f / c) ** (2 * o)))
hp = lambda c, o=2: (lambda f: 1 / np.sqrt(1 + (c / np.maximum(f, 1)) ** (2 * o)))
def burst(ms, f, bw, dec): n = int(ms / 1000 * SR); x = R.normal(size=n); x = filt(x, [max(40, f / bw), min(22000, f * bw)], "band", 1); return x * np.exp(-np.arange(n) / SR / dec)
def modes(ms, fs, amps, decs, chirp=0.):
    t = np.arange(int(ms / 1000 * SR)) / SR; y = 0
    for f, a, d in zip(fs, amps, decs): y = y + a * np.exp(-t / d) * np.sin(2 * np.pi * f * (t - chirp * np.exp(-t / .012) * .012) + R.random() * .6)
    return y * np.minimum(1, t / .0004)
def pad(*xs): n = max(map(len, xs)); return sum(np.pad(x, (0, n - len(x))) for x in xs)
def hall(sec, dark, seed, early=(), pre=.0):
    r = np.random.default_rng(seed); n = int(sec * 1.6 * SR); t = np.arange(n) / SR; y = r.normal(size=(n, 2)) * np.exp(-6.9 * t / sec)[:, None]
    lo = filt(y, dark, "low", 1); y = lo * .8 + filt(y, 2500, "low", 1) * np.exp(-t / (sec * .16))[:, None] * .5; y *= np.minimum(1, t / .006)[:, None]; y /= np.sqrt((y ** 2).sum(0)).mean()
    for d, g, p in early: i = int(d * SR); y[i, 0] += g * (1 - p) / 2; y[i, 1] += g * (1 + p) / 2
    return np.roll(np.pad(y, ((0, max(0, N - n)), (0, 0)))[:N], int(pre * SR), 0)
def through(x, ir): return np.fft.irfft(np.fft.rfft(x, axis=0) * np.fft.rfft(ir, axis=0), N, axis=0)

# ---- how far the window is open, as the picture has it
q5 = lambda k: (lambda k: k * k * k * (k * (k * 6 - 15) + 10))(np.clip(k, 0, 1))
way = np.where(time < T["back"], (time - T["leave"]) / (T["there"] - T["leave"]), 1 - (time - T["back"]) / (T["home"] - T["back"])); way = np.clip(way, 0, 1)
ajar = q5((way - .07) / .40); far = q5((way - .42) / .4)

# ---- the rain
sheet = ring(1 / np.maximum(F, 200) ** .42 * hp(350, 1)(F) * lp(9000, 1)(F), 1)             # the whole street of it
low = ring(1 / np.maximum(F, 30) ** .9 * hp(45)(F) * lp(420)(F), 2)                             # and the town underneath
drops, glass = bus(), bus()
for _ in range(int(C["LONG"] * 150)):                                                           # on stone and roofs
    a = R.pareto(2.6) * .10; f = R.uniform(1500, 6500); add(drops, R.random() * C["LONG"], burst(14, f, 1.5, R.uniform(.0012, .004)), min(a, .8), R.uniform(-1, 1))
for _ in range(int(C["LONG"] * 17)):                                                            # on the pane, near
    a = min(.8, R.pareto(2.2) * .13); f = R.uniform(900, 2900); p = R.uniform(-.9, .9)
    add(glass, R.random() * C["LONG"], pad(burst(12, f * 1.6, 1.4, .0014), modes(40, [f, f * 2.31], [.5, .2], [R.uniform(.004, .011), .004])), a, p)
for _ in range(int(C["LONG"] * 1.7)):                                                           # the gutter: a bubble closing
    f = R.uniform(520, 1250); t = np.arange(int(.07 * SR)) / SR; add(glass, R.random() * C["LONG"], np.sin(2 * np.pi * (f * t + f * 5.5 * t * t)) * np.exp(-t / .013) * np.minimum(1, t / .001), R.uniform(.03, .10), R.uniform(-.8, .8))
wet = sheet * drift(3, 5, .10)[:, None] * .5 + tone_curve(drops, hp(700)) * .55
inside = tone_curve(wet, lambda f: lp(1500, 1)(f) * lp(7000)(f)) * .50 + low * .12 + glass * .42
outside = tone_curve(wet, lambda f: hp(160, 1)(f)) * .80 + low * .22
rain = inside * (1 - .8 * ajar)[:, None] * db(-27) + outside * (ajar * (1 - .25 * far))[:, None] * db(-22.5)

# ---- the room itself: air, and a lamp that hums so faintly you only notice when it stops
hum = sum(a * np.sin(2 * np.pi * round(f * C["LONG"]) / C["LONG"] * time) for f, a in ((100, 1), (200, .35), (300, .22), (500, .07)))
lamp = 1 - ss(T["off"], T["off"] + .02) + ss(T["on"], T["on"] + .05); shut = 1 - .9 * ajar
air = (ring(1 / np.maximum(F, 40) ** 1.1 * lp(700)(F), 4) * db(-50) + (hum * db(-54) * lamp)[:, None]) * shut[:, None]

# ---- the machine
dry, near = bus(), bus()
def key(ch, hard=1.):
    w = R.uniform(.94, 1.06); soft = ch == " "
    bed = pad(modes(150, [104 * w, 171 * w, 246 * w], [1.0, .55, .32], [.030, .022, .016]), burst(40, 330, 1.8, .010) * .9)
    slug = pad(burst(9, 4200, 2.0, .0011) * 1.5, modes(110, np.array([1430, 2060, 2890, 4170, 5630, 7720]) * w * R.uniform(.985, 1.015, 6), np.array([.34, .42, .36, .25, .16, .08]) * R.uniform(.6, 1.3, 6), [.020, .016, .013, .009, .006, .004]))
    frame = modes(220, np.array([392, 611, 873]) * w, [.20, .15, .10], [.045, .034, .026])
    up = pad(burst(8, 2300, 1.7, .0016) * .5, modes(60, [760 * w, 1720 * w], [.16, .12], [.012, .009])); up = np.concatenate([np.zeros(int(R.uniform(.062, .080) * SR)), up])
    lead = np.concatenate([burst(5, 1500, 1.6, .0012) * .22, np.zeros(int(.010 * SR))])
    hit = pad(bed * (.85 if soft else .46), slug * (.34 if soft else 1.35), frame * (.7 if soft else .48)); return pad(np.concatenate([lead, hit]), np.concatenate([np.zeros(len(lead)), up * .8])) * hard, len(lead) / SR
def tick(g=1., f=3100): return pad(burst(6, f, 1.5, .0010), modes(45, [f * .62, f * 1.37], [.30, .18], [.008, .005])) * g
where = {k: i for r in ("QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM") for i, k in enumerate(r)}
for k in KEYS:
    ch = k["ch"]
    if ch == "\n":                                                                             # the lever: two teeth, and the sheet comes up
        add(near, k["t"] - .012, key(" ", 1.)[0], .55, .1)
        for i, d in enumerate((.012, .040, .071)): add(near, k["t"] + d, tick(1, 2500 + 240 * i), .30, -.25)
        add(near, k["t"] + .01, burst(110, 3200, 1.8, .035) * np.hanning(int(.11 * SR)), .20, 0); continue
    s, early = key(ch, R.uniform(.80, 1.08) * (1.15 if ch.isupper() or ch == "?" else 1)); add(near, k["t"] - early, s, .62, (where.get(ch.upper(), 5) - 4.5) * .045)

# ---- Post. The one that counts
t = np.arange(int(.9 * SR)) / SR
thud = np.sin(2 * np.pi * (52 * t + 46 * .030 * (1 - np.exp(-t / .030)))) * np.exp(-t / .17) * np.minimum(1, t / .002)
add(near, T["post"] - .004, pad(thud * .62, burst(70, 420, 2, .016) * 1.5, burst(9, 3000, 2, .0018) * 2.6, modes(420, [147, 233, 388, 652, 1190], [.5, .44, .40, .30, .20], [.10, .08, .06, .04, .02])), .95)
add(near, T["post"] + .14, pad(burst(12, 1700, 1.8, .003), modes(160, [310, 812, 1540], [.2, .14, .09], [.03, .02, .012])), .26, .12)
# the window that opens, and the click in it
add(near, T["open"], burst(150, 1100, 1.8, .05) * np.hanning(int(.15 * SR)), .10); add(near, T["shut"], burst(120, 800, 1.8, .04) * np.hanning(int(.12 * SR)), .10)
for d, g, f in ((0, 1, 2700), (.092, .62, 3500)): add(near, T["click"] + d, pad(burst(5, f, 1.35, .0008) * 1.1, modes(28, [f * .8, f * 1.9, 540], [.35, .16, .2], [.004, .002, .006])), .42 * g, .22)

# ---- the page goes
for i in range(17): add(near, T["pull"] + .27 * (i / 16) ** .72, tick(1, 2300 + 95 * i), .34 * (.6 + .4 * i / 16), -.15 + .02 * i)
n = int(.62 * SR); u = np.arange(n) / n; whoosh = sum(filt(R.normal(size=n), [f, f * 1.9], "band", 1) * np.exp(-((u - c) / .13) ** 2) for f, c in ((700, .22), (1300, .32), (2300, .42), (3600, .50))); add(near, T["pull"] - .02, whoosh, .22)
n = int(3.3 * SR); u = np.arange(n) / SR; flap = np.zeros(n); beat = .30                                      # paper, in wind
while beat < 3.0:
    m = int(R.uniform(.045, .085) * SR); i = int(beat * SR); s = filt(R.normal(size=m), [R.uniform(500, 1100), R.uniform(3200, 6000)], "band", 1) * np.hanning(m) ** 1.5; flap[i:i + m] += s[:len(flap[i:i + m])] * R.uniform(.5, 1); beat += R.uniform(.075, .15) * (1 + .22 * beat)
pan = np.interp(u, [0, 1.2, 2.4, 3.3], [0, -.1, .15, .25]); flap *= np.interp(u, [0, .3, .9, 1.7, 3.0], [0, .9, 1, .38, 0]); a = (pan + 1) * np.pi / 4; add(near, T["pull"] + .1, np.stack([flap * np.cos(a), flap * np.sin(a)], 1), .30)
# the latch, the hinges, the night coming in
L0 = T["leave"] + .10
add(near, L0, pad(burst(16, 1500, 1.7, .004), modes(170, [486, 1180, 2140], [.3, .25, .14], [.03, .02, .012])), .42, .02); add(near, L0 + .20, pad(burst(60, 260, 1.9, .018) * 1.4, modes(260, [96, 163, 420], [.8, .5, .2], [.06, .045, .03])), .60, .02)
n = int(1.9 * SR); u = np.arange(n) / n; gust = np.stack([filt(R.normal(size=n), 700, "low", 1) + .35 * filt(R.normal(size=n), [900, 2600], "band", 1) for _ in range(2)], 1) * (np.sin(np.pi * np.clip(u, 0, 1) ** .62) ** 2)[:, None]; add(near, L0 + .28, gust, .50)
n = int(1.5 * SR); u = np.arange(n) / n; add(near, T["back"] + .05, np.stack([filt(R.normal(size=n), 800, "low", 1) for _ in range(2)], 1) * (np.sin(np.pi * u ** 1.5) ** 2)[:, None], .40)
S0 = T["home"] - .22; add(near, S0, pad(burst(70, 230, 1.9, .020) * 1.5, modes(300, [88, 151, 402], [.9, .5, .2], [.07, .05, .03])), .62, 0); add(near, S0 + .12, pad(burst(14, 1500, 1.7, .003), modes(140, [486, 1180], [.3, .22], [.03, .02])), .30, .02)
for i in range(3): add(near, T["home"] - .02 + i * .045, tick(1, 2500 + 200 * i), .22, -.2)

# ---- the lamp
def switch(g): return pad(pad(burst(9, 2600, 1.6, .0016), modes(80, [690, 1540, 3150], [.42, .34, .2], [.014, .010, .006])), np.concatenate([np.zeros(int(.052 * SR)), pad(burst(8, 1900, 1.6, .0018), modes(70, [540, 1320], [.3, .2], [.012, .008])) * .55])) * g
add(near, T["off"] - .052, switch(1), .85, -.5); add(near, T["on"] - .052, switch(1), .85, -.5)

# ---- ten notes on a piano with felt on it
def note(m, vel=.5, long=5.):
    f0 = 440 * 2 ** ((m - 69) / 12); t = np.arange(int(long * SR)) / SR; y = np.zeros((len(t), 2)); B = 3.2e-4 * 2 ** ((m - 60) / 14); base = 3.4 * 2 ** (-(m - 48) / 26)
    for k in range(1, 26):
        f = k * f0 * np.sqrt(1 + B * k * k)
        if f > 7500: break
        a = np.exp(-k * (1.02 - .55 * vel)) * k ** -.25 * abs(np.sin(np.pi * k * .118)) * 3; d = base / (1 + .22 * k + (f / 2600) ** 2)
        for c, p in ((-.42, -.4), (.05, .1), (.46, .5)):
            s = np.sin(2 * np.pi * f * 2 ** (c / 1200 * 1.6) * t + R.random() * .9) * (np.exp(-t / d) * .75 + np.exp(-t / (d * 2.6)) * .25); y += (a / 3 * s)[:, None] * np.array([1 - p * .5, 1 + p * .5])
    soft = np.minimum(1, t / (.007 - .003 * vel)); y *= (soft * np.minimum(1, (long - t) / .4))[:, None]
    thump = pad(burst(90, 190, 1.9, .020) * .55, modes(120, [83, 141], [.5, .3], [.03, .02])) * (.10 + .10 * vel); y[:len(thump)] += thump[:, None]; return y
keysbus = bus(); st = T["leave"]
E2, B2, E3, Gs3, B3, Cs4, E4, Fs4, Gs4, B4, E5, A2, Cs3 = 40, 47, 52, 56, 59, 61, 64, 66, 68, 71, 76, 45, 49
score = [(st + .36, E3, .34), (st + .36, B2, .30), (st + .98, B3, .36), (st + 1.52, E4, .40), (st + 2.06, Fs4, .44), (st + 2.60, Gs4, .48), (st + 3.12, B4, .52),
         (T["light"], E5, .66), (T["light"], E2, .62), (T["light"] + .012, Gs3, .40), (T["light"] + .02, B3, .36),
         (T["told"] + .98, Gs4, .40), (T["told"] + 1.52, Fs4, .34), (T["name"], A2, .36), (T["name"] + .02, E3, .28), (T["name"] + .03, Cs4, .32), (T["name"] + .55, B3, .27), (T["name"] + 1.12, Gs3, .22)]
for at, m, v in score: add(keysbus, at + R.uniform(-.008, .008) * (at != T["light"]), note(m, v), .30 * (.55 + v), 0)
# bows, very low, that you feel as the window opens
bows = np.zeros((N, 2)); swell = ss(st + .3, T["light"] - .1) ** 1.6 * (1 - ss(T["light"] + .02, T["light"] + .9)) + .34 * ss(T["light"], T["light"] + .4) * (1 - ss(T["back"] - .6, T["back"] + .6))
for m, g in ((E2, 1), (B2, .8), (E3, .55), (Gs3, .34), (B3, .22)):
    for v in range(5):
        f = 440 * 2 ** ((m - 69 + R.normal() * .05) / 12); vib = np.cumsum(1 + .0022 * np.sin(2 * np.pi * R.uniform(4.6, 5.6) * time + R.random() * 6)) / SR; ph = (f * vib + R.random()) % 1; p = R.uniform(-.8, .8)
        bows += ((2 * ph - 1) * g / 5)[:, None] * np.array([1 - p, 1 + p])
bows = filt(filt(bows, 380, "low", 1), 1300, "low", 2); bows += .10 * ring(hp(300)(F) * lp(1400)(F), 8); bows *= swell[:, None]
# the bell of the machine answers the light
bell = modes(3200, [2637, 2644, 5410, 7480, 9950], [.6, .5, .26, .12, .05], [.95, .80, .34, .16, .08]); add(keysbus, T["light"], bell, .085, .25)
# and somebody is content
n = int(3.0 * SR); u = np.arange(n) / SR; breath = np.sin(np.pi * np.clip(u / 1.45, 0, 1)) ** .7 + .8 * np.sin(np.pi * np.clip((u - 1.52) / 1.4, 0, 1)) ** .7; pulse = np.clip(np.sin(2 * np.pi * 24.5 * u + .6 * np.sin(2 * np.pi * .7 * u)), 0, 1) ** 2.2
purr = filt(R.normal(size=n), [70, 340], "band", 1) * pulse * breath; add(near, T["name"] + .1, purr, .16, .45)

# ---- one room around all of it
small = hall(.42, 2600, 11, ((.007, .30, -.6), (.012, .24, .7), (.019, .16, .1))); big = hall(3.4, 2400, 12, pre=.018); street = hall(1.7, 1500, 13, pre=.045)
gone = ss(T["leave"] + 1.4, T["leave"] + 2.4) * (1 - ss(T["home"] - .5, T["home"]))
machine = near * .92 + through(near, small) * .34 + through(near * np.maximum(gone, .0)[:, None], street) * .4
music = keysbus * .60 + through(keysbus, big) * .62 + through(bows * .20, big) * .5 + bows * .20
np.save(sys.argv[2] + ".npy", np.stack([rain, air, machine, music]).astype(np.float32))
print("rms dB  rain %.1f  machine %.1f  music %.1f" % tuple(20 * np.log10(np.sqrt((b ** 2).mean()) + 1e-9) for b in (rain, machine, music)))
mix = rain * 1.9 + air * 1.3 + machine * .30 + music * .115
mix = tone_curve(mix, hp(28)); k = float(sys.argv[3]) if len(sys.argv) > 3 else 2.3; y = np.tanh(mix * k * .92) / .92
# hold the peaks, without pumping
pk = np.abs(y).max(1); win = int(.004 * SR); from scipy.ndimage import maximum_filter1d, gaussian_filter1d
g = np.minimum(1, .80 / np.maximum(maximum_filter1d(pk, win * 2, mode="wrap"), 1e-6)); g = gaussian_filter1d(g, win / 2, mode="wrap"); y = y * g[:, None]
wavfile.write(sys.argv[2], SR, (np.clip(y, -1, 1) * 32767 + R.uniform(-.5, .5, y.shape)).astype(np.int16)); print("peak %.3f" % np.abs(y).max())
