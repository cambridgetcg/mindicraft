# Credits

Who made each asset, with what, and under which licence. Where an agent made something, the line says so, and
anything published under Yu's accounts carries that through. If an asset's maker isn't known, write "not recorded"
rather than guessing.

## Assets

No kit yet.

| Asset | Made by | Date | Tools | Notes |
|---|---|---|---|---|
| the look (`guide/style.css`) | an agent: Sophia-Ai, on Claude Opus 5.6 | 2026-12-28 | hand-written CSS | replaces the working-book look (first version by an agent, commit 72c9339d, 2026-07-08) and the hall look (branch bobi/library) |
| the marks, cover, border and icon (`guide/marks.svg`, `cover.svg`, `band.svg`, `icon.svg`) | an agent: Sophia-Ai, on Claude Opus 5.6 | 2026-12-28 | drawn in code, `brand/cut-marks.py` (Python, Shapely) | after blue calico (藍印花布), a folk craft of many peoples; no existing pattern was copied |
| `guide/icon-180.png`, `guide/og.png` | the same | 2026-12-28 | `icon.svg` and `cover.svg` with the title, rendered in Chromium | |

## Fonts

All are cut down to the characters the site uses by `brand/cut-fonts.py`, from the copies in
[google/fonts](https://github.com/google/fonts/tree/main/ofl), fetched 2026-12-28. The licence texts are in
`guide/fonts/licences/`.

| Family | File | Licence | Source | SHA-256 |
|---|---|---|---|---|
| Stardos Stencil Bold, Vernon Adams. Its name is reserved, so the cut copy is named "Mindicraft Cut" | `guide/fonts/mindicraft-cut.woff2` | OFL 1.1 | `ofl/stardosstencil` | `8570d57e5d1253a857fd655b1057be2d86a536d2fdb7f93f3986f8b526011b03` |
| Alegreya Sans, Juan Pablo del Peral (Huerta Tipográfica) | `guide/fonts/alegreya-sans.woff2` | OFL 1.1 | `ofl/alegreyasans` | `15009d6cc69316bb51cb8e21949ff024fefac91954fe20765b7b414425815de2` |
| Alegreya Sans Italic | `guide/fonts/alegreya-sans-italic.woff2` | OFL 1.1 | `ofl/alegreyasans` | `b23d21c1297e5c0afb883091e2be16137a30da5a13f963a2745e8460fa03db2a` |
| Alegreya Sans Bold | `guide/fonts/alegreya-sans-bold.woff2` | OFL 1.1 | `ofl/alegreyasans` | `55927da9cc1ea9ba152a6593952b9af8825b32299f62926cfe38f8431dcc8259` |
| Noto Serif SC, weight 900, headings in simplified Chinese | `guide/fonts/song-zh-*.woff2`: one shared, one for each shelf | OFL 1.1 | `ofl/notoserifsc` | run `shasum -a 256 guide/fonts/song-zh-*.woff2`; they change whenever a heading does |
| Noto Serif TC, weight 900, headings in traditional Chinese | `guide/fonts/song-yue-*.woff2`: the same | OFL 1.1 | `ofl/notoseriftc` | run `shasum -a 256 guide/fonts/song-yue-*.woff2` |
| Noto Serif SC, weight 900, the two language names on the cover | `guide/fonts/noto-serif-doors.woff2` | OFL 1.1 | `ofl/notoserifsc` | `351d90813a56411d8433ee37c3305ebfa5ac040fe988fbeee38c0ecae8f1bece` |

## Images and other material

| Item | Maker | Licence | Source |
|---|---|---|---|
| the 93 pictures in `guide/plates/` | named one by one, with maker, year and licence, under each picture and in `guide/sources.json` | public domain, or open licences named there | the page each came from is linked under it |
| the quotations in `guide/sources.json` and `guide/disasters.json` | their authors | each work's `rights` line says; most are short quotations from works that keep their rights | linked beside each quotation |
| the repository | its `LICENSE` names the copyright holders | MIT (`LICENSE`) | this repository |
