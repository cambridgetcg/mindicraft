# mindicraft: brand

This folder will hold mindicraft's brand kit and media, made with storytold's Craft apps through the artcraft-brand
skill (the shared toolkit, kept in a private repository). `brandkit.json` records this project's details, and
`check.mjs` checks them. It is **planned**: the folder exists, the kit doesn't yet.

## The look

Blue calico, since 2026-12-28: indigo `#1b3a86` on cotton white `#f3f6f5`, and white on near-black indigo at night.
Madder `#a32a1c` means danger and nothing else. Every shelf has a stencil-cut mark, the cover holds an open hand, and
difficulty is shown as dips in the vat. `guide/README.md`, "The look", gives the reasons. An agent (Sophia-Ai) made it;
the working-book look it replaces is in the git history.

Don't change the identity without its owner's word. Every asset here records who made it in `CREDITS.md`.

## What is here

| Path | What it is |
|---|---|
| `brandkit.json` | this project's details: the look and who chose it, what a release does |
| `CREDITS.md` | who made what, with fonts and licences |
| `cut-marks.py` | cuts the marks, the cover, the border and the icon into `guide/` |
| `cut-fonts.py` | cuts the fonts down into `guide/fonts/`; `heading-characters.json` lists what the Chinese faces keep |
| `check.mjs` | the check, copied from the shared toolkit; update it there, not here |

`brand.json` and `kit/` arrive with the kit.

## Rebuild

There is no kit to rebuild yet. To check this folder, from the repository root:

```sh
node guide/brand/check.mjs
```

## How the site uses it

The site is generated. `guide/build.mjs` writes every page into `guide/dist` (not committed) from template strings,
and copies static files by name. A kit's icon files would be copied from the kit by `build.mjs`, and its head
snippet written into the page templates there. `brandkit.json` therefore names `build.mjs` twice: as `serve.via`
(it stages the files into `dist`) and under `site.html` (it holds the page heads). After `npm run build`, inside the
`verify` script, the check runs as `node brand/check.mjs --served dist`.

## Deploying

Merging deploys nothing: `.github/workflows/verify.yml` tests, builds and verifies. A release is
`npx wrangler pages deploy dist --project-name=mindicraft`, run by hand from `guide/`.
