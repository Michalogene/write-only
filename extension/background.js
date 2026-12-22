const ROOM = chrome.runtime.getURL("index.html");

chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: ROOM }));

// The composer has wandered into the feed. If a room sent it there, close the
// window and go back to that room. Otherwise this tab becomes the room.
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m?.from !== "door" || !sender.tab) return;
  (async () => {
    let room;
    try { room = await chrome.runtime.sendMessage({ to: "room" }); } catch {}
    if (!room?.waiting) return reply({ closed: false });
    reply({ closed: true });
    await chrome.windows.update(room.window, { focused: true }).catch(() => {});
    await chrome.tabs.update(room.tab, { active: true }).catch(() => {});
    chrome.tabs.remove(sender.tab.id).catch(() => {});
  })();
  return true;
});
