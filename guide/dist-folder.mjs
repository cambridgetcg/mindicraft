// The folder that is deployed, and how a build fills it.
//
// `wrangler pages deploy dist` sends whatever lies in dist/. So the last build
// is taken away before anything is checked, a new one grows under another name,
// and it is called dist/ only when it is whole. A build that stops anywhere, by
// a review that ran out or by Ctrl-C, leaves nothing to deploy.
//
//   node dist-folder.mjs           takes the last build away; npm runs it before
//                                  `build`, before the tests of `verify`, and
//                                  after a check that failed
//   node dist-folder.mjs release   says whether this copy of the book may be
//                                  released; `npm run release` asks it first

import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync } from 'node:fs';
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

// A trial build carries pretend signatures, and passes every check. A receipt that
// names its signer says LOCAL PREVIEW there; the wildfire receipt has no such place,
// so every receipt also has to stand in git as it was committed. So does the rest of
// the book, on main: the upload goes to the live site, whatever this folder holds.
export function assertMayRelease(root) {
  const refuse = (why) => {
    throw new Error(`Not released: ${why}. Release from a clean checkout of the repository, with the signed receipts committed.`);
  };
  const receipts = readdirSync(root).filter((name) => name.endsWith('-review.json')).sort();
  for (const name of receipts)
    if (readFileSync(join(root, name), 'utf8').includes('LOCAL PREVIEW'))
      refuse(`${name} says LOCAL PREVIEW. This is a trial copy, and no person has signed it`);
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  let changed, branch;
  try {
    git('ls-files', '--error-unmatch', '--', ...receipts);
    changed = git('diff', '--name-only', 'HEAD').split('\n').filter(Boolean);
    branch = git('branch', '--show-current');
  } catch {
    refuse('the review receipts in this folder are not committed to git, so it may be a trial copy');
  }
  if (changed.length) refuse(`not as it was committed: ${changed.join(', ')}`);
  if (branch !== 'main') refuse(`this folder is on ${branch ? `the branch ${branch}` : 'no branch'}, not on main`);
}

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const here = dirname(fileURLToPath(import.meta.url));
  try {
    if (process.argv[2] === 'release') assertMayRelease(here);
    else clearDist(here);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
