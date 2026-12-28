// The disaster pages, laid out for someone who is frightened, in the dark, or on
// one bar of signal: what to do now comes first, nothing folds away, no script,
// no typeface to fetch. Words come from disasters.json and langs.json only.
import { homeFirst, placesOf } from './disasters.mjs';

// edition: what may be shown in this one language (see editionFor).
// signatureOf(part) is null in a draft. languagesFor(hazard, place) says where
// the same page exists, so the language switch never leads to nothing.
export function disasterPages(source, { esc, fill, page, oneMark, longDate, guideLink, signatureOf, languagesFor }) {
  const cites = (sources, numberOf) =>
    `<span class="help-cites">${[...new Set(sources.map(({ work }) => work))].map((work) => `<a href="#source-${esc(work)}">${numberOf(work)}</a>`).join(' ')}</span>`;

  const placeName = (id, code) => source.regions.find((region) => region.id === id).name[code];
  const places = placesOf(source);
  // A few home places are quick to read where they stand; more than that, and
  // the reader picks one instead of searching a list while the water rises.
  const FEW = 3;
  const chips = (items) => `<ul class="help-chips">${items.map(([href, name]) => `<li><a href="${href}">${esc(name)}</a></li>`).join('')}</ul>`;
  const pickPlace = (lang, hrefOf) => {
    const { own, others } = homeFirst(lang.code, places, ({ id }) => id);
    const link = ({ id, name }) => [hrefOf(id), name[lang.code]];
    const W = lang.strings.disasters;
    return `<nav class="help-where" id="where" aria-label="${esc(W.where)}"><p><strong>${esc(W.where)}</strong> ${esc(W.whereWhy)}</p>
${chips(own.map(link))}
<details><summary>${esc(W.otherPlaces)}</summary>${chips(others.map(link))}</details></nav>`;
  };
  const numbersOf = (region, code) =>
    region.emergency.length
      ? `<ul class="help-numbers">${region.emergency
          .map((line) => `<li><a href="tel:${esc(line.number.replace(/\s/gu, ''))}">${esc(line.number)}</a> ${esc(line.for[code])}</li>`)
          .join('')}</ul>`
      : '';

  // region: the place this copy of the page is for, or null.
  const hazardPage = (lang, hazard, region = null) => {
    const signature = signatureOf(hazard.id);
    const W = lang.strings.disasters;
    const code = lang.code;
    const quotes = new Map();
    const numberOf = (work) => {
      if (!quotes.has(work)) quotes.set(work, { number: quotes.size + 1, lines: [] });
      return quotes.get(work).number;
    };
    const cite = (sources) => {
      for (const { work, at, quote } of sources) {
        numberOf(work);
        const { lines } = quotes.get(work);
        if (!lines.some((line) => line.quote === quote)) lines.push({ at, quote });
      }
      return cites(sources, numberOf);
    };
    const placeRow = (row) =>
      `<div><dt>${esc(placeName(row.place, code))} <small>${esc(row.who[code])}</small></dt><dd>${esc(row.says[code])} ${cite(row.sources)}</dd></div>`;
    const anywhereElse = (found, label = W.otherwise) =>
      `<p><strong>${esc(label)}</strong> ${esc(found.elsewhere.says[code])} ${cite(found.elsewhere.sources)}</p>`;
    const choice = (found) => {
      if (!found) return '';
      if (region) {
        const row = found.rows.find(({ place }) => place === region.id);
        return `<div class="help-place">${row ? `<dl>${placeRow(row)}</dl>` : anywhereElse(found, fill(W.noneHere, { place: region.name[code] }))}</div>`;
      }
      const { own } = homeFirst(code, found.rows, ({ place }) => place);
      return `<div class="help-place">
${own.length && own.length <= FEW ? `<dl>${own.map(placeRow).join('\n')}</dl>` : `<p><a href="#where"><strong>${esc(W.pick)}</strong></a></p>`}
${anywhereElse(found)}
</div>`;
    };
    const everyPlace = () =>
      hazard.by_place.length
        ? `<section class="help-every" id="places"><h2>${esc(W.everyPlace)}</h2>
${hazard.by_place
          .map((found) => {
            const { own, others } = homeFirst(code, found.rows, ({ place }) => place);
            return `<h3><a href="#${found.part}-${found.step + 1}">${esc(found.about[code])}</a></h3>
<div class="help-place"><dl>${[...own, ...others].map(placeRow).join('\n')}</dl></div>`;
          })
          .join('\n')}</section>`
        : '';
    const step = (item, key, i) =>
      `<li id="${key}-${i + 1}">${esc(item.text[code])} ${cite(item.sources)}${choice(hazard.by_place.find(({ part, step }) => part === key && step === i))}</li>`;
    const part = (key, tag = 'ul') => `<section class="help-${key}" id="${key}">
<h2>${esc(W[key])}</h2>
<${tag}>${hazard[key].map((item, i) => step(item, key, i)).join('\n')}</${tag}>
</section>`;
    const body = `<article class="help-page">
<p class="crumb"><a href="/${code}/">${esc(lang.strings.home)}</a> / <a href="/${code}/disasters/">${esc(W.title)}</a>${
      region ? ` / <a href="/${code}/disasters/${region.id}/">${esc(region.name[code])}</a>` : ''
    }</p>
<header class="help-first">
${oneMark(hazard.id)}
<h1>${esc(hazard.title[code])}</h1>
<p>${esc(hazard.first[code])}</p>
</header>
${
      region
        ? `<div class="help-here"><p><strong>${esc(region.name[code])}</strong> <a href="/${code}/disasters/${hazard.id}/#where">${esc(W.change)}</a></p>
${numbersOf(region, code)}</div>
<p class="help-limit">${esc(W.limit)}</p>`
        : `${pickPlace(lang, (id) => `/${code}/disasters/${hazard.id}/${id}/`)}
<p class="help-limit">${esc(W.limit)} <a href="/${code}/disasters/#numbers">${esc(W.numbers)}</a></p>`
    }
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
${region ? (hazard.by_place.length ? `<p><a href="/${code}/disasters/${hazard.id}/#places">${esc(W.everyPlace)}</a></p>` : '') : everyPlace()}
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
    )} <a href="/${code}/disasters/${hazard.id}/${region ? `${region.id}/` : ''}card.txt">${esc(W.plain)}</a></p>
</article>`;
    return page({
      lang, title: region ? `${hazard.title[code]} · ${region.name[code]}` : hazard.title[code],
      path: `disasters/${hazard.id}/${region ? `${region.id}/` : ''}`, description: hazard.first[code], bodyClass: 'help-body', languages: languagesFor(hazard.id, region?.id),
      head: `<link rel="canonical" href="https://mindicraft.com/${code}/disasters/${hazard.id}/">`, body,
    });
  };

  // The same steps as a few kilobytes of plain text, to save, send or print.
  const card = (lang, hazard, region = null) => {
    const signature = signatureOf(hazard.id);
    const W = lang.strings.disasters;
    const code = lang.code;
    const choice = (key, i) => {
      const found = hazard.by_place.find(({ part, step }) => part === key && step === i);
      if (!found) return '';
      const row = ({ place, who, says }) => `\n   - ${placeName(place, code)} (${who[code]}): ${says[code]}`;
      const otherwise = (label) => `\n   - ${label} ${found.elsewhere.says[code]}`;
      if (region) {
        const here = found.rows.find(({ place }) => place === region.id);
        return here ? row(here) : otherwise(fill(W.noneHere, { place: region.name[code] }));
      }
      const { own, others } = homeFirst(code, found.rows, ({ place }) => place);
      return `${own.map(row).join('')}${otherwise(W.otherwise)}${others.map(row).join('')}`;
    };
    const part = (key) => `${W[key].toUpperCase()}\n${hazard[key].map((item, i) => `${i + 1}. ${item.text[code]}${choice(key, i)}`).join('\n')}\n`;
    const here = region ? `\n${region.name[code]}: ${region.emergency.map((line) => `${line.number} (${line.for[code]})`).join(' · ')}\n` : '';
    return `${hazard.title[code]}\n${hazard.first[code]}\n${here}\n${W.limit}\n\n${['now', 'trapped', 'helping', 'never', 'signs', 'before', 'after'].map(part).join('\n')}
https://mindicraft.com/${code}/disasters/${hazard.id}/${region ? `${region.id}/` : ''}
${signature ? fill(W.signed, { date: longDate(code, signature.reviewed_at), due: longDate(code, signature.next_review_due) }) : W.unsigned}\n`;
  };

  const regionHtml = (lang, region) => {
    const W = lang.strings.disasters;
    const code = lang.code;
    return `<details class="help-region" id="${esc(region.id)}">
<summary>${esc(region.name[code])}${region.emergency.length ? ` <b>${esc(region.emergency[0].number)}</b>` : ''}</summary>
<div>
${numbersOf(region, code)}
${regionBody(lang, region)}
${places.includes(region) ? `<p><a href="/${code}/disasters/${region.id}/">${esc(fill(W.allFor, { place: region.name[code] }))}</a></p>` : ''}
</div>
</details>`;
  };
  const regionBody = (lang, region) => {
    const W = lang.strings.disasters;
    const code = lang.code;
    return `${region.text_or_deaf ? `<p><strong>${esc(W.deaf)}</strong> ${esc(region.text_or_deaf[code])}</p>` : ''}
${
  region.warnings.length
    ? `<dl>${region.warnings
        .map((warning) => `<div><dt>${esc(warning.name)}</dt><dd>${esc(warning.means[code])} <strong>${esc(warning.do[code])}</strong></dd></div>`)
        .join('\n')}</dl>`
    : ''
}
<ul class="help-official">${region.official
      .map((door) => `<li><a href="${esc(door.url)}" rel="external">${esc(door.label)}</a>. ${esc(door.purpose[code])}</li>`)
      .join('')}</ul>`;
  };

  const indexPage = (lang, here = null) => {
    const signature = signatureOf('places');
    const W = lang.strings.disasters;
    const code = lang.code;
    const tile = (href, mark, name) => `<li><a href="${href}">${mark}<span>${esc(name)}</span></a></li>`;
    return page({
      lang, title: here ? `${W.title} · ${here.name[code]}` : W.title, path: `disasters/${here ? `${here.id}/` : ''}`, description: W.lede, bodyClass: 'help-body', languages: languagesFor(null, here?.id),
      head: `<link rel="canonical" href="https://mindicraft.com/${code}/disasters/">`,
      body: `<article class="help-page">
<header class="help-first">
${oneMark('disasters')}
<h1>${esc(W.title)}</h1>
<p>${esc(here ? here.name[code] : W.lede)}</p>
</header>
${
        here
          ? `<div class="help-here"><p><strong>${esc(here.name[code])}</strong> <a href="/${code}/disasters/#where">${esc(W.change)}</a></p>
${numbersOf(here, code)}</div>`
          : pickPlace(lang, (id) => `/${code}/disasters/${id}/`)
      }
<nav class="help-plan" aria-label="${esc(W.title)}"><ul>
${source.hazards.map((hazard) => tile(`/${code}/disasters/${hazard.id}/${here ? `${here.id}/` : ''}`, oneMark(hazard.id), hazard.title[code])).join('\n')}
${tile('/wildfire/', oneMark('fire'), W.wildfire)}
</ul></nav>
<p class="help-limit">${esc(W.limit)}</p>
<section id="numbers">
<h2>${esc(W.numbers)}</h2>
${here ? `<div class="help-region-body">${regionBody(lang, here)}</div>` : `<p>${esc(W.numbersLede)}</p>`}
${here ? '' : Object.values(homeFirst(code, source.regions, ({ id }) => id)).flat().map((region) => regionHtml(lang, region)).join('\n')}
</section>
<p class="help-signed">${esc(
        signature
          ? fill(W.signed, { date: longDate(code, signature.reviewed_at), due: longDate(code, signature.next_review_due) })
          : W.unsigned
      )}</p>
</article>`,
    });
  };

  return { hazardPage, indexPage, card };
}
