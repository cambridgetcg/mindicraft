// The disaster pages, laid out for someone who is frightened, in the dark, or on
// one bar of signal: what to do now comes first, nothing folds away, no script,
// no typeface to fetch. Words come from disasters.json and langs.json only.

export function disasterPages(DISASTERS, { esc, fill, page, oneMark, longDate, guideLink, signature }) {
  const { source } = DISASTERS;
  const cites = (sources, numberOf) =>
    `<span class="help-cites">${[...new Set(sources.map(({ work }) => work))].map((work) => `<a href="#source-${esc(work)}">${numberOf(work)}</a>`).join(' ')}</span>`;

  const hazardPage = (lang, hazard) => {
    const W = lang.strings.disasters;
    const code = lang.code;
    const quotes = new Map();
    const numberOf = (work) => {
      if (!quotes.has(work)) quotes.set(work, { number: quotes.size + 1, lines: [] });
      return quotes.get(work).number;
    };
    const step = (item) => {
      for (const { work, at, quote } of item.sources) {
        numberOf(work);
        const { lines } = quotes.get(work);
        if (!lines.some((line) => line.quote === quote)) lines.push({ at, quote });
      }
      return `<li>${esc(item.text[code])} ${cites(item.sources, numberOf)}</li>`;
    };
    const part = (key, tag = 'ul') => `<section class="help-${key}" id="${key}">
<h2>${esc(W[key])}</h2>
<${tag}>${hazard[key].map(step).join('\n')}</${tag}>
</section>`;
    const body = `<article class="help-page">
<p class="crumb"><a href="/${code}/">${esc(lang.strings.home)}</a> / <a href="/${code}/disasters/">${esc(W.title)}</a></p>
<header class="help-first">
${oneMark(hazard.id)}
<h1>${esc(hazard.title[code])}</h1>
<p>${esc(hazard.first[code])}</p>
</header>
<p class="help-limit">${esc(W.limit)} <a href="/${code}/disasters/#numbers">${esc(W.numbers)}</a></p>
${part('now', 'ol')}
${part('trapped', 'ol')}
${part('helping')}
${part('never')}
${part('signs')}
${part('before')}
${part('after')}
${
  hazard.differs.length
    ? `<section class="help-differs"><h2>${esc(W.differs)}</h2><ul>${hazard.differs.map((line) => `<li>${esc(line[code])}</li>`).join('\n')}</ul></section>`
    : ''
}
${hazard.guides.length ? `<p class="help-guides"><strong>${esc(W.inBook)}</strong> ${hazard.guides.map((slug) => guideLink(code, slug)).join(' · ')}</p>` : ''}
<section class="help-sources" id="sources">
<h2>${esc(W.sources)}</h2>
<p>${esc(fill(W.checked, { date: longDate(code, source.checked_at) }))}</p>
<ol>${[...quotes]
      .map(([id, { lines }]) => {
        const work = source.works[id];
        return `<li id="source-${esc(id)}"><a href="${esc(work.page_url)}" rel="external"><cite lang="${esc(work.language)}">${esc(work.title)}</cite></a>, ${esc(work.creator)}, ${esc(work.year)}
${lines.map((line) => `<q lang="${esc(work.language)}">${esc(line.quote)}</q>`).join('\n')}</li>`;
      })
      .join('\n')}</ol>
</section>
<p class="help-signed">${esc(
      signature
        ? fill(W.signed, { date: longDate(code, signature.reviewed_at), due: longDate(code, signature.next_review_due) })
        : W.unsigned
    )} <a href="/${code}/disasters/${hazard.id}/card.txt">${esc(W.plain)}</a></p>
</article>`;
    return page({
      lang, title: hazard.title[code], path: `disasters/${hazard.id}/`, description: hazard.first[code], bodyClass: 'help-body',
      head: `<link rel="canonical" href="https://mindicraft.com/${code}/disasters/${hazard.id}/">`, body,
    });
  };

  // The same steps as a few kilobytes of plain text, to save, send or print.
  const card = (lang, hazard) => {
    const W = lang.strings.disasters;
    const code = lang.code;
    const part = (key) => `${W[key].toUpperCase()}\n${hazard[key].map((item, i) => `${i + 1}. ${item.text[code]}`).join('\n')}\n`;
    return `${hazard.title[code]}\n${hazard.first[code]}\n\n${W.limit}\n\n${['now', 'trapped', 'helping', 'never', 'signs', 'before', 'after'].map(part).join('\n')}
https://mindicraft.com/${code}/disasters/${hazard.id}/
${signature ? fill(W.signed, { date: longDate(code, signature.reviewed_at), due: longDate(code, signature.next_review_due) }) : W.unsigned}\n`;
  };

  const regionHtml = (lang, region) => {
    const W = lang.strings.disasters;
    const code = lang.code;
    return `<details class="help-region" id="${esc(region.id)}">
<summary>${esc(region.name[code])}${region.emergency.length ? ` <b>${esc(region.emergency[0].number)}</b>` : ''}</summary>
<div>
${
  region.emergency.length
    ? `<ul class="help-numbers">${region.emergency
        .map((line) => `<li><a href="tel:${esc(line.number.replace(/\s/gu, ''))}">${esc(line.number)}</a> ${esc(line.for[code])}</li>`)
        .join('')}</ul>`
    : ''
}
${region.text_or_deaf ? `<p><strong>${esc(W.deaf)}</strong> ${esc(region.text_or_deaf[code])}</p>` : ''}
${
  region.warnings.length
    ? `<dl>${region.warnings
        .map((warning) => `<div><dt>${esc(warning.name)}</dt><dd>${esc(warning.means[code])} <strong>${esc(warning.do[code])}</strong></dd></div>`)
        .join('\n')}</dl>`
    : ''
}
<ul class="help-official">${region.official
      .map((door) => `<li><a href="${esc(door.url)}" rel="external">${esc(door.label)}</a>. ${esc(door.purpose[code])}</li>`)
      .join('')}</ul>
</div>
</details>`;
  };

  const indexPage = (lang) => {
    const W = lang.strings.disasters;
    const code = lang.code;
    const tile = (href, mark, name) => `<li><a href="${href}">${mark}<span>${esc(name)}</span></a></li>`;
    return page({
      lang, title: W.title, path: 'disasters/', description: W.lede, bodyClass: 'help-body',
      head: `<link rel="canonical" href="https://mindicraft.com/${code}/disasters/">`,
      body: `<article class="help-page">
<header class="help-first">
${oneMark('disasters')}
<h1>${esc(W.title)}</h1>
<p>${esc(W.lede)}</p>
</header>
<nav class="help-plan" aria-label="${esc(W.title)}"><ul>
${source.hazards.map((hazard) => tile(`/${code}/disasters/${hazard.id}/`, oneMark(hazard.id), hazard.title[code])).join('\n')}
${tile('/wildfire/', oneMark('fire'), W.wildfire)}
</ul></nav>
<p class="help-limit">${esc(W.limit)}</p>
<section id="numbers">
<h2>${esc(W.numbers)}</h2>
<p>${esc(W.numbersLede)}</p>
${source.regions.map((region) => regionHtml(lang, region)).join('\n')}
</section>
</article>`,
    });
  };

  return { hazardPage, indexPage, card };
}
