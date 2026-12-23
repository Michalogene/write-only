// The film, on paper: what is typed and when. Read by film.js for the picture and, through cues.json, by sound.py.
export const FPS = 30, LONG = 22.2;
export const ONE = "You came here", TWO = "to write something.", THREE = "Remember?";

// a hand, not a metronome
const drum = (seed) => () => ((seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
function hand(words, from, pace, seed) {
  const r = drum(seed); let t = from; const out = [];
  [...words].forEach((ch, i) => {
    out.push({ t, ch });
    const next = words[i + 1];
    t += pace * (.78 + .44 * r()) * (next === " " ? .86 : ch === " " ? 1.16 : 1);
  });
  return out;
}
export const T = {
  post: 5.30, open: 5.52, click: 6.98, shut: 7.12, pull: 7.42, leave: 7.72, there: 11.42, light: 11.40, told: 11.95, back: 14.15, home: 15.95,
  say: 16.15, hush: 17.95, off: 18.15, name: 18.95, on: LONG - .12,
};
const first = hand(ONE, LONG - 1.42, .096, 11), last = first.at(-1).t;
export const KEYS = [
  { t: .10, ch: "\n", line: 0 },
  ...hand(TWO, .30, .083, 5).map((k) => ({ ...k, line: 1 })),
  { t: 2.44, ch: "\n", line: 1 }, { t: 2.58, ch: "\n", line: 2 },
  ...hand(THREE, 2.86, .122, 23).map((k) => ({ ...k, line: 3 })),
  ...first.map((k) => ({ ...k, line: 0, next: true })),
];
export { last };
