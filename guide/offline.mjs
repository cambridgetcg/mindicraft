// The book without a connection: the saved copy, the plain-text book, and the
// privacy page. Everything here is a pure function of what it is given, apart
// from reviewedShelves, which reads the review receipts. build.mjs decides what
// goes in and writes the files.
//
//   sw.mjs              opens a saved copy (the service worker)
//   sw-off.mjs          takes every copy away again, in its place
//   offline-ui.mjs      saves, renews and removes one, in the page
//   offline-words.json  the words, in every language

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { marked } from 'marked';

// The switch for the saved copy. false takes the whole feature away: the build
// puts sw-off.mjs at /sw.mjs, which removes every reader's copy and then itself,
// and leaves the save box off the pages. The steps are in README.md, under
// "Taking the worker back".
export const SAVING = true;

// Every saved copy is a cache whose name begins with this.
export const COPY_NAME = 'mindicraft-offline/';

const esc = (s = '') =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fill = (template, values) =>
  template.replace(/\{(\w+)\}/g, (all, key) => (Object.hasOwn(values, key) ? String(values[key]) : all));
const inline = (markdown, values = {}) => marked.parseInline(fill(markdown, values));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

// ---------- words ----------

// Every language says the same things: the same keys, as many paragraphs, and
// the same {slots}. A missing sentence stops the build instead of a reader.
export function prepareOfflineWords(source, codes) {
  const shape = (value, path, out = {}) => {
    if (typeof value === 'string') {
      if (!value.trim() && !path.endsWith('.gap')) throw new Error(`offline words: ${path} is empty`);
      out[path.replace(/^\w+/u, '')] = [...value.matchAll(/\{\w+\}/gu)].map(([slot]) => slot).sort().join(' ');
    } else if (value && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) shape(inner, `${path}.${key}`, out);
    } else out[path.replace(/^\w+/u, '')] = typeof value;
    return out;
  };
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(source.as_of)) throw new Error('offline words: as_of must be YYYY-MM-DD');
  if (Object.keys(source.languages).sort().join() !== [...codes].sort().join())
    throw new Error(`offline words: need exactly ${codes.join(', ')}`);
  const [first, ...rest] = codes;
  const model = shape(source.languages[first], first);
  for (const code of rest) {
    const own = shape(source.languages[code], code);
    for (const path of new Set([...Object.keys(model), ...Object.keys(own)]))
      if (model[path] !== own[path]) throw new Error(`offline words: ${code}${path} differs from ${first}${path}`);
  }
  return source;
}

// A date as each language writes it.
export const dayIn = (locale, iso) =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

// Every shelf whose signed review runs out, read from its receipt: a new
// {shelf}-review.json with a due date is enough, no list to keep.
export const reviewedShelves = (root) =>
  readdirSync(root)
    .filter((name) => name.endsWith('-review.json'))
    .sort()
    .flatMap((name) => {
      const { reviewed_at: reviewed, next_review_due: due } = JSON.parse(readFileSync(join(root, name), 'utf8'));
      return reviewed && due ? [{ key: name.replace(/-review\.json$/u, ''), reviewed, due }] : [];
    });

// Where such a shelf stands in one language: at the root in English, like
// Wildfire help, or inside the book. Null when this build has no such page.
export const shelfPlace = (dist, code, key) =>
  existsSync(join(dist, code, key, 'index.html'))
    ? { at: `/${code}/${key}/`, own: true }
    : existsSync(join(dist, key, 'index.html'))
      ? { at: `/${key}/`, own: false }
      : null;

// Its name, and whether it speaks English: 山火帮助（英文）.
export const shelfName = (words, { name, own }) =>
  fill(own ? words.page.shelf_own : words.page.shelf_in, { shelf: name }).replace(/[.。]$/u, '');

// ---------- the plain-text book ----------

