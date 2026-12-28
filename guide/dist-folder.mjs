// The folder that is deployed, and how a build fills it.
//
// `wrangler pages deploy dist` sends whatever lies in dist/. So the last build
// is taken away before anything is checked, a new one grows under another name,
// and it is called dist/ only when it is whole. A build that stops anywhere, by
// a review that ran out or by Ctrl-C, leaves nothing to deploy.
//
//   node dist-folder.mjs     takes the last build away; npm runs it before
//                            `build`, and before the tests of `verify`

import { existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DIST = 'dist';
export const UNFINISHED = 'dist.unfinished';

// Only these two names, inside the folder the caller gives, are ever deleted,
// and only when a build of this book made them.
function clear(root, name) {
  const path = join(root, name);
  const there = lstatSync(path, { throwIfNoEntry: false });
  if (!there) return;
  const refuse = (why) => {
    throw new Error(`${path} ${why}. Nothing was deleted. Look at it, and move it away yourself.`);
  };
  if (there.isSymbolicLink()) refuse('is a link to another place');
  if (!there.isDirectory()) refuse('is not a folder');
  // The English home page is the first file a build writes.
  const holds = readdirSync(path).filter((entry) => !entry.startsWith('.'));
  if (holds.length && !existsSync(join(path, 'en', 'index.html'))) refuse('holds something that is not a build of this book');
  rmSync(path, { recursive: true });
}

export function clearDist(root) {
  clear(root, DIST);
  clear(root, UNFINISHED);
}

/** Takes the last build away and gives the folder a new one is written in. */
export function startDist(root) {
  clearDist(root);
  const path = join(root, UNFINISHED);
  mkdirSync(path);
  return path;
}

/** The build is whole: now it may be deployed. */
export function finishDist(root) {
  const path = join(root, DIST);
  renameSync(join(root, UNFINISHED), path);
  return path;
}

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
  clearDist(dirname(fileURLToPath(import.meta.url)));
