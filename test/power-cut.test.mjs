import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { POWER_CUT_FILES, POWER_CUT_LANGUAGES, checkPowerCut, digestOf, openPowerCut } from '../guide/power-cut.mjs';
import { signedPowerCut } from '../guide/power-cut-sign.mjs';
import worker, { POWER_CUT_MARK, powerCutNow } from '../guide/xenia-worker.js';

const GUIDE = join(dirname(dirname(fileURLToPath(import.meta.url))), 'guide');
const committed = { source: readFileSync(join(GUIDE, POWER_CUT_FILES.source), 'utf8'), receipt: readFileSync(join(GUIDE, POWER_CUT_FILES.receipt), 'utf8') };
const edition = JSON.parse(committed.source);
const dayFrom = (date, days) => new Date(Date.parse(`${date}T00:00:00.000Z`) + days * 86_400_000).toISOString().slice(0, 10);
const escaped = (text) => text.replace(/&/gu, '&amp;').replace(/"/gu, '&quot;');

// A pretend signature, in memory only: nothing here is written to a file. Every
// page counts as opened that day, whatever waits in the committed edition.
const today = '2026-12-28';
const due = dayFrom(today, 31);
const pretend = signedPowerCut(committed.source.replace(/("observed_at":\s*)"[^"]*"/gu, `$1"${today}"`), { today, by: 'A pretend reader in a test' });
const shelf = ({ text = pretend.text, receipt = pretend.receipt, on = today } = {}) =>
  openPowerCut({ read: (name) => Buffer.from({ [POWER_CUT_FILES.source]: text, [POWER_CUT_FILES.receipt]: receipt }[name]), today: on });
const open = shelf();

test('the committed edition keeps every rule, and is closed until a person signs it', () => {
  assert.doesNotThrow(() => checkPowerCut(edition));
  const receipt = JSON.parse(committed.receipt);
  const now = openPowerCut({ read: (name) => readFileSync(join(GUIDE, name)), today: receipt.reviewed_at ?? today });
  if (receipt.reviewed_at === null) {
    assert.equal(now.open, false);
    assert.equal(now.reason, 'no person has signed it yet');
    assert.deepEqual([edition.reviewed_at, edition.next_review_due, receipt.next_review_due, receipt.reviewed_by], [null, null, null, null]);
  } else assert.equal(now.open, true, now.reason);
});

test('a signature that fits opens the page, up to and on its last day', () => {
  assert.equal(open.open, true, open.reason);
  assert.equal(open.digest, digestOf(Buffer.from(pretend.text)));
  assert.match(open.note, new RegExp(`signed on ${today}, .* until ${due}`, 'u'));
  assert.equal(shelf({ on: due }).open, true);
});

test('any other state closes the page, says why in one line, and never throws', () => {
  const changedReceipt = (change) => {
    const receipt = JSON.parse(pretend.receipt);
    change(receipt);
    return JSON.stringify(receipt);
  };
  // The dates in the page can be made to differ only by signing other bytes.
  const signOther = (text) => ({ text, receipt: changedReceipt((receipt) => (receipt.sources[POWER_CUT_FILES.source] = digestOf(Buffer.from(text)))) });
  const stale = JSON.parse(pretend.text);
  stale.sources[3].observed_at = dayFrom(today, -32);
  const bent = JSON.parse(pretend.text);
  bent.boxes[0].now.en = 'Open a window.';
  for (const [name, state, reason] of [
    ['never signed', { text: committed.source, receipt: changedReceipt((receipt) => Object.assign(receipt, { reviewed_at: null, next_review_due: null, reviewed_by: null, sources: { [POWER_CUT_FILES.source]: null } })) }, /^no person has signed it yet$/u],
    ['signed by nobody', { receipt: changedReceipt((receipt) => (receipt.reviewed_by = null)) }, /no person has signed/u],
    ['ran out', { on: dayFrom(due, 1) }, new RegExp(`ran out on ${due}`, 'u')],
    ['one byte changed', { text: pretend.text.replace('Drink water often.', 'Drink water often!') }, /changed after it was signed/u],
    ['a space added', { text: `${pretend.text} ` }, /changed after it was signed/u],
    ['dated tomorrow', { on: dayFrom(today, -1) }, /still to come/u],
    ['good for a year', { receipt: changedReceipt((receipt) => (receipt.next_review_due = dayFrom(today, 365))) }, /within 62 days/u],
    ['two sets of dates', signOther(pretend.text.replace(`"next_review_due": "${due}"`, `"next_review_due": "${dayFrom(due, 1)}"`)), /next_review_due differs/u],
    ['a page not opened lately', signOther(JSON.stringify(stale)), /was not opened within 31 days/u],
    ['an unsafe line under a good signature', signOther(JSON.stringify(bent)), /boxes\.ill\.now\.en must say/u],
    ['no receipt file', { receipt: undefined }, /./u],
    ['a receipt that is not JSON', { receipt: 'signed, honestly' }, /JSON/u],
    ['another receipt', { receipt: changedReceipt((receipt) => (receipt.schema_version = 'mindicraft.wildfire-review/1')) }, /not one this build knows/u],
    ['an extra field', { receipt: changedReceipt((receipt) => (receipt.override = true)) }, /unknown field override/u],
  ]) {
    const files = { [POWER_CUT_FILES.source]: pretend.text, [POWER_CUT_FILES.receipt]: pretend.receipt };
    if ('text' in state) files[POWER_CUT_FILES.source] = state.text;
    if ('receipt' in state) files[POWER_CUT_FILES.receipt] = state.receipt;
    const closed = openPowerCut({ read: (file) => Buffer.from(files[file]), today: state.on ?? today });
    assert.equal(closed.open, false, name);
    assert.match(closed.reason, reason, name);
    assert.match(closed.note, /^power-cut: left out of this build, with its data and every link to it: .+$/u, name);
    assert.deepEqual(Object.keys(closed).sort(), ['note', 'open', 'reason'], `${name}: nothing to publish by mistake`);
  }
});

test('the four boxes come first in every language, and are never folded', () => {
  for (const code of POWER_CUT_LANGUAGES) {
    const { body, text } = open.pages[code];
    const order = [...body.matchAll(/ id="([a-z-]+)"(?: aria-labelledby| class|>)/gu)].map(([, id]) => id);
    const at = (part) => body.indexOf(part);
    const boxes = edition.boxes.map(({ now }) => at(`<strong>${escaped(now[code])}</strong>`));
    assert.ok(boxes.every((here, i) => here > (boxes[i - 1] ?? 0)), `${code}: ill, gas, machine, cable`);
    assert.ok(boxes[3] < at('<details'), `${code}: nothing folded stands before or around the boxes`);
    assert.ok(boxes[3] < at('<nav'), code);
    assert.ok(at('href="tel:') > boxes[3] && at('href="tel:') < at('<nav'), `${code}: a number to call right under them`);
    assert.deepEqual(
      order.filter((id) => [...edition.sections.map((section) => section.id), 'say', 'numbers'].includes(id)),
      ['first-minutes', 'first-hours', 'cold', 'heat', 'phone-car', 'medicine', 'power-back', 'say', 'numbers'],
      `${code}: the order of the parts`
    );
    const lines = text.split('\n');
    assert.equal(lines[2], `1. ${edition.boxes[0].title[code]}`, `${code}: the plain text starts the same way`);
    assert.equal(lines[3], edition.boxes[0].now[code]);
  }
});

test('the first box says to go out, then what it may be, then what never to use indoors', () => {
  const [ill] = edition.boxes;
  const [signs, door] = ill.more;
  for (const code of POWER_CUT_LANGUAGES) {
    const { body, text } = open.pages[code];
    const box = body.slice(body.indexOf('id="ill"'), body.indexOf('</section>'));
    const words = [ill.title, ill.now, signs.text, edition.never_indoors.text, door.text].map((line) => line[code]);
    for (const [where, whole, write] of [['page', box, escaped], ['plain text', text, String]]) {
      const places = words.map((line) => whole.indexOf(write(line)));
      assert.ok(places.every((here, i) => here > (places[i - 1] ?? -1)), `${code}, ${where}: ${places}`);
    }
    assert.ok(box.includes(`id="never-indoors">${escaped(edition.never_indoors.text[code])}`), code);
  }
});

test('every box leads to the emergency numbers, and gas has numbers of its own', () => {
  const gas = (place) => place.numbers.filter(({ use }) => use === 'gas');
  for (const code of POWER_CUT_LANGUAGES) {
    const { body, text } = open.pages[code];
    const boxes = body.split('<section class="power-cut-box"').slice(1);
    assert.equal(boxes.length, 4);
    for (const box of boxes) assert.ok(box.slice(0, box.indexOf('</section>')).includes(`href="#call-title">${edition.words.call[code]}</a>`), code);
    const call = body.slice(body.indexOf('class="power-cut-call"'), body.indexOf('class="power-cut-from"'));
    const top = text.slice(text.indexOf(edition.words.call[code]), text.indexOf(edition.boundary[code]));
    for (const id of edition.places_first[code])
      for (const { call: number, display } of gas(edition.places.find((place) => place.id === id))) assert.ok(call.includes(`href="${number}"`) && top.includes(display), `${code}: ${display}`);
  }
  // The list above says "UK" for 999. The gas list must not: Northern Ireland has another number.
  const gasList = open.pages.en.body.match(/<h3>Smell of gas<\/h3>\n(<ul>.*<\/ul>)/u)[1].replace(/<[^>]+>/gu, ' ').replace(/\s+/gu, ' ').trim();
  assert.equal(gasList, 'Great Britain 0800 111 999 Northern Ireland 0800 002 001 Ireland 1800 20 50 50');
  // Each of these was read on the page of the gas network or the government.
  assert.deepEqual(
    Object.fromEntries(edition.places.filter((place) => gas(place).length).map((place) => [place.id, gas(place).map(({ display }) => display)])),
    { 'great-britain': ['0800 111 999'], 'northern-ireland': ['0800 002 001'], ireland: ['1800 20 50 50'], singapore: ['1800 752 1800'], 'hong-kong': ['2880 6999'] }
  );
});

test('the page keeps one place for the notice that its review ran out, and the data brings the words', () => {
  assert.deepEqual([open.api.review.reviewed_at, open.api.review.next_review_due], [today, due]);
  for (const code of POWER_CUT_LANGUAGES) {
    const { body } = open.pages[code];
    assert.equal(body.split(POWER_CUT_MARK).length, 2, code);
    // Under the whole first box, so that it pushes nothing in there off a small screen.
    const [first, others] = body.split(POWER_CUT_MARK);
    assert.match(first, /<\/h1>\n<div class="power-cut-boxes">\n<section class="power-cut-box" id="ill"[\s\S]*<\/section>\n$/u, code);
    assert.ok(first.includes(escaped(edition.never_indoors.text[code])), code);
    assert.match(others, /^\n<section class="power-cut-box" id="gas"/u, code);
    assert.doesNotMatch(open.api.review.past[code], /[{}]/u, code);
    assert.match(open.api.review.past[code], /28/u, `${code}: the day it ran out`);
    assert.ok(!body.includes(open.api.review.past[code]), `${code}: not before that day`);
  }
});

test('every line, number and source stands on the page and in the plain text, without script', () => {
  const calls = edition.places.flatMap(({ numbers }) => numbers.map(({ call }) => call).filter(Boolean));
  for (const code of POWER_CUT_LANGUAGES) {
    const { body, text } = open.pages[code];
    assert.doesNotMatch(body, /<script|\son[a-z]+=|hidden/u, code);
    // Only the sources are folded, and every folded part has a name to press.
    const unfolded = body.replace(/<details[\s\S]*?<\/details>/gu, '');
    for (const section of edition.sections)
      for (const step of section.steps) {
        assert.ok(unfolded.includes(`<li id="${section.id}-${step.id}">${escaped(step.text[code])}</li>`), `${code}: ${step.id}`);
        assert.ok(text.includes(step.text[code]), `${code}, plain text: ${step.id}`);
      }
    for (const { text: words } of [edition.never_indoors, ...edition.say]) assert.ok(unfolded.includes(escaped(words[code])) && text.includes(words[code]), code);
    assert.ok(unfolded.includes(escaped(edition.boundary[code])) && text.includes(edition.boundary[code]), `${code}: says what it does not know`);
    const numbers = unfolded.slice(unfolded.indexOf('id="numbers"'));
    assert.deepEqual([...numbers.matchAll(/href="(tel:\d+)"/gu)].map(([, call]) => call).sort(), calls.toSorted(), `${code}: every number can be called`);
    for (const { display } of edition.places.flatMap((place) => place.numbers)) if (display) assert.ok(text.includes(display), `${code}, plain text: ${display}`);
    for (const { url } of edition.sources) assert.ok(body.includes(`href="${escaped(url)}"`) && text.includes(url), `${code}: ${url}`);
    assert.equal(body.split('<details').length - 1, edition.sections.length + 2, code);
    assert.doesNotMatch(body, /<details[^>]*>(?!<summary>)/u, code);
  }
});

test('a language shows the places its readers are likely to need first, and all the others after them', () => {
  for (const code of POWER_CUT_LANGUAGES) {
    const { body } = open.pages[code];
    const places = [...body.matchAll(/<li id="place-([a-z-]+)">/gu)].map(([, id]) => id);
    assert.deepEqual(places.slice(0, edition.places_first[code].length), edition.places_first[code]);
    assert.deepEqual(places.toSorted(), edition.places.map(({ id }) => id).sort());
  }
  assert.equal(edition.places_first.zh[0], 'mainland-china');
  assert.equal(edition.places_first.yue[0], 'hong-kong');
  assert.equal(edition.places_first.es[0], 'spain');
});

test('the data carries the signed edition whole, with its sources and digest', () => {
  assert.deepEqual(open.api.edition, JSON.parse(pretend.text));
  assert.equal(open.api.provenance.source_digest, open.digest);
  assert.equal(open.api.schema_version, 'mindicraft.power-cut-api/1');
  assert.ok(edition.sources.length > 60);
  for (const source of edition.sources) assert.match(source.url, /^https:\/\//u);
});

test('an edit that takes the safety out of a line is refused', () => {
  const step = (copy, section, id) => copy.sections.find((entry) => entry.id === section).steps.find((entry) => entry.id === id);
  const below = (copy, box, id) => copy.boxes.find((entry) => entry.id === box).more.find((entry) => entry.id === id);
  // Moves one step of a part to stand right after another.
  const after = (copy, section, id, other) => {
    const { steps } = copy.sections.find((entry) => entry.id === section);
    const [moved] = steps.splice(steps.findIndex((entry) => entry.id === id), 1);
    steps.splice(steps.findIndex((entry) => entry.id === other) + 1, 0, moved);
  };
  for (const [name, change, reason] of [
    ['go back in', (copy) => (copy.boxes[0].now.en = copy.boxes[0].now.en.replace(/Do not go back in.*/u, 'Go back in when you feel better.')), /must say: Do not go back in/u],
    ['the machine box first', (copy) => copy.boxes.reverse(), /boxes must stay in this order/u],
    ['a window is enough', (copy) => (copy.never_indoors.text.es = 'Nunca uses una barbacoa dentro de casa con la ventana cerrada.'), /never_indoors\.es must say/u],
    ['two metres', (copy) => (copy.boxes[3].now.zh = copy.boxes[3].now.zh.replace('10', '2')), /same numbers|must say/u],
    ['out of the car', (copy) => (below(copy, 'cable', 'car').text.en = 'Touching your car: get out and walk away.'), /boxes\.cable\.car\.en must say: stay in the car/u],
    ['a switch in the gas', (copy) => (copy.boxes[1].now.es = 'Apaga la luz y salgan todos.'), /boxes\.gas\.now\.es must say/u],
    ['the smell of gas left out', (copy) => copy.boxes.splice(1, 1), /boxes must stay in this order: ill, gas, machine, cable/u],
    ['the signs after the door', (copy) => copy.boxes[0].more.reverse(), /boxes\.ill\.more must stay in this order/u],
    ['another time in translation', (copy) => (step(copy, 'first-hours', 'fridge-food').text.yue = step(copy, 'first-hours', 'fridge-food').text.yue.replace('4', '8')), /same numbers as the English/u],
    ['bleach', (copy) => (step(copy, 'first-hours', 'boil-water').text.en += ' Or add bleach.'), /leaves out on purpose/u],
    ['food on the balcony', (copy) => (step(copy, 'first-hours', 'keep-shut').text.en += ' In winter, keep food outdoors.'), /leaves out on purpose/u],
    ['stop a medicine', (copy) => (step(copy, 'medicine', 'fridge-medicine').text.en += ' Throw it away after a night.'), /must not tell anyone to stop or throw away/u],
    ['stop a medicine, in Spanish', (copy) => (step(copy, 'medicine', 'fridge-medicine').text.es += ' Si se calientan, tíralas.'), /must not tell anyone to stop or throw away/u],
    ['a dose is skipped', (copy) => (step(copy, 'medicine', 'ask-pharmacist').text.zh = '先别吃，打电话问药剂师。'), /must say/u],
    ['live information', (copy) => (copy.boundary.en = 'Your power will be back soon.'), /boundary\.en must say/u],
    ['a link that rings another number', (copy) => (copy.places[0].numbers[0].call = 'tel:900'), /must ring the number that is shown/u],
    ['a place without an emergency number', (copy) => (copy.places[2].numbers = copy.places[2].numbers.filter(({ use }) => use !== 'danger')), /no number for danger to life/u],
    ['staying with someone who cannot be moved', (copy) => (below(copy, 'ill', 'cannot-move').text.en = 'Someone you cannot move: open the windows and stay with them.'), /boxes\.ill\.cannot-move\.en must say/u],
    ['waiting at home in the cold', (copy) => (below(copy, 'ill', 'cold-outside').text.yue = '出面好凍？返屋企等。'), /boxes\.ill\.cold-outside\.yue must say/u],
    ['a big line at ten metres', (copy) => (below(copy, 'cable', 'tower').text.es = 'Si es una línea de una torre: 30 pies como mínimo, y 100 mejor.'), /boxes\.cable\.tower\.es must say/u],
    ['cold first, fumes later', (copy) => after(copy, 'cold', 'fumes-first', 'too-cold-wait'), /sections\.cold\.steps must stay in this order/u],
    ['heat first, fumes later', (copy) => after(copy, 'heat', 'fumes-first', 'heatstroke-wait'), /sections\.heat\.steps must stay in this order/u],
    ['fumes that wait indoors', (copy) => (step(copy, 'cold', 'fumes-first').text.zh = '先当作一氧化碳中毒：打开窗，再打急救电话。'), /sections\.cold\.fumes-first\.zh must say/u],
    ['a cold person kept where a fire has been on', (copy) => (step(copy, 'cold', 'too-cold').text.en = step(copy, 'cold', 'too-cold').text.en.replace(/ But if .*/u, '')), /sections\.cold\.too-cold\.en must say/u],
    ['a chilled person sent out because of an electric heater', (copy) => (step(copy, 'cold', 'fumes-first').text.en = step(copy, 'cold', 'fumes-first').text.en.replace('anything that burns gas, oil, paraffin, kerosene, wood, coal or charcoal', 'a heater')), /must say: anything that burns gas/u],
    ['fumes from next door ruled out by an electric heater', (copy) => (step(copy, 'cold', 'fumes-first').text.en = step(copy, 'cold', 'fumes-first').text.en.replace(', but if an alarm sounds or several are ill, get out', '')), /must say: Electric heaters make no fumes, but if an alarm sounds/u],
    ['the same, in Chinese', (copy) => (step(copy, 'cold', 'too-cold').text.zh = step(copy, 'cold', 'too-cold').text.zh.replace('任何烧燃气、煤油、柴油、木柴、煤或木炭的东西', '取暖器')), /sections\.cold\.too-cold\.zh must say/u],
    ['nobody told that electric heaters are safe', (copy) => (step(copy, 'cold', 'fumes-first').text.es = step(copy, 'cold', 'fumes-first').text.es.replace(/ Los aparatos eléctricos.*/u, '')), /must say: no producen monóxido, pero si suena una alarma/u],
    ['too long without dialysis', (copy) => (step(copy, 'medicine', 'dialysis').text.es = step(copy, 'medicine', 'dialysis').text.es.replace(/ Si te falta el aire.*/u, '')), /must say: Si te falta el aire/u],
    ['smoking beside the oxygen', (copy) => (step(copy, 'medicine', 'oxygen').text.en = step(copy, 'medicine', 'oxygen').text.en.replace(', and no smoking', '')), /must say: no smoking/u],
    ['cooling down beside the charcoal', (copy) => (step(copy, 'heat', 'too-hot').text.yue = step(copy, 'heat', 'too-hot').text.yue.replace('，亦冇嘢燒緊', '')), /sections\.heat\.too-hot\.yue must say/u],
    ['an oxygen machine that waits', (copy) => (step(copy, 'power-back', 'others-wait').text.en = 'Wait 10 to 15 minutes before the other appliances.'), /must say: ordinary appliances/u],
    ['a covered face', (copy) => (step(copy, 'cold', 'too-cold-wait').text.yue = step(copy, 'cold', 'too-cold-wait').text.yue.replace('塊面要露出嚟', '冚住塊面')), /must say: 塊面要露出嚟/u],
    ['a cot beside the fire', (copy) => (step(copy, 'cold', 'baby-sleep').text.es = step(copy, 'cold', 'baby-sleep').text.es.replace('ni la cuna al lado de', 'y pon la cuna al lado de')), /must say: ni la cuna al lado/u],
    ['only water is forbidden', (copy) => (step(copy, 'heat', 'heatstroke-wait').text.zh = step(copy, 'heat', 'heatstroke-wait').text.zh.replace('什么都不要喂他喝', '不要喂水')), /must say: 什么都不要喂他喝/u],
    ['a generator brought in from the rain', (copy) => (step(copy, 'first-hours', 'generator').text.en = step(copy, 'first-hours', 'generator').text.en.replace(', but still outdoors', '')), /must say: still outdoors/u],
    ['frozen insulin is used', (copy) => (step(copy, 'medicine', 'fridge-medicine').text.en = 'Insulin that has frozen: let it thaw, then use it.'), /sections\.medicine\.fridge-medicine\.en must say/u],
    ['nobody to ring for insulin', (copy) => (step(copy, 'medicine', 'ask-pharmacist').text.es = step(copy, 'medicine', 'ask-pharmacist').text.es.replace(/ Si no tienes insulina.*/u, '')), /must say: nadie contesta, llama a emergencias/u],
    ['dialysis can wait', (copy) => (step(copy, 'medicine', 'dialysis').text.zh = '做透析的人：等来电再说。'), /sections\.medicine\.dialysis\.zh must say/u],
    ['a fire to go back to', (copy) => (step(copy, 'power-back', 'fire').text.zh = '冒烟或起火：所有人出去，不要回头，打火警电话。'), /sections\.power-back\.fire\.zh must say/u],
    ['the notice sends a reader away from the boxes', (copy) => (copy.words.past.en = 'The review of this page ran out on {due}. Go by the official pages it links to.'), /words\.past\.en must say: In danger, follow the first four points/u],
    ['a missing language', (copy) => delete copy.say[0].text.yue, /is missing yue/u],
    ['a line without a source', (copy) => (step(copy, 'cold', 'layers').source_ids = []), /must name its sources/u],
    ['a source that is not there', (copy) => step(copy, 'cold', 'layers').source_ids.push('hearsay'), /missing source hearsay/u],
    ['a source nobody cites', (copy) => copy.sources.push({ ...copy.sources[0], id: 'spare' }), /never cited/u],
    ['a plain http page', (copy) => (copy.sources[0].url = copy.sources[0].url.replace('https:', 'http:')), /clean https address/u],
    ['a tracking code', (copy) => (copy.sources[0].url += '?utm_source=x'), /tracking code/u],
    ['a terminal code in an address', (copy) => (copy.sources[0].url += '\u001b[2J'), /sources\[0\]\.url contains markup or control text/u],
    ['a new line in an address', (copy) => (copy.sources[0].url += '\n'), /sources\[0\]\.url must be/u],
    ['more than a date', (copy) => (copy.sources[0].page_date = `${copy.sources[0].page_date}\u001b[2J signed`), /page_date must be a year, a month or a day/u],
    ['a local name with a hidden character', (copy) => (copy.sources[1].publisher_local.zh += '\u202e'), /publisher_local\.zh contains markup or control text/u],
    ['a local name in one script only', (copy) => delete copy.sources[1].publisher_local.yue, /publisher_local is missing yue/u],
    ['markup', (copy) => (copy.title.en = '<b>Power cut</b>'), /markup/u],
    ['a step left out', (copy) => copy.sections[1].steps.splice(5, 1), /must stay in this order/u],
  ]) {
    const copy = structuredClone(edition);
    change(copy);
    assert.throws(() => checkPowerCut(copy), reason, name);
  }
});

test('no order of reading keeps someone poisoned indoors', () => {
  // Whichever line of these parts a reader starts at, fumes send them out.
  const parts = Object.fromEntries(edition.sections.map(({ id, steps }) => [id, steps]));
  const OUT = {
    en: /everyone outside|not in a home that may have fumes|no generator or engine nearby and nothing burning/u,
    zh: /所有人(?:马上到屋外|先到屋外)|不要在家里等|没有发电机、发动机，也没有东西在烧/u,
    yue: /所有人(?:即刻)?出去屋外|唔好喺屋企等|冇發電機、引擎，亦冇嘢燒緊/u,
    es: /todos al aire libre|salgan todos primero|no en una casa donde pueda haber monóxido|ningún generador ni motor, ni nada ardiendo/u,
  };
  for (const [part, lines] of [['cold', ['fumes-first', 'too-cold', 'too-cold-wait']], ['heat', ['fumes-first', 'too-hot', 'heatstroke-wait']]]) {
    const order = parts[part].map(({ id }) => id);
    for (const line of lines) {
      assert.ok(order.indexOf('fumes-first') <= order.indexOf(line), `${part}: fumes before ${line}`);
      for (const code of POWER_CUT_LANGUAGES) assert.match(parts[part].find(({ id }) => id === line).text[code], OUT[code], `${part}, ${line}, ${code}`);
    }
    // Both people are asked: the one who knows the illness and the one who knows the gas.
    assert.deepEqual(parts[part].find(({ id }) => id === 'fumes-first').confirm_by, ['clinician', 'gas-engineer'], part);
  }
});

test('an office is named in Chinese on the Chinese pages, and in English on the others', () => {
  const named = edition.sources.filter(({ publisher_local: local }) => local);
  assert.ok(named.length > 20);
  for (const { id, publisher, publisher_local: local } of named)
    for (const code of POWER_CUT_LANGUAGES) {
      const { body, text } = open.pages[code];
      const line = body.match(new RegExp(`<li id="source-${id}">.*</li>`, 'u'))[0];
      const name = local[code] ?? publisher;
      assert.ok(line.includes(`<span>${escaped(name)} · `) && text.includes(`${name} · `), `${code}: ${id}`);
    }
  const calls = (code) => open.pages[code].body.match(/<li id="place-mainland-china">[\s\S]*?<\/li>/u)[0];
  assert.match(calls('zh'), /120 <a href="[^"]+">应急管理部<\/a>/u);
  assert.match(calls('yue'), /95598 <a href="[^"]+">中國南方電網<\/a>/u);
  assert.match(calls('es'), /120 <a lang="en" href="[^"]+">Ministry of Emergency Management \(China\)<\/a>/u);
});

// ---------- on the day it is read ----------
// The same pages behind the site's own worker, kept as the host keeps files:
// with an ETag, and a 304 for whoever already has it.

const DATA = '/api/power-cut/index.json';
const built = Object.fromEntries([
  [DATA, JSON.stringify(open.api)],
  ...POWER_CUT_LANGUAGES.flatMap((code) => [
    [`/${code}/power-cut/`, `<main>\n${open.pages[code].body}\n</main>`],
    [`/${code}/power-cut/quick.txt`, open.pages[code].text],
  ]),
  ['/en/', '<h1>home</h1>'],
]);
const host = (files = built, seen = []) => ({
  fetch: async (request) => {
    const { pathname } = new URL(request.url);
    seen.push(pathname);
    if (!(pathname in files)) return new Response('gone', { status: 404 });
    const headers = { etag: '"built"', 'cache-control': 'public, max-age=0, must-revalidate', 'last-modified': 'Mon, 28 Dec 2026 00:00:00 GMT' };
    if (request.headers.get('if-none-match') === '"built"') return new Response(null, { status: 304, headers });
    return new Response(files[pathname], { headers: { ...headers, 'content-length': '999' } });
  },
});
const ask = (path, ASSETS, { accept = 'text/html', ...init } = {}) =>
  worker.fetch(new Request(`https://mindicraft.com${path}`, { ...init, headers: { accept, ...init.headers } }), { ASSETS }, {});
const KEPT = { headers: { 'if-none-match': '"built"', range: 'bytes=0-9' } };

test('until its last day the page goes out as it was built; the day after, it says under the first box that its review ran out', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(`${due}T23:59:59Z`) });
  const files = host();
  for (const code of POWER_CUT_LANGUAGES)
    for (const [path, accept] of [[`/${code}/power-cut/`, 'text/html'], [`/${code}/power-cut/quick.txt`, 'text/plain']]) {
      const page = await ask(path, files, { accept });
      assert.equal(await page.text(), built[path], `${path}: its last day still counts`);
      assert.deepEqual([page.headers.get('etag'), page.headers.get('cache-control')], ['"built"', 'no-cache'], `${path}: asked for again each time`);
      assert.equal((await ask(path, files, { accept, ...KEPT })).status, 304, path);
    }

  t.mock.timers.setTime(Date.parse(`${dayFrom(due, 1)}T00:00:00Z`));
  for (const code of POWER_CUT_LANGUAGES) {
    const notice = open.api.review.past[code];
    const page = `/${code}/power-cut/`;
    // A browser that kept yesterday's page is not told to go on using it.
    const now = await ask(page, files, KEPT);
    const html = await now.text();
    assert.equal(now.status, 200, code);
    assert.ok(html.includes(`</section>\n<p class="power-cut-past" role="note">${escaped(notice)}</p>\n<section class="power-cut-box" id="gas"`), code);
    assert.equal(html.replace(/<p class="power-cut-past".*?<\/p>/u, POWER_CUT_MARK), built[page], `${code}: nothing else changed`);
    const plain = await ask(`${page}quick.txt`, files, { accept: 'text/plain', ...KEPT });
    assert.equal(await plain.text(), `${notice}\n\n${built[`${page}quick.txt`]}`, code);
    for (const answer of [now, plain]) {
      for (const name of ['etag', 'last-modified', 'content-length']) assert.equal(answer.headers.get(name), null, `${code}: ${name} was the old page's`);
      assert.equal(answer.headers.get('cache-control'), 'no-cache', code);
    }
    const head = await ask(page, files, { method: 'HEAD' });
    assert.deepEqual([head.status, await head.text(), head.headers.get('etag')], [200, '', null]);
  }
  assert.equal(await (await ask('/en/', files)).text(), built['/en/'], 'no other page is touched');
});

