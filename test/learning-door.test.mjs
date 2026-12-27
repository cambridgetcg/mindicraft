import assert from 'node:assert/strict';
import test from 'node:test';
import { systemDoor } from '../guide/learning-door.mjs';

const KEY = 'mindicraft.learning-mode/1';

function reader({ mode, storage = 'open', fails = 0 } = {}) {
  const heard = {};
  const kept = new Map(mode ? [[KEY, mode]] : []);
  const reads = [];
  const page = {
    get localStorage() {
      if (storage === 'closed') throw new Error('storage is closed');
      return { getItem: (key) => (reads.push(key), kept.get(key) ?? null) };
    },
    addEventListener: (name, hear) => { heard[name] = hear; },
  };
  let loads = 0;
  systemDoor(page, async () => {
    loads += 1;
    if (loads <= fails) throw new Error('offline');
  });
  return { heard, kept, reads, loads: () => loads };
}

test('a quiet page loads nothing, whatever else happens on it', () => {
  for (const mode of [undefined, 'quiet', 'PLAY', '']) {
    const page = reader({ mode });
    page.heard.storage();
    page.heard.pageshow();
    assert.equal(page.loads(), 0, `mode ${mode}`);
    assert.deepEqual([...new Set(page.reads)], [KEY], 'it reads the switch and nothing else');
  }
});

test('closed storage is a quiet page, not a broken one', () => {
  assert.equal(reader({ mode: 'play', storage: 'closed' }).loads(), 0);
});

test('an awake System loads once', () => {
  const page = reader({ mode: 'play' });
  page.heard.pageshow();
  page.heard.storage();
  assert.equal(page.loads(), 1);
});

test('waking it in another tab, or before coming back, opens the door', () => {
  for (const event of ['storage', 'pageshow']) {
    const page = reader();
    page.kept.set(KEY, 'play');
    page.heard[event]();
    assert.equal(page.loads(), 1, event);
  }
});

test('a load that failed can be tried again', async () => {
  const page = reader({ mode: 'play', fails: 1 });
  await new Promise((done) => setImmediate(done));
  page.heard.pageshow();
  assert.equal(page.loads(), 2);
});

test('the function stands on its own, so its source can be written into a page', () => {
  const alone = new Function(`return (${systemDoor})`)();
  let loads = 0;
  alone({ localStorage: { getItem: () => 'play' }, addEventListener() {} }, async () => { loads += 1; });
  assert.equal(loads, 1);
});
