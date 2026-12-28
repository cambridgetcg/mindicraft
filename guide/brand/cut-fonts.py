#!/usr/bin/env python3
"""Cut the site's fonts down to what the book uses, into guide/fonts/.

    python3 -m venv .venv && .venv/bin/pip install fonttools brotli
    .venv/bin/python guide/brand/cut-fonts.py FOLDER   # FOLDER holds the full fonts, see SOURCES

Latin faces keep English and Spanish. The Chinese face is used for headings
only, so it keeps only the characters that appear in headings; body text stays
in the reader's own system face. When a heading gains a new character the site
build says so, and this script is run again. All are SIL Open Font License 1.1;
the licence texts sit beside the files.
"""
import json
import re
import sys
from io import BytesIO
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

GUIDE = Path(__file__).resolve().parent.parent
OUT = GUIDE / "fonts"
LATIN = "".join(map(chr, [*range(0x20, 0x7F), *range(0xA0, 0x100)])) + "–—‘’“”…·•→←↑↓×÷−≈≤≥°½¼¾⅓⅔₂€™ŒœŁł"

# upstream: https://github.com/google/fonts/tree/main/ofl/<folder>/<file>
SOURCES = {
    "mindicraft-cut": ("stardosstencil_StardosStencil-Bold.ttf", "latin", None),
    "alegreya-sans": ("alegreyasans_AlegreyaSans-Regular.ttf", "latin", None),
    "alegreya-sans-italic": ("alegreyasans_AlegreyaSans-Italic.ttf", "latin", None),
    "alegreya-sans-bold": ("alegreyasans_AlegreyaSans-Bold.ttf", "latin", None),
    "noto-serif-doors": ("notoserifsc_NotoSerifSC[wght].ttf", "doors", 900),
}
# Chinese headings, sliced: the characters many pages share, then one small file
# for each shelf. A browser fetches only the slices whose characters it meets.
SONG = {"zh": ("notoserifsc_NotoSerifSC[wght].ttf", "Mindicraft Song SC"), "yue": ("notoseriftc_NotoSerifTC[wght].ttf", "Mindicraft Song TC")}
# "Stardos Stencil" is a reserved font name, and a cut-down copy is a modified
# one, so the licence asks for another name inside the file.
RENAMED = {"mindicraft-cut": "Mindicraft Cut"}
CJK = re.compile(r"[\u2e80-\u9fff\uf900-\ufaff\U00020000-\U0003ffff\u3000-\u303f\uff00-\uffef]")


def headings(code):
    """the characters headings can show in one language: {slice name: characters}"""
    strings = next(l for l in json.loads((GUIDE / "langs.json").read_text("utf-8"))["languages"] if l["code"] == code)["strings"]
    shared = [json.dumps([strings[k] for k in ("siteTitle", "tagline", "craftLaw", "hall", "fieldCard", "moreShelves", "startHere", "inThisDomain", "searchLabel", "unlocks", "youNeedFirst")], ensure_ascii=False)]
    shared += [strings["sources"]["title"], strings["sources"]["noteTitle"], strings["sources"]["warnTitle"]] if "warnTitle" in strings["sources"] else [strings["sources"]["title"], strings["sources"]["noteTitle"]]
    shared += [v for v in strings["learningSystem"].values() if isinstance(v, str) and len(v) < 16]
    domains = json.loads((GUIDE / "tree.json").read_text("utf-8"))["domains"]
    shared += [domain["i18n"][code]["title"] for domain in domains]
    season = GUIDE / "season.json"
    if season.exists():
        words = json.loads(season.read_text("utf-8"))["languages"][code]
        shared += [words[k] for k in ("title", "where", "print_title")]
    by_shelf = {}
    for domain in domains:
        text = []
        for page in sorted((GUIDE / "content" / code / domain["key"]).glob("*.md")):
            body = page.read_text("utf-8")
            text += re.findall(r"^title:(.*)$", body, re.M)[:1] + re.findall(r"^#+ (.*)$", body, re.M)
        by_shelf[domain["key"]] = set(CJK.findall("".join(text)))
    common = set(CJK.findall("".join(shared)))
    everywhere = {c for c in set().union(*by_shelf.values()) if sum(c in s for s in by_shelf.values()) >= 5}
    common |= everywhere
    slices, taken = {"shared": common}, set(common)
    for shelf, characters in by_shelf.items():
        fresh = characters - common
        if fresh:
            slices[shelf] = fresh
    # a character two shelves use is cut into both slices only once: the first
    for shelf in list(slices)[1:]:
        slices[shelf] -= taken
        taken |= slices[shelf]
    return {name: "".join(sorted(characters)) for name, characters in slices.items() if characters}