test('the data says on each read whether the review has run out, and keeps every word', async (t) => {
  for (const day of [today, due]) assert.equal(powerCutNow(open.api, day).review.state, 'current', day);
  const past = powerCutNow(open.api, dayFrom(due, 1));
  assert.equal(past.review.state, 'past_review');
  assert.match(past.review.means, new RegExp(`ran out on ${due}`, 'u'));
  assert.deepEqual(past.edition, open.api.edition);

  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(`${dayFrom(due, 40)}T08:00:00Z`) });
  for (const path of [DATA, '/es/power-cut/']) {
    const answer = await ask(path, host(), { accept: 'application/json', ...KEPT });
    assert.deepEqual([answer.status, answer.headers.get('etag'), answer.headers.get('cache-control'), answer.headers.get('vary')], [200, null, 'no-cache', 'Accept'], path);
    const { review, ...rest } = await answer.json();
    assert.deepEqual([review.state, review.read_on], ['past_review', dayFrom(due, 40)], path);
    assert.deepEqual({ ...rest, review: open.api.review }, JSON.parse(built[DATA]), path);
  }
  assert.equal((await ask(DATA, host())).status, 406);
});

test('unsigned is absent and unreadable is not; the page itself goes out either way it can', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(`${dayFrom(due, 1)}T08:00:00Z`) });
  for (const path of [DATA, '/en/power-cut/', '/en/power-cut/quick.txt'])
    for (const accept of ['application/json', '*/*']) assert.equal((await ask(path, host({}), { accept })).status, 404, path);

  for (const cut of ['{"cut off', '{}']) {
    const broken = await ask(DATA, host({ ...built, [DATA]: cut }), { accept: 'application/json' });
    assert.deepEqual([broken.status, (await broken.json()).code], [503, 'power_cut_unreadable'], cut);
  }

  // Without its date the page still goes out, and a read that failed is tried again.
  let ok = false;
  const seen = [];
  const files = host(built, seen);
  const shaky = { fetch: async (request) => (!ok && request.url.endsWith(DATA) ? new Response('{}', { status: 500 }) : files.fetch(request)) };
  assert.equal(await (await ask('/zh/power-cut/', shaky)).text(), built['/zh/power-cut/']);
  ok = true;
  for (const code of ['zh', 'en', 'zh']) assert.match(await (await ask(`/${code}/power-cut/`, shaky)).text(), /class="power-cut-past"/u);
  assert.equal(seen.filter((path) => path === DATA).length, 1, 'the date costs one read for each deployment');
});
