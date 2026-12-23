// The first thing in the window, so it is never blank while X is on its way.
const to = new URL(new URLSearchParams(location.search).get("to"));
document.documentElement.dataset.writeOnly = to.hash.replace("#write-only-", "").split("-")[0];
document.documentElement.dataset.writeOnlySays = "One moment.";
if (to.origin === "https://x.com") location.replace(to);