def doors():
    """the languages' own names, as the cover's doors show them"""
    names = [l["name"] for l in json.loads((GUIDE / "langs.json").read_text("utf-8"))["languages"]]
    return "".join(sorted(set(CJK.findall("".join(names)))))


def ranges(text):
    points, out = sorted(map(ord, text)), []
    for p in points:
        if out and p == out[-1][1] + 1:
            out[-1][1] = p
        else:
            out.append([p, p])
    return ", ".join(f"U+{a:X}" if a == b else f"U+{a:X}-{b:X}" for a, b in out)


def cut(source, text, weight):
    font = TTFont(source)
    if weight:
        # subset first: pinning the weight of 60,000 glyphs is slow
        font = trim(font, text, keep_axes=True)
        font = instantiateVariableFont(font, {"wght": weight})
    return trim(font, text)


def trim(font, text, keep_axes=False):
    options = subset.Options()
    options.layout_features = ["kern", "liga", "lnum", "pnum", "tnum", "locl", "mark", "ccmp", "frac"]
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    options.hinting = False
    options.notdef_outline = True
    tool = subset.Subsetter(options)
    tool.populate(text=text)
    tool.subset(font)
    buffer = BytesIO()
    font.save(buffer)
    buffer.seek(0)
    return TTFont(buffer)


def rename(font, family):
    for record in font["name"].names:
        if record.nameID in (1, 4, 16):
            record.string = family
        elif record.nameID in (3, 6):
            record.string = family.replace(" ", "")


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    OUT.mkdir(exist_ok=True)
    for name, (file, use, weight) in SOURCES.items():
        text = LATIN if use == "latin" else doors()
        font = cut(folder / file, text, weight)
        missing = [c for c in text if ord(c) not in font.getBestCmap() and c != "\u00ad"]
        if name in RENAMED:
            rename(font, RENAMED[name])
        font.flavor = "woff2"
        font.save(OUT / f"{name}.woff2")
        print(f"{name}: {len(text) - len(missing)} characters, {(OUT / f'{name}.woff2').stat().st_size / 1024:.0f} KB" + (f", not in the font: {''.join(missing)}" if missing else ""))
    kept = {}
    for code, (file, family) in SONG.items():
        for old in OUT.glob(f"song-{code}-*.woff2"):
            old.unlink()
        slices, rules = headings(code), [f"/* {family}: cut by guide/brand/cut-fonts.py; change it there, not here. */"]
        whole = trim(TTFont(folder / file), "".join(slices.values()), keep_axes=True)
        whole = instantiateVariableFont(whole, {"wght": 900})
        master = BytesIO()
        whole.save(master)
        for name, text in slices.items():
            master.seek(0)
            font = trim(TTFont(master), text)
            font.flavor = "woff2"
            font.save(OUT / f"song-{code}-{name}.woff2")
            rules.append(f'@font-face {{ font-family: "{family}"; font-weight: 400 900; font-display: swap; src: url("/fonts/song-{code}-{name}.woff2") format("woff2"); unicode-range: {ranges(text)}; }}')
        (OUT / f"song-{code}.css").write_text("\n".join(rules) + "\n", encoding="utf-8")
        kept[code] = "".join(sorted("".join(slices.values())))
        sizes = [(OUT / f"song-{code}-{n}.woff2").stat().st_size / 1024 for n in slices]
        print(f"song-{code}: {len(kept[code])} characters in {len(slices)} slices, shared {sizes[0]:.0f} KB, the others {min(sizes[1:]):.0f}-{max(sizes[1:]):.0f} KB")
    (GUIDE / "brand" / "heading-characters.json").write_text(json.dumps(kept, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
