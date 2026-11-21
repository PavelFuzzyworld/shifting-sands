# Developer diary: release pages

Every tagged release has a page here (Q574). The build (`tools/diary.ts`) turns them into the site's `releases/` folder: `releases/` lists every release, newest first, and `releases/X.Y.Z/` is one release's page. `npm run dev` serves the same pages at `/releases/`.

## One release = one file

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
