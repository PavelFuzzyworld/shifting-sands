# Developer diary

**Shifting Sands** · [Play the game](https://pavelfuzzyworld.itch.io/shifting-sands)

Every release, with pictures of what changed.

- **[1.0.0](1.0.0.md)** · 2026-12-01 · The whole game: an opening, the pirates' base and an ending
- **[0.9.0](0.9.0.md)** · 2026-11-29 · Dust storms, the lighthouses relit, races and ships for sale
- **[0.8.0](0.8.0.md)** · 2026-11-25 · Skills and crews, a spyglass, and dunes that move
- **[0.7.0](0.7.0.md)** · 2026-11-23 · Ride the trains, and menus that all work the same way
- **[0.6.0](0.6.0.md)** · 2026-11-22 · Choices you hold, fights you watch, and five more pieces of music
- **[0.5.0](0.5.0.md)** · 2026-11-21 · The Almanac, travellers who find their own way, and a calmer phone screen
- **[0.4.0](0.4.0.md)** · 2026-11-20 · Real-time sea fights, ship tiers and village talk
- **[0.3.1](0.3.1.md)** · 2026-11-19 · Trade ships make way at busy docks
- **[0.3.0](0.3.0.md)** · 2026-11-18 · Dust storms, buried finds and a parchment map
- **[0.2.1](0.2.1.md)** · 2026-11-18 · Camera cuts, Kenney icons and no debug in the public game
- **[0.2.0](0.2.0.md)** · 2026-11-18 · Main menu, pirates, the sailboat and more music
- **[0.1.0](0.1.0.md)** · 2026-11-17 · The first release: a sand sea, villages and sailing

## Writing a release page

Every tagged release has a page here (Q574). The build (`tools/diary.ts`) turns them into the site's `releases/` folder: `releases/` lists every release, newest first, and `releases/X.Y.Z/` is one release's page. `npm run dev` serves the same pages at `/releases/`.

### One release = one file

`docs/releases/X.Y.Z.md`, named after its version, with its pictures in `docs/releases/X.Y.Z/`:

```markdown
---
version: 0.5.0
date: 2026-11-28
title: The Almanac
---
A short intro: what this release is about.

## The Almanac
![The Almanac tab in the Logbook, open at the Big cats entry](0.5.0/almanac-entry.jpg)
What changed for the player, and why.

## Smaller changes
- One line per small fix.
```

- Claude writes the pages in the first person, as the developer of the code (Pavel, 2026-11-21: Pavel makes the game, its direction and its text; the implementation is Claude's). So: "Pavel wanted X, so I built Y"; the game's design, story and in-game words are Pavel's.
- The Markdown is a small subset: `#` to `###` headings, paragraphs, `- ` lists, `**bold**`, `*italic*`, `` `code` ``, `[links](url)`, and a picture on its own line as `![caption](X.Y.Z/name.jpg)`. The caption appears under the picture.
- Pictures: JPEG, at most 1280 px wide, about 200 KB at most (`sips -Z 1280 -s format jpeg -s formatOptions 75 in.png --out docs/releases/X.Y.Z/name.jpg`). The build fails if a page names a picture that is missing.
- The page is for players and people following development: plain words, no queue numbers or file paths.
- A new release also gets its line at the top of the list above, newest first (version, date, title, as in its front matter; the same list as the site's releases page); `test/diary.test.ts` checks the list has every page.