// A guide's markdown as plain text, one line to a paragraph. It reads the same
// tokens the page is made from, so nothing is dropped: a kind of markdown that
// is not known here stops the build.
export function plainText(markdown, link = (text, href) => `${text} (${href})`) {
  const width = (text) => [...text].reduce((n, c) => n + (/[\u1100-\uffff]/u.test(c) && !/[\u2010-\u203b]/u.test(c) ? 2 : 1), 0);
  const words = (tokens) =>
    tokens
      .map((token) => {
        switch (token.type) {
          case 'text':
            return token.tokens ? words(token.tokens) : token.text;
          case 'strong':
          case 'em':
          case 'del':
            return words(token.tokens);
          case 'escape':
          case 'codespan':
            return token.text;
          case 'br':
            return '\n';
          case 'link':
            return token.text === token.href ? token.href : link(words(token.tokens), token.href);
          default:
            throw new Error(`plain text: no rule for ${token.type}: ${token.raw}`);
        }
      })
      .join('')
      .replace(/\s*\n\s*/gu, ' ');
  const hang = (first, text) =>
    text
      .split('\n')
      .map((line, i) => (line ? (i ? ' '.repeat(first.length) : first) + line : line))
      .join('\n');
  const blocks = (tokens, gap = '\n\n') =>
    tokens
      .filter(({ type }) => type !== 'space')
      .map((token) => {
        switch (token.type) {
          case 'heading': {
            const text = words(token.tokens);
            return `${text}\n${(token.depth < 3 ? '-' : '.').repeat(width(text))}`;
          }
          case 'paragraph':
          case 'text':
            return token.tokens ? words(token.tokens) : token.text;
          case 'list':
            return token.items
              .map((item, i) => hang(token.ordered ? `${Number(token.start) + i}. ` : '- ', blocks(item.tokens, '\n')))
              .join('\n');
          case 'blockquote':
            return blocks(token.tokens)
              .split('\n')
              .map((line) => `> ${line}`.trimEnd())
              .join('\n');
          case 'table':
            return [token.header, ...token.rows].map((row) => row.map((cell) => words(cell.tokens)).join(' | ')).join('\n');
          case 'hr':
            return '---';
          case 'code':
            return token.text.replace(/^/gmu, '    ');
          default:
            throw new Error(`plain text: no rule for ${token.type}: ${token.raw}`);
        }
      })
      .join(gap);
  return blocks(marked.lexer(markdown));
}

const RULE = '='.repeat(64);

// The whole book of one language as one text: what it is, the contents, the
// reviewed shelves in their own words, then every guide, whole, in shelf order.
export function bookText({ words, strings, language, date, url, reviewed, shelves }) {
  const W = words.text;
  const part = (...lines) => lines.filter((line) => line !== null).join('\n');
  const guide = (g) =>
    part(
      RULE,
      `${g.mark}  ${g.title}`,
      RULE,
      g.summary,
      '',
      `${strings.difficulty}${g.colon}${g.difficulty} · ${strings.time}${g.colon}${g.time}`,
      g.needs.length ? `${strings.youNeedFirst}${g.colon}${g.needs.join(' · ')}` : null,
      `${W.known_label}${g.colon}${g.known}`,
      `${fill(strings.fieldCard.edition, { edition: g.edition })} · ${g.url}`,
      '',
      g.body
    );
  return `${[
    part(
      `${strings.siteTitle} · ${language}`,
      strings.tagline,
      '',
      fill(W.edition, { date, url }),
      strings.footer,
      '',
      W.whole,
      W.known,
      `${W.marks} ${W.wrap}`
    ),
    part(
      RULE,
      W.contents,
      RULE,
      ...reviewed.map(({ name }) => name),
      ...shelves.flatMap((shelf) => ['', `${shelf.numeral}  ${shelf.title}`, ...shelf.guides.map((g) => `  ${g.mark}  ${g.title}`)])
    ),
    ...reviewed.map((shelf) =>
      part(RULE, shelf.name, RULE, fill(W.review, shelf), '', shelf.text.trim())
    ),
    ...shelves.flatMap((shelf) => [part(RULE, `${shelf.numeral}  ${shelf.title}`, RULE, shelf.intro), ...shelf.guides.map(guide)]),
    W.end,
  ].join('\n\n\n')}\n`;
}

// ---------- the saved copy ----------

// Megabytes to fetch, as the site sends them: compressed, rounded up. A host
// that packs harder sends less, so a reader is never told too little.
export const megabytes = (bytes) => Math.ceil((gzipSync(bytes, { level: 6 }).length + 200) / 1e5) / 10;

// One language of the book as one file, and the small file that names it. The
// edition code follows the words: building the same words on another day gives
// the same code, so nobody is asked to renew for nothing. dated names the files
// that carry the day of the build: the words that hold it, and the same without
// the day. The same date can stand beside it for another reason, as when a shelf
// was reviewed on the day of the build, and that one counts.
export function packCopy({ files, copy, dated }) {
  const size = Object.values(files).reduce((n, text) => n + Buffer.byteLength(text), 0);
  const { built, marks: { edition: day, ...marks }, ...lasting } = copy;
  const timeless = Object.entries(files).map(([address, text]) => {
    if (!dated[address]) return [address, text];
    const [said, without] = dated[address];
    if (text.split(said).length !== 2) throw new Error(`offline copy: ${address} has to give the day of the build once, as "${said}"`);
    return [address, text.replace(said, () => without)];
  });
  const edition = sha256(JSON.stringify([{ ...lasting, marks }, timeless])).slice(0, 8);
  const bundle = JSON.stringify({
    schema_version: 'mindicraft.offline-copy/1',
    copy: { ...copy, edition, files: Object.keys(files).length, bytes: size },
    files,
  });
  return {
    bundle,
    manifest: {
      schema_version: 'mindicraft.offline-edition/1',
      lang: copy.lang,
      edition,
      built,
      bundle: `/offline/${copy.lang}-${edition}.json`,
      bytes: Buffer.byteLength(bundle),
      sha256: sha256(bundle),
      files: Object.keys(files).length,
      megabytes: megabytes(bundle),
    },
  };
}

