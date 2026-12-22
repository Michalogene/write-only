// Only loaded when the room runs as the extension.
let me = null, errand = null, done = null, hear = null, asked = 0;           // errand: the window X is open in
const hold = (e) => { errand = e; const k = "errand-" + me.id; return e ? chrome.storage.session.set({ [k]: e }) : chrome.storage.session.remove(k); };

/** Open X's composer in a window of its own, dressed like the room by hand.js. You press Post there.
    Resolves once it is over: "sent", "closed" (nothing was pressed), "unsure", or "dropped" (you answered here first). */
export async function deliver({ url, look, onstate }) {
  drop(); const mine = asked;
  await chrome.storage.local.set({ pressed: false });
  const w = await chrome.windows.getCurrent(), width = Math.min(760, screen.availWidth), height = Math.min(640, screen.availHeight);
  const within = (x, from, room) => Math.round(Math.max(from, Math.min(x, from + room)));
  const left = within(w.left + (w.width - width) / 2, screen.availLeft, screen.availWidth - width), top = within(w.top + (w.height - height) / 2.4, screen.availTop, screen.availHeight - height);
  const to = chrome.runtime.getURL("extension/hall.html?") + new URLSearchParams({ to: `${url}#write-only-${look}` });
  const { tabs: [{ id }] } = await chrome.windows.create({ url: to, type: "popup", focused: true, width, height, left, top });
  if (mine !== asked) { chrome.tabs.remove(id).catch(() => {}); return "dropped"; }
  return follow({ tab: id, tried: false, state: "open" }, onstate);
}
function follow(e, onstate) { hold(e); hear = onstate; return new Promise((r) => (done = r)); }

/** The sheet was left waiting on X, and this room has just opened. Returns the ending to come if this is the
    same room reloaded, "closed" if Post was never pressed, or nothing: then only you can say. */
export async function resume(onstate) {
  const k = "errand-" + me.id, all = await chrome.storage.session.get(null), e = all[k];
  if (e && await chrome.tabs.get(e.tab).catch(() => null)) { onstate(e.state); return { ending: follow(e, onstate) }; }
  if (await chrome.runtime.sendMessage({ to: "errand" }).catch(() => null)) return null;            // another room is waiting on it
  if ((await chrome.storage.local.get("pressed")).pressed) return null;
  for (const [n, left] of Object.entries(all)) if (n.startsWith("errand-")) { chrome.storage.session.remove(n); chrome.tabs.remove(left.tab).catch(() => {}); }   // its words are here again
  return { ending: Promise.resolve("closed") };
}
export const show = async () => errand && chrome.windows.update((await chrome.tabs.get(errand.tab)).windowId, { focused: true });
export function drop() { asked++; if (errand) end("dropped"); }

async function end(how, there = true) {
  const { tab } = errand, tell = done; hold(null);
  if (there && how !== "dropped") {
    await chrome.windows.update(me.windowId, { focused: true }).catch(() => {});
    await chrome.tabs.update(me.id, { active: true }).catch(() => {});
  }
  if (there) chrome.tabs.remove(tab).catch(() => {});
  tell(how);
}
const unpressed = () => (errand.tried ? "unsure" : "closed");

export async function settle({ store, say, onback }) {
  me = await chrome.tabs.getCurrent(); if (!me) return;
  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (m?.from === "hand" && errand && sender.tab?.id === errand.tab) {
      reply({ yours: true, tried: errand.tried });
      if (m.tried && !errand.tried) hold({ ...errand, tried: true });
      if (m.over) return void end(m.over === "closed" ? unpressed() : m.over);
      if (m.state !== errand.state) { hold({ ...errand, state: m.state }); hear(m.state); }
    }
    if (m?.to === "errand" && errand) return void reply(true);
    if (m?.to !== "room" || !store.sheet.away || errand) return;
    reply({ waiting: true, tab: me.id, window: me.windowId }); onback();
  });
  chrome.tabs.onRemoved.addListener((id) => { if (id === errand?.tab) end(unpressed(), false); });
  // X's window can end up here, when X loads its feed and the door is closed. The room that sent it takes it back.
  chrome.runtime.sendMessage({ from: "hand", over: "closed" }).catch(() => {});
  const box = document.querySelector("#s-door"); document.querySelector("#door").hidden = false;
  box.checked = (await chrome.declarativeNetRequest.getEnabledRulesets()).includes("door");
  box.onchange = async () => {
    const shut = box.checked;
    await chrome.declarativeNetRequest.updateEnabledRulesets(shut ? { enableRulesetIds: ["door"] } : { disableRulesetIds: ["door"] });
    await chrome.storage.local.set({ open: !shut });
    say(shut ? "The feed is closed." : "The feed is open again.");
  };
}
