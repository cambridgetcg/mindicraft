// The service worker with the browser around it played by hand: caches, a site
// that answers or does not, and a clock. offline.test.mjs asks it for made-up
// pages, verify-offline-build.mjs for the pages of the finished copy.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = (name) => readFileSync(new URL(`../guide/${name}`, import.meta.url), 'utf8');
export const SITE = 'https://mindicraft.com';

// copies: { 'en/edition/when': { record, files: { address: [type, text] } } }
// A record that is a string is kept as it stands, for one that was cut short; a
// file can also be a function that gives the answer, or throws. timers: 'real',
// 'now', or a function in the place of setTimeout. worker: the file that runs.
export function browser({ copies = {}, site, today = '2026-12-29', timers = 'real', broken = false, worker = 'sw.mjs' }) {
  const stores = new Map(Object.entries(copies).map(([name, { record, files }]) => [`mindicraft-offline/${name}`, { ...files, ...(record ? { '/offline/record.json': ['application/json', typeof record === 'string' ? record : JSON.stringify(record)] } : {}) }]));
  const others = new Set(['someone-else']);
  const heard = {};
  const asked = [];
  class Today extends Date {
    constructor(...args) { super(...(args.length ? args : [`${today}T12:00:00Z`])); }
  }
  const did = [];
  const context = {
    self: {
      addEventListener: (event, hear) => { heard[event] = hear; },
      location: { origin: SITE },
      skipWaiting: async () => void did.push('took over'),
      clients: { claim: async () => void did.push('claimed') },
      registration: { unregister: async () => did.push('left') > 0 },
    },
    caches: {
      keys: async () => {
        if (broken) throw new Error('UnknownError: the storage could not be opened');
        return [...others, ...stores.keys()];
      },
      delete: async (name) => stores.delete(name) || others.delete(name),
      match: async (address, { cacheName }) => {
        const file = stores.get(cacheName)?.[address];
        if (typeof file === 'function') return file();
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
    setTimeout: timers === 'now' ? (work) => setTimeout(work, 0) : typeof timers === 'function' ? timers : setTimeout,
    Response: class extends Response {
      static redirect(to, status) { return new Response(null, { status, headers: { location: to } }); }
    },
  };
  vm.runInNewContext(source(worker), context);
  /** The browser starts the worker: install, then activate, each waited for. */
  const start = async () => {
    for (const event of ['install', 'activate']) {
      const work = [];
      heard[event]({ waitUntil: (promise) => work.push(promise) });
      await Promise.all(work);
    }
  };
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
  return { ask, asked, stores, start, did, heard, names: () => [...others, ...stores.keys()] };
}
