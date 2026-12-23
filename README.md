# Write-Only

A quiet room for writing to X without ever seeing the feed.

![A typewriter by a rainy window at night, a lamp, a ginger cat watching the street](docs/rain.jpg)

You type on the sheet in the machine. **Keep** puts the page with your drafts. **Post** opens X's own composer with your words in it, and you press Post there yourself. Then you close the tab.

There is no feed, no numbers, no notifications, no account and no server.

| | |
|---|---|
| ![Snow](docs/snow.jpg) | ![Morning](docs/morning.jpg) |

## In the room

- **The lamp** turns off. So does its light.
- **The radio** plays the weather, and the keys.
- **The building across the street**, the lit one with the green copper roof, has thirty windows. The rest of the town is asleep. Start the thirty days and each day you post, one lights up. Click it: the window opens and you go over.
- **The counter** counts like X: 280, links are 23, emoji are 2. The bell rings when you have 20 left, and what doesn't fit is typed in red. With X Premium, tick **Room → I have Premium** and it counts to 25,000. A page too long for a link is copied instead: paste it in X.
- **Add a photo**, on the paper, clips one to the page. You can also paste it or drop it in. On a computer, **Post** copies the photo and opens X with your words: paste it there and press Post. On a phone both go through the share sheet. One photo a page; videos, GIFs and more photos are added in X itself.
- **Post as a picture**, on the paper, turns the page into a postcard of the room. On a computer it is copied and X opens: paste it there and press Post. On a phone it goes through the share sheet. If it can't be copied, it is downloaded.
- **Day 7 of 30**: during the thirty days, each time a post is out, the room offers a picture of the building as it stands that day.
- **The cat** is watching the street so you don't have to.

`Ctrl Enter` posts, `Ctrl S` keeps a draft.

## Your words stay with you

Drafts, posts and the thirty days live in your browser's local storage, and photos beside them in its database. The page's security policy forbids it from contacting anything but itself. Clearing site data erases them, so use **Room → Save a copy** now and then; **Bring one back** merges a copy in without removing anything. Photos are not in the copy. They are redrawn when you add them, without the place and time a camera writes in the file, and forgotten a day or so after their page is gone.

X doesn't tell the website whether you pressed Post, so the room asks. The extension can see for itself.

## Close the feed too

This folder is also a Chrome extension. Home, Explore and Notifications open the room instead, and when X drops you into the feed after posting, it brings you back. Profiles, messages and links to posts still work.

With the extension, **Post** opens X's composer in a small window of its own, dressed like the room: the composer is there, the rest of X is hidden. You press X's Post button yourself. Once X says it went, the window closes and the room knows. Close it without posting and your words are yours to change again. If X wants a sign-in, shows an error, or its composer doesn't turn up, the covers come off and you see X as it is. X in your other tabs is never touched.

In that window the extension hides things, and watches for three: the composer, your press on Post, and X's word that it was sent. It never clicks, types or sends anything itself, because X's [automation rules](https://help.x.com/en/rules-and-policies/x-automation) don't allow scripting its website, even for a single post you wrote yourself. Everywhere else on X it reads the address of the page, never its contents.

1. Download this repository and unzip it.
2. Open `chrome://extensions` and turn on Developer mode.
3. Choose **Load unpacked** and pick the folder.

The extension keeps its own drafts, separate from the website's. Move them with a saved copy.

## Host it

It is a static site with no build step.

- **Settings → Pages → GitHub Actions**, then push to `main`. This also gives the share picture the full address X needs.
- Or **Deploy from a branch**, `main`, `/ (root)`. Then change `og:image` in `index.html` to a full address yourself.

Locally, any static server will do: `npm start`.

## How it is made

The room is modelled by a script in [`studio/`](studio) and rendered in Blender, once per light. A small WebGL shader adds the lights back together, so the lamp, the rain, the keys and the windows are all live. The room comes with a map of how far everything is, and the town in four layers, so when the window opens you really do pass between the lamp and the cat and out over the roofs. No framework; about 850 KB to open.

Tests are in [`tests/`](tests). The counter is checked against X's own library on 20,000 random texts.

## Thanks

To [@awdii_](https://x.com/awdii_/status/2134777119599477175), who [rebuilt their X to be write-only for 30 days](https://x.com/awdii_/status/2134777119599477175). The idea is theirs; this is another room.

MIT licensed. Link patterns come from [twitter-text](https://github.com/twitter/twitter-text) (Apache 2.0). Courier Prime and Averia Serif Libre are under the Open Font License. Not affiliated with X.
