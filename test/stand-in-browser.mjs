// The service worker with the browser around it played by hand: caches, a site
// that answers or does not, and a clock. offline.test.mjs asks it for made-up
// pages, verify-offline-build.mjs for the pages of the finished copy.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const WORKER = readFileSync(new URL('../guide/sw.mjs', import.meta.url), 'utf8');
export const SITE = 'https://mindicraft.com';

// copies: { 'en/edition/when': { record, files: { address: [type, text] } } }
export function browser({ copies = {}, site, today = '2026-12-29', timers = 'real', broken = false }) {
  const stores = new Map(Object.entries(copies).map(([name, { record, files }]) => [`mindicraft-offline/${name}`, { ...files, ...(record ? { '/offline/record.json': ['application/json', JSON.stringify(record)] } : {}) }]));
  const heard = {};
  const asked = [];
  class Today extends Date {
    constructor(...args) { super(...(args.length ? args : [`${today}T12:00:00Z`])); }
  }
  const context = {
    self: { addEventListener: (event, hear) => { heard[event] = hear; }, location: { origin: SITE } },
    caches: {
      keys: async () => {
        if (broken) throw new Error('UnknownError: the storage could not be opened');
        return ['someone-else', ...stores.keys()];
      },
      match: async (address, { cacheName }) => {
        const file = stores.get(cacheName)?.[address];
        return file && new Response(file[1], { headers: { 'content-type': file[0] } });
      },
    },
    fetch: async (input, init = {}) => {
      const url = new URL(input.url ?? input);
      asked.push([url.pathname, init]);
      const answer = await site(url.pathname + url.search, init);
      if (!answer) throw new TypeError('Failed to fetch');
      return answer;
    },
    Date: Today, URL, AbortController, clearTimeout,
    setTimeout: timers === 'now' ? (work) => setTimeout(work, 0) : setTimeout,
    Response: class extends Response {
      static redirect(to, status) { return new Response(null, { status, headers: { location: to } }); }
    },
  };
  vm.runInNewContext(WORKER, context);
  let windows = 0;
  const ask = async (address, { method = 'GET', mode = 'navigate', referrer = '', clientId = '' } = {}) => {
    let answer = null;
    const resultingClientId = mode === 'navigate' ? `w${(windows += 1)}` : '';
    heard.fetch({
      request: { url: address.startsWith('http') ? address : SITE + address, method, mode, referrer, headers: new Headers({ accept: 'text/html' }) },
      clientId, resultingClientId,
      respondWith: (given) => { answer = given; },
    });
    if (!answer) return null; // the worker let it pass
    const response = await answer;
    return { status: response.status, text: await response.text(), to: response.headers.get('location'), window: resultingClientId };
  };
  return { ask, asked, stores };
}
