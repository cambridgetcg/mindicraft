// Search that forgives: the home pages and the Castle map share it.
//
// Pure functions: no page, clock, network or storage. build.mjs writes their
// source into the pages as it stands here, so the tests run what readers run.
// They may use only their arguments and each other.
//
// What it forgives: the order of the words, small words (how, the, 怎么, 點樣,
// cómo), accents and capitals, one ending for another (fires, drying, cocinar),
// and Chinese typed without spaces. When nothing has every word, it gives the
// closest and says that they are only the closest.

// One plain form for comparing: no accents, no capitals, no punctuation.
export function foldText(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/['’]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

// A word without its ending, so that dry, dries and drying meet. Rough on
// purpose: both sides are cut the same way, so it only has to be even-handed.
export function stemWord(word, lang) {
  if (lang === 'es') {
    return word
      .replace(/^(.{3,}?)(?:ando|iendo|ad[oa]s?|id[oa]s?|[aei]r|[aeo]s|[saeo])$/u, '$1')
      .replace('ie', 'e')
      .replace('ue', 'o')
      .replace(/z$/u, 'c')
      .replace(/y$/u, '');
  }
  return word
    .replace(/^(.{3,}?)(?:ing|ies|ied|es|ed|s|e|y)$/u, '$1')
    .replace(/(.)\1$/u, '$1')
    .replace(/v$/u, 'f')
    .replace(/y$/u, 'i');
}

// The words of a question that carry no search of their own.
export function searchTerms(query, lang) {
  const small = {
    zh: /怎么办|怎么样|怎么|怎样|如何|什么|哪里|哪儿|为什么|可以|应该|需要|想要|一个|我们|自己|制作|制造|方法|办法|[的了呢吗啊吧我你想]/gu,
    yue: /點樣|點算|點解|乜嘢|邊度|可以|應該|需要|想要|一個|我哋|自己|製作|方法|辦法|[嘅咗啲喺嗎呢呀咩我你想]/gu,
    es: ' a al como con cuando cual de del donde el en es hacer hago haz la las lo los me mi necesito o para por puedo que quiero se su sus tu un una unas uno unos y ',
    en: ' a an and are at be best by can do does for from get had has have how i in is it make makes making me my need not of on or the to want way ways what when where which with you your ',
  };
  const words = foldText(query)
    .replace(/(\p{Script=Han})(?=[^\p{Script=Han}\s])|([^\p{Script=Han}\s])(?=\p{Script=Han})/gu, '$1$2 ')
    .split(' ')
    .filter(Boolean);
  const terms = [];
  for (const word of words) {
    if (/\p{Script=Han}/u.test(word)) {
      const han = small[lang] instanceof RegExp ? small[lang] : small.zh;
      terms.push(...word.replace(han, ' ').split(' ').filter(Boolean));
    } else if (!(typeof small[lang] === 'string' ? small[lang] : small.en).includes(` ${word} `)) {
      terms.push(word);
    }
  }
  // "make" by itself is still a question; "how" is one that has only begun.
  return terms.length ? terms : words.filter((word) => word.length > 3);
}

// cards: [{ text, mark }], where text is already folded.
// Returns (query) => null for an empty box, or { hits: [index], close }.
export function makeSearch(cards, lang) {
  const isHan = (word) => /\p{Script=Han}/u.test(word);
  const shelf = cards.map(({ text, mark }) => {
    const words = text.split(' ');
    return { text, mark, words, stems: new Set(words.map((word) => stemWord(word, lang))) };
  });
  const has = (card, term) => {
    if (isHan(term)) return card.text.includes(term);
    const stem = stemWord(term, lang);
    return (
      card.stems.has(stem) ||
      card.words.some((word) => word.startsWith(term) || (stem.length > 3 && word.startsWith(stem)))
    );
  };
  // Chinese arrives without spaces. A run no card has whole is cut into the
  // longest pieces that some card does have.
  const pieces = (term) => {
    if (!isHan(term) || shelf.some((card) => card.text.includes(term))) return [term];
    const found = [];
    for (let at = 0; at < term.length; ) {
      let end = term.length;
      while (end > at + 1 && !shelf.some((card) => card.text.includes(term.slice(at, end)))) end -= 1;
      found.push(term.slice(at, end));
      at = end;
    }
    return found;
  };
  return (query) => {
    // a shelf mark finds its one guide, so IV·3 never also finds XIV·3
    const mark = foldText(query).match(/^([ivx]+) ?(\d+)$/u);
    if (mark) {
      const at = shelf.findIndex((card) => card.mark === `${mark[1]}.${mark[2]}`);
      return { hits: at < 0 ? [] : [at], close: false };
    }
    const terms = searchTerms(query, lang).flatMap(pieces);
    if (!terms.length) return null;
    const found = terms.map((term) => shelf.map((card) => has(card, term)));
    const every = shelf.map((_, i) => i).filter((i) => found.every((row) => row[i]));
    if (every.length || terms.length === 1) return { hits: every, close: false };
    // Nothing has every word. A rare word says more than a common one, and a
    // card must have at least half of what was asked.
    const weight = found.map((row) => {
      const count = row.filter(Boolean).length;
      return count ? Math.log(1 + shelf.length / count) : 0;
    });
    const score = shelf.map((_, i) =>
      found.filter((row) => row[i]).length * 2 < terms.length
        ? 0
        : found.reduce((sum, row, t) => sum + (row[i] ? weight[t] : 0), 0)
    );
    const best = Math.max(...score);
    return { hits: best ? score.flatMap((n, i) => (n >= best * 0.75 ? [i] : [])) : [], close: true };
  };
}

// The source a page needs, ready to stand inside a script element.
export const SEARCH_SOURCE = [foldText, stemWord, searchTerms, makeSearch].map(String).join('\n');