// The sentences the service worker puts at the top of a page it read from the
// copy, filled in at build time: it adds nothing of its own.
export const copyMarks = (words, date) => ({
  edition: fill(words.marks.edition, { date }),
  about: words.marks.about,
  live: words.marks.live,
  changed: words.marks.changed,
  open: words.marks.open,
});
export const shelfMarks = (words, shelf) => {
  const values = { shelf: shelf.name, due: dayIn(words.locale, shelf.due) };
  return { past: fill(words.marks.past, values), unsure: fill(words.marks.unsure, values) };
};

// All a page carries of the saving: a button, and one look whether a copy is
// already here. The part that does the work (offline-ui.mjs) loads on a press,
// or when there is a copy to speak of. build.mjs writes this function into the
// pages as it stands; it may use only its arguments.
export function copyDoor(page, load) {
  const box = page.document.querySelector('[data-copy]');
  const button = box.querySelector('[data-copy-save]');
  const state = box.querySelector('[data-copy-state]');
  const worker = page.navigator.serviceWorker;
  if (!worker || !page.caches) {
    box.querySelector('[data-copy-cannot]').hidden = false;
    return;
  }
  button.hidden = false;
  button.addEventListener('click', () =>
    load()
      .then((ui) => ui.save())
      .catch(() => {
        state.textContent = state.dataset.trouble;
        state.hidden = false;
      })
  );
  const look = (always) =>
    worker
      .getRegistration('/')
      .then((here) => (here || always) && load().then((ui) => ui.show()))
      .catch(() => {});
  look(box.dataset.copyAll !== undefined);
  // Back can show this page as it was left, with a copy that is gone by now.
  page.addEventListener('pageshow', ({ persisted }) => persisted && look(!state.hidden));
}

// The box on the first page and on the page about the copy. Sizes are filled in
// at the end of the build, when they are known: the box is part of the copy.
export const SIZES = { size: '{{copy-mb}}', text: '{{text-mb}}', disk: '{{copy-disk}}' };
export function copyBox({ words, code, ui, shelves, full = false }) {
  const { box, ui: say, page } = words;
  // What one press saves. The power-cut page is not in every build.
  const powerCut = shelves.find(({ key }) => key === 'power-cut');
  const pitch = powerCut ? fill(box.text_power_cut, { powerCut: powerCut.name }) : box.text;
  const known = {
    locale: words.locale,
    gap: words.gap,
    save: fill(box.save, SIZES),
    disk: SIZES.disk,
    shelves: Object.fromEntries(shelves.map(({ key, name }) => [key, name])),
    ...say,
  };
  return `<aside class="keep-book" id="keep" aria-labelledby="keep-title" data-copy="${esc(code)}"${full ? ' data-copy-all' : ''}>
<h2 id="keep-title">${esc(box.title)}</h2>
<p data-copy-pitch>${esc(pitch)}</p>
<p class="keep-actions"><button class="keep-button" type="button" data-copy-save hidden>${esc(known.save)}</button></p>
<progress class="keep-meter" data-copy-meter max="1" value="0" aria-label="${esc(say.meter)}" hidden></progress>
<p class="keep-state" role="status" data-copy-state data-trouble="${esc(say.trouble.offline)}" hidden></p>
<p class="keep-state" data-copy-cannot hidden>${esc(box.cannot)}</p>
<noscript><p class="keep-state">${esc(page.script)}</p></noscript>
${
  full
    ? `<ul class="keep-list" data-copy-list hidden></ul>
<p class="keep-more" data-copy-lasting></p>`
    : `<p class="keep-more"><a href="/${code}/offline/">${esc(box.about)}</a> <a href="/${code}/mindicraft-${code}.txt" download>${esc(
        fill(box.plain, SIZES)
      )}</a></p>`
}
<script id="copy-words" type="application/json">${JSON.stringify(known).replaceAll('<', '\\u003c')}</script>
<script>(${copyDoor})(window, () => import('${ui}'));</script>
</aside>`;
}

const listOf = (items) => `<ul>${items.map((item) => `<li>${item}</li>`).join('\n')}</ul>`;
const crumb = (code, home) => `<p class="crumb"><a href="/${code}/">${esc(home)}</a></p>`;

