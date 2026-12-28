#!/usr/bin/env python3
"""Open every address in guide/sources.json and look for every quotation there.

    python3 guide/tools/check-sources.py            # needs curl; pdftotext for PDFs

Run by hand, from time to time and after every change to sources.json; the site
build never does it, because the build needs no network. It shows that the
words are where the book says they are. It cannot show that they are true.
Pages are kept in guide/tools/.cache (not committed); delete it to fetch anew.
"""
import difflib
import gzip
import hashlib
import html
import json
import re
import subprocess
import sys
import time
import unicodedata
from pathlib import Path

HERE = Path(__file__).resolve().parent
CACHE = HERE / ".cache"
AGENT = "Mozilla/5.0 (compatible; source-check/1.0)"


def fetch(url):
    key = CACHE / hashlib.sha256(url.encode()).hexdigest()[:20]
    code = key.with_suffix(".code")
    if not code.exists() or code.read_text() != "200":
        time.sleep(1)
        run = subprocess.run(
            ["curl", "-sSL", "--compressed", "-m", "240", "-A", AGENT, "-o", str(key), "-w", "%{http_code}", "--", url],
            capture_output=True, text=True)
        # A page cut off half way still says 200; it must be fetched again, not searched.
        code.write_text(run.stdout.strip() or "000" if run.returncode == 0 else "000")
    return code.read_text(), key


def words_of(path):
    raw = path.read_bytes()
    if raw[:2] == b"\x1f\x8b":  # some archived copies arrive packed, with no header to say so
        raw = gzip.decompress(raw)
    if raw[:5] == b"%PDF-":
        return subprocess.run(["pdftotext", "-q", str(path), "-"], capture_output=True).stdout.decode("utf-8", "replace")
    text = raw.decode("utf-8", "replace")
    if text.count("\ufffd") > 50:
        text = raw.decode("latin-1")
    if re.search(r"<html|<!doctype|<body|<article", text[:3000], re.I):
        text = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", text)
        text = html.unescape(re.sub(r"(?s)<[^>]+>", " ", text))
    return text


def plain(text):
    text = unicodedata.normalize("NFKC", text).replace("\u00ad", "")
    text = re.sub(r"[-\u2010\u2011]\s*\n\s*", "", text)
    text = text.translate(str.maketrans({"\u2019": "'", "\u2018": "'", "\u201c": '"', "\u201d": '"', "\u2014": "-", "\u2013": "-"}))
    text = re.sub(r"\s+", " ", re.sub(r"[_*\[\]{}|]", "", text)).lower()
    cjk = r"[\u2e80-\u9fff\u3000-\u303f\uff00-\uffef]"
    return re.sub(rf"(?<={cjk}) (?={cjk})", "", text)


def find(quote, body):
    wanted = plain(quote).strip(" .\"'")
    squeeze = lambda t: re.sub(r"[^\w]", "", t)
    parts = [p.strip() for p in re.split(r"\.\.\.|\u2026", wanted) if p.strip()]
    if all(p in body for p in parts) or squeeze(wanted) in squeeze(body):
        return "exact"
    best = 0
    for seed in sorted(wanted.split(), key=len, reverse=True)[:4]:  # scanned books: a few misread letters
        for hit in list(re.finditer(re.escape(seed), body))[:400]:
            start = max(0, hit.start() - wanted.find(seed))
            best = max(best, difflib.SequenceMatcher(None, wanted, body[start:start + len(wanted)], autojunk=False).ratio())
    return f"scanned text, {best:.0%} alike" if best >= 0.9 else None


def quoted(value, where):
    """Every {work, quote} in the file, with a name for the place it stands in."""
    if isinstance(value, list):
        for i, item in enumerate(value):
            yield from quoted(item, f"{where}/{item.get('id', i) if isinstance(item, dict) else i}")
    elif isinstance(value, dict):
        if "work" in value and "quote" in value:
            yield where, value
        for key, item in value.items():
            yield from quoted(item, f"{where}/{key}")


def main():
    names = sys.argv[1:] or ["sources"]
    if any(name not in ("sources", "disasters") for name in names):
        sys.exit("say sources, disasters, or both")
    CACHE.mkdir(exist_ok=True)
    return max(check(name) for name in names)


def check(name):
    book = json.loads((HERE.parent / f"{name}.json").read_text("utf-8"))
    problems, found, bodies = [], 0, {}
    for work_id, work in book["works"].items():
        code, path = fetch(work["text_url"])
        if code == "200":
            bodies[work_id] = plain(words_of(path))
        else:
            problems.append(f"work {work_id}: {work['text_url']} answers {code}")
        if fetch(work["page_url"])[0] != "200":
            problems.append(f"work {work_id}: {work['page_url']} does not answer")
    done = set()
    for where, item in quoted({key: value for key, value in book.items() if key != "works"}, name):
        if item["work"] not in bodies or (item["work"], item["quote"]) in done:
            continue
        done.add((item["work"], item["quote"]))
        if find(item["quote"], bodies[item["work"]]):
            found += 1
        else:
            problems.append(f"{where}: not found in {item['work']}: {item['quote'][:80]}")
    print(f"{name}: {found} quotations found, {len(problems)} problems")
    for problem in problems:
        print(" -", problem)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
