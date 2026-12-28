import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { DIST, UNFINISHED, assertMayRelease, clearDist, finishDist, startDist } from '../guide/dist-folder.mjs';

// A folder like guide/, with a build in it and something beside it to lose.
const inRoot = (work) => {
  const root = mkdtempSync(join(tmpdir(), 'mindicraft-dist-'));
  const write = (path, text = 'x') => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  write('build.mjs');
  write('elsewhere/en/index.html', 'not yours');
  try {
    return work({ root, write, at: (path) => join(root, path), left: () => readdirSync(root).sort() });
  } finally {
    rmSync(root, { recursive: true });
  }
};

test('a build that stops leaves nothing to deploy, and a whole one gets the name', () =>
  inRoot(({ root, write, at, left }) => {
    write('dist/en/index.html', 'the last edition');
    write('dist/en/fire/a-guide-that-left/index.html');
    const folder = startDist(root);
    assert.deepEqual(left(), ['build.mjs', UNFINISHED, 'elsewhere'], 'before anything is checked');
    // It stops here once, and the next build starts clean.
    writeFileSync(join(folder, 'half'), 'x');
    mkdirSync(join(folder, 'en'));
    writeFileSync(join(folder, 'en', 'index.html'), 'half');
    assert.ok(!existsSync(at(DIST)));
    const again = startDist(root);
    assert.deepEqual(readdirSync(again), []);
    mkdirSync(join(again, 'en'));
    writeFileSync(join(again, 'en', 'index.html'), 'whole');
    assert.equal(finishDist(root), at(DIST));
    assert.deepEqual(left(), ['build.mjs', DIST, 'elsewhere']);
    assert.equal(readFileSync(at('dist/en/index.html'), 'utf8'), 'whole');
    assert.deepEqual(readdirSync(at('dist/en')), ['index.html'], 'a page that left the book is gone');
  }));

test('nothing but a build of this book is ever deleted', () => {
  for (const name of [DIST, UNFINISHED]) {
    inRoot(({ root, at }) => {
      symlinkSync(at('elsewhere'), at(name));
      assert.throws(() => startDist(root), /is a link to another place\. Nothing was deleted/u);
      assert.equal(readFileSync(at('elsewhere/en/index.html'), 'utf8'), 'not yours');
      assert.ok(existsSync(at(name)));
    });
    inRoot(({ root, write, at }) => {
      write(`${name}/my-notes.txt`, 'keep');
      assert.throws(() => clearDist(root), /holds something that is not a build of this book/u);
      assert.equal(readFileSync(at(`${name}/my-notes.txt`), 'utf8'), 'keep');
    });
    inRoot(({ root, write, at }) => {
      write(name, 'a file');
      assert.throws(() => clearDist(root), /is not a folder/u);
      assert.equal(readFileSync(at(name), 'utf8'), 'a file');
    });
  }
  // A link inside a build is taken away; what it points to is not.
  inRoot(({ root, write, at, left }) => {
    write('dist/en/index.html');
    symlinkSync(at('elsewhere'), at('dist/link'));
    clearDist(root);
    assert.deepEqual(left(), ['build.mjs', 'elsewhere']);
    assert.equal(readFileSync(at('elsewhere/en/index.html'), 'utf8'), 'not yours');
  });
  // An empty one, or one that a Mac has only looked into, is no reason to stop.
  inRoot(({ root, write, left }) => {
    write('dist/.DS_Store');
    clearDist(root);
    clearDist(root);
    assert.deepEqual(left(), ['build.mjs', 'elsewhere']);
  });
});

test('npm takes the last build away before the tests can stop a verify', () => {
  const { scripts } = JSON.parse(readFileSync(new URL('../guide/package.json', import.meta.url), 'utf8'));
  for (const before of ['preverify', 'prebuild']) assert.equal(scripts[before], 'node dist-folder.mjs');
  const build = readFileSync(new URL('../guide/build.mjs', import.meta.url), 'utf8');
  assert.ok(build.indexOf('startDist(ROOT)') < build.indexOf('readFileSync(join('), 'and the build itself, before it reads or checks anything');
  assert.ok(build.indexOf('finishDist(ROOT)') > build.lastIndexOf('join(DIST'), 'the name comes after the last file');
});

