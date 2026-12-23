// The window the room opens on X, and only that one. It covers everything but X's own
// composer, and watches it to tell the room how it ended. It never presses anything:
// X's Post button is yours to press.
(() => {
  const KEY = "write-only", mark = location.pathname === "/intent/tweet" && /^#write-only-(\w+(?:-(?:photo|picture|words))?)$/.exec(location.hash)?.[1];
  let look = mark;
  try { if (mark) sessionStorage.setItem(KEY, mark); else look = sessionStorage.getItem(KEY); } catch {}
  if (!look) return;                                                         // X as you know it
  if (mark) history.replaceState(history.state, "", location.pathname + location.search);
  let paste; [look, paste] = look.split("-");                                 // paste: what is on your clipboard, until you have pasted it
  const HINT = `One thing left: press ${/Mac/.test(navigator.platform) ? "\u2318" : "Ctrl"}+V to add your ${paste}.`;
  globalThis.writeOnly = true;                                               // door.js leaves this window alone

  const FEED = /^\/(home|explore|notifications)?(\/.*)?$/, LOGIN = /^\/(login|i\/(flow|jf\/onboarding))(\/|$)/;
  // The button carries no name in X's code, only its label, in X's own translations.
  const POST = new Set(["Post", "Poster", "Postear", "Posten", "Postar", "Publica", "Publiser", "Julkaise", "Objavi", "Siaran", "Posting", "L\u00e4gg upp", "Wpis", "Bejegyz\u00e9s", "Posteaz\u0103", "Uverejni\u0165", "G\u00f6nderi", "\u0110\u0103ng", "Публикуване", "Опубликовать пост", "Опублікувати пост", "Објава", "Δημοσίευση", "نشر", "پست", "پوسٹ کریں", "פרסום", "পোস্ট", "પોસ્ટ", "पोस्ट", "पोस्ट करा", "ಪೋಸ್ಟ್", "இடுகை", "โพสต์", "ポスト", "ポストする", "게시", "게시하기", "貼文", "发帖"].map((s) => s.normalize("NFC")));
  let says = "One moment.", hint = false, bare = false;                                    // bare: X as it is, for good
  let seen = Date.now(), once = false, left = 0;                             // the composer: last in sight, ever there, gone to the feed since
  let tried = 0, sure = false, failed = false;                               // you pressed Post; on a button we know; X said no
  let last = "", at = 0, misses = 0, ours = false;                           // ours: a room has answered for this window

  function dress() {
    const { dataset } = document.documentElement, want = says === null ? undefined : look;
    if (dataset.writeOnly !== want) want ? dataset.writeOnly = want : delete dataset.writeOnly;
    if (dataset.writeOnlySays !== (says || undefined)) says ? dataset.writeOnlySays = says : delete dataset.writeOnlySays;
    if (dataset.writeOnlyHint !== (hint ? HINT : undefined)) hint ? dataset.writeOnlyHint = HINT : delete dataset.writeOnlyHint;
  }

  function composer() {
    const old = document.querySelector('[data-testid="tweetButton"]');      // X's previous site
    const root = document.querySelector("[data-composer]") || (old && (old.closest('[role="dialog"], main') || document.body));
    if (!root) return null;
    const button = old || [...root.querySelectorAll("button")].find((b) => POST.has(b.textContent.trim().normalize("NFC")));
    return { root, button, ready: !!button && !button.disabled && button.getAttribute("aria-disabled") !== "true" };
  }

  function watch() {
    const now = Date.now(), c = composer(), feed = FEED.test(location.pathname), login = LOGIN.test(location.pathname);
    const told = !c && document.querySelector('[data-sonner-toast]:not([data-type="error"]) [data-button], [data-testid="toast"] a[href*="/status/"]');
    if (document.querySelector('[data-sonner-toast][data-type="error"]')) bare = failed = true;
    if (c) once = true;
    if (login || c?.root.checkVisibility({ checkVisibilityCSS: true })) seen = now;
    if (feed && !c) left ||= now; else left = 0;
    if (now - seen > 8000) bare = true;                                      // no composer, or one we can't show
    if (tried && c?.button && now - tried > (c.ready ? 4000 : 20000)) bare = true;   // X kept the page: it said no
    let over = null;
    if (tried && told) over = "sent";
    else if (left && now - left > (once ? 2500 : 8000)) over = !tried ? "closed" : sure && !failed ? "sent" : "unsure";
    says = (bare || login) && (c || !feed) ? null : c ? "" : tried ? "On its way." : "One moment.";   // the feed itself stays covered
    hint = !!paste && !!c && !tried;
    dress();
    tell({ state: login ? "login" : !bare ? "open" : tried && !c ? "unsure" : "look", tried: !!tried, over });
  }

  /** Tell the room. When no room answers for this window any more, it is an ordinary X again. */
  async function tell(m) {
    const line = JSON.stringify(m), now = Date.now(); let r;
    if (line === last && now - at < 1000) return;
    last = line; at = now;
    try { r = await chrome.runtime.sendMessage({ from: "hand", ...m }); } catch {}
    if (!r?.yours) return void (++misses > 4 && leave());
    ours = true; misses = 0; if (r.tried) tried ||= Date.now();
  }

  // Your press, seen on its way to X. Written down too, for a room that was closed meanwhile.
  const press = (c) => {
    if (ours) try { chrome.storage.local.set({ pressed: true }).catch(() => {}); } catch {}
    if (globalThis.writeOnly) { tried = Date.now(); sure = !!c.button; failed = false; watch(); }
  };
  const click = (e) => { const c = composer(); if (c && (c.button ? c.ready && c.button.contains(e.target) : c.root.contains(e.target) && e.target.closest("button"))) press(c); };
  const key = (e) => { const c = e.key === "Enter" && (e.ctrlKey || e.metaKey) && composer(); if (c && (c.ready || !c.button)) press(c); };

  dress();
  const worn = new MutationObserver(dress); worn.observe(document.documentElement, { attributes: true });
  const timer = setInterval(watch, 200);
  const pasted = () => { if (!composer()) return; paste = ""; hint = false; dress(); try { sessionStorage.setItem(KEY, look); } catch {} };
  addEventListener("paste", pasted, true);
  addEventListener("click", click, true); addEventListener("keydown", key, true);
  function leave() {
    clearInterval(timer); worn.disconnect();
    try { sessionStorage.removeItem(KEY); } catch {}
    says = null; paste = ""; hint = false; dress(); globalThis.writeOnly = false;
  }
})();
