// Only loaded when the room runs as the extension.
export async function settle({ store, say, onback }) {
  const tab = await chrome.tabs.getCurrent();
  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (m?.to !== "room" || !store.sheet.away || !tab) return;
    reply({ waiting: true, tab: tab.id, window: tab.windowId }); onback();
  });
  const box = document.querySelector("#s-door"); document.querySelector("#door").hidden = false;
  box.checked = (await chrome.declarativeNetRequest.getEnabledRulesets()).includes("door");
  box.onchange = async () => {
    const shut = box.checked;
    await chrome.declarativeNetRequest.updateEnabledRulesets(shut ? { enableRulesetIds: ["door"] } : { disableRulesetIds: ["door"] });
    await chrome.storage.local.set({ open: !shut });
    say(shut ? "The feed is closed." : "The feed is open again.");
  };
}