test('a check that fails after the build leaves nothing to deploy, and the command still fails', () => {
  const { scripts } = JSON.parse(readFileSync(new URL('../guide/package.json', import.meta.url), 'utf8'));
  for (const name of ['verify', 'castle:sync']) {
    const [, end] = scripts[name].match(/( \|\| .*)$/u) ?? [];
    assert.ok(end && scripts[name].split('||').length === 2, name);
    // The end of the script itself, behind a check that fails and one that passes.
    for (const [check, status, folders] of [['false', 1, ['dist-folder.mjs']], ['true', 0, [DIST, 'dist-folder.mjs']]])
      inRoot(({ root, write, left }) => {
        write('dist/en/index.html');
        cpSync(fileURLToPath(new URL('../guide/dist-folder.mjs', import.meta.url)), join(root, 'dist-folder.mjs'));
        const run = spawnSync('sh', ['-c', `true && ${check}${end}`], { cwd: root });
        assert.equal(run.status, status, `${name} after ${check}`);
        assert.deepEqual(left().filter((entry) => entry.startsWith('dist')), folders, `${name} after ${check}`);
      });
  }
});

test('a release starts only from main as it was committed, with receipts that no trial build has written', () => {
  const { scripts } = JSON.parse(readFileSync(new URL('../guide/package.json', import.meta.url), 'utf8'));
  assert.match(scripts.release, /^node dist-folder\.mjs release && npm run verify && npx wrangler pages deploy dist --project-name=mindicraft --branch=main$/u);
  assert.doesNotMatch(scripts.verify, /release/u, 'a trial build can still be verified');
  const REFUSED = /Not released: .* Release from a clean checkout of the repository, with the signed receipts committed\.$/u;
  inRoot(({ root, write }) => {
    const git = (...args) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { stdio: 'pipe' });
    const refuses = (reason) => {
      assert.throws(() => assertMayRelease(root), REFUSED);
      assert.throws(() => assertMayRelease(root), reason);
    };
    write('wildfire-review.json', '{"reviewed_at":"2026-12-28"}');
    write('power-cut-review.json', '{"reviewed_by":"A Person"}');
    refuses(/are not committed to git, so it may be a trial copy/u);
    git('init', '-q', '-b', 'main');
    refuses(/are not committed to git/u);
    git('add', '.');
    refuses(/are not committed to git/u);
    git('commit', '-qm', 'signed');
    assert.doesNotThrow(() => assertMayRelease(root));
    write('something-else.md', 'a file of your own beside the book is no reason to stop');
    assert.doesNotThrow(() => assertMayRelease(root));

    // Any other branch, and any open change to the book, would go to the live site too.
    git('switch', '-qc', 'sophia/lane');
    refuses(/this folder is on the branch sophia\/lane, not on main\. /u);
    git('switch', '-q', '--detach', 'main');
    refuses(/this folder is on no branch, not on main\. /u);
    git('switch', '-q', 'main');
    write('elsewhere/en/index.html', 'an open change to a guide');
    refuses(/not as it was committed: elsewhere\/en\/index\.html\. /u);
    git('add', 'elsewhere');
    refuses(/not as it was committed: elsewhere\/en\/index\.html\. /u);
    git('commit', '-qm', 'the change');
    assert.doesNotThrow(() => assertMayRelease(root));
    write('wildfire-review.json', '{"reviewed_at":"2026-12-29"}');
    refuses(/not as it was committed: wildfire-review\.json\. /u);
    write('power-cut-review.json', '{"reviewed_by":"LOCAL PREVIEW - NOT A REVIEW"}');
    refuses(/power-cut-review\.json says LOCAL PREVIEW\. This is a trial copy, and no person has signed it/u);
    git('commit', '-qam', 'pretend');
    refuses(/LOCAL PREVIEW/u);

    // As npm calls it: one clear sentence, and exit 1.
    cpSync(fileURLToPath(new URL('../guide/dist-folder.mjs', import.meta.url)), join(root, 'dist-folder.mjs'));
    const run = spawnSync(process.execPath, [join(root, 'dist-folder.mjs'), 'release'], { encoding: 'utf8' });
    assert.equal(run.status, 1);
    assert.match(run.stderr.trimEnd(), REFUSED);
    assert.ok(run.stderr.startsWith('Not released: power-cut-review.json'));
    assert.doesNotMatch(run.stderr, /\n\s+at /u, 'and no stack of code');
  });
});
