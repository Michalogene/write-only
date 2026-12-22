// X moves between pages without loading them, so the redirect rules never see it.
// After you post, it slides you into the feed. This notices, and brings you back.
// It reads the address and nothing else: not the page, not your account.
// The window you post from is hand.js's to close, once X is done with it.
(() => {
  const FEED = /^\/(home|explore|notifications)?(\/.*)?$/;
  const isFeed = () => FEED.test(location.pathname);
  let open = false, gone = false;

  const look = () => {
    if (open || gone || globalThis.writeOnly || !isFeed()) return;
    gone = true;
    document.documentElement.style.setProperty("visibility", "hidden", "important");
    chrome.runtime.sendMessage({ from: "door" }).then((r) => {
      if (!r?.closed) location.replace(chrome.runtime.getURL("index.html"));
    }).catch(() => location.replace("about:blank"));
  };

  const start = () => { look(); setInterval(look, 150); addEventListener("popstate", look); };
  chrome.storage.local.get("open").then((s) => { open = s.open === true; start(); }, start);
  chrome.storage.onChanged.addListener((c) => { if (c.open) open = c.open.newValue === true; });
})();
