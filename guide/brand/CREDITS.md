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
| Stardos Stencil Bold, Vernon Adams. Its name is reserved, so the cut copy is named "Mindicraft Cut" | `guide/fonts/mindicraft-cut.woff2` | OFL 1.1 | `ofl/stardosstencil` | `d88652d1fcbeb411cfda80fe5659fda4f8ff1387c02a5ef23fbef4616c0c1448` |
| Alegreya Sans, Juan Pablo del Peral (Huerta Tipográfica) | `guide/fonts/alegreya-sans.woff2` | OFL 1.1 | `ofl/alegreyasans` | `a158bfff08a496978b45242d07106e4fe25fce6546979503bea96346c6b141ac` |
| Alegreya Sans Italic | `guide/fonts/alegreya-sans-italic.woff2` | OFL 1.1 | `ofl/alegreyasans` | `1fe5cc589cc36e5eecf09a6c4d8bff45e081f3579111947a05e45e2d9d78b7a1` |
| Alegreya Sans Bold | `guide/fonts/alegreya-sans-bold.woff2` | OFL 1.1 | `ofl/alegreyasans` | `0fcfd798ad07432a2c6533e25b0933379eee7d348d2f7929045dcb2b080ff6e4` |
| Noto Serif SC, weight 900 | `guide/fonts/noto-serif-sc-black.woff2` | OFL 1.1 | `ofl/notoserifsc` | `0d76bf973ffdea1dcdce45cf7b28cf7c26efde41b2d9d96cfe586af6400e9f00` |
| Noto Serif TC, weight 900 | `guide/fonts/noto-serif-tc-black.woff2` | OFL 1.1 | `ofl/notoseriftc` | `aa5f6c9d14c87b9bc10e5d08a90ec8ba9cb9f585cb5471abd332af82032f6f57` |
| Noto Serif SC, weight 900, the two language names on the cover | `guide/fonts/noto-serif-doors.woff2` | OFL 1.1 | `ofl/notoserifsc` | `7e43e20a991fb1e6b1b43981b16f079810282bae8d93e05e82006ec5719e5cae` |

## Images and other material

| Item | Maker | Licence | Source |
|---|---|---|---|
| the repository | its `LICENSE` names the copyright holders | MIT (`LICENSE`) | this repository |