// The sentence on that page that carries the day of the build.
export const editionLine = (words, date) => esc(fill(words.page.dates, { date }));

// /{lang}/offline/: what a copy is, how old it can get, and how to keep it. With
// saving switched off it says so, and keeps the plain text.
export function copyPage({ words, code, home, box, date, counts, shelves, season, saving = SAVING }) {
  const P = words.page;
  const on = (iso) => dayIn(words.locale, iso);
  const plain = `<h2 id="plain">${esc(P.plain_title)}</h2>
<p>${esc([P.plain, ...(saving ? [P.plain_apart] : [])].join(words.gap))}</p>
<p><a class="book-button" href="/${code}/mindicraft-${code}.txt" download>${esc(fill(words.box.plain, SIZES))}</a></p>
</article>`;
  if (!saving)
    return `${crumb(code, home)}
<article class="guide copy-page">
<h1>${esc(P.title)}</h1>
<p class="lede">${esc(P.off)}</p>
${plain}`;
  return `${crumb(code, home)}
<article class="guide copy-page">
<h1>${esc(P.title)}</h1>
<p class="lede">${esc(P.lede)}</p>
${box}
<h2>${esc(P.in_title)}</h2>
${listOf([
  esc(fill(P.in[0], counts)),
  ...shelves.map(({ name, own }) => esc(fill(own ? P.shelf_own : P.shelf_in, { shelf: name }))),
  ...P.in.slice(1).map(esc),
])}
<p>${esc(P.out)}</p>
<h2 id="dates">${esc(P.dates_title)}</h2>
<p>${editionLine(words, date)}</p>
${listOf([
  ...shelves.map(({ name, reviewed, due }) =>
    esc(fill(P.date_review, { shelf: name, reviewed: on(reviewed), due: on(due) }))
  ),
  ...(season ? [esc(fill(P.date_season, { due: on(season) }))] : []),
])}
<p>${esc(P.after)}</p>
<h2>${esc(P.how_title)}</h2>
${listOf(P.how.map(esc))}
<h2>${esc(P.renew_title)}</h2>
<p>${esc(P.renew)}</p>
<h2>${esc(P.keep_title)}</h2>
${listOf(P.keep.map((item) => inline(item)))}
${plain}`;
}

// What the copy shows for an address it does not have. It lives only in the
// copy, so it can only be met there.
export function missingPage({ words, code, plan, shelves, rooms }) {
  const M = words.missing;
  return `<article class="guide">
<h1>${esc(M.title)}</h1>
<p class="lede">${esc(M.text)}</p>
<p class="hero-actions"><a class="book-button" href="/${code}/">${esc(M.home)}</a></p>
${listOf([
  ...rooms.map(({ at, name }) => `<a href="${esc(at)}">${esc(name)}</a>`),
  `<a href="/${code}/offline/">${esc(words.marks.about)}</a>`,
  `<a href="?live">${esc(M.again)}</a>`,
])}
<h2 id="missing-plan">${esc(plan)}</h2>
<nav aria-labelledby="missing-plan">${listOf(
    shelves.map(({ at, numeral, title }) => `<a href="${esc(at)}">${esc(numeral)} · ${esc(title)}</a>`)
  )}</nav>
</article>`;
}

// /{lang}/privacy/. keys are the names the pages keep in a browser, given by
// build.mjs; each one needs its sentence, and no sentence stands without a key.
// With saving switched off, the page speaks of the copy only to say so.
export function privacyPage({ words, code, home, keys, facts, saving = SAVING }) {
  const P = words.privacy;
  if (keys.slice().sort().join() !== Object.keys(P.keys).sort().join())
    throw new Error(`offline words: ${code}.privacy.keys must name exactly ${keys.join(', ')}`);
  const values = { ...facts, as_of: dayIn(words.locale, facts.as_of) };
  const paragraphs = (list) => list.map((text) => `<p>${inline(text, values)}</p>`).join('\n');
  return `${crumb(code, home)}
<article class="guide privacy-page">
<h1>${esc(P.title)}</h1>
<p class="lede">${esc(P.lede)}</p>
${P.sections
  .map(
    (section) => `<h2${section.id ? ` id="${esc(section.id)}"` : ''}>${esc(section.h)}</h2>
${section.saving && !saving ? `<p>${esc(words.page.off)}</p>` : paragraphs(section.p)}${
      section.keys
        ? `\n<dl class="kept-names">${keys
            .filter((key) => saving || key !== COPY_NAME)
            .map((key) => `<dt><code>${esc(key)}</code></dt><dd>${inline(P.keys[key])}</dd>`)
            .join('\n')}</dl>\n${paragraphs(section.after)}`
        : ''
    }`
  )
  .join('\n')}
</article>`;
}
