import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import { DIST, UNFINISHED, clearDist, finishDist, startDist } from '../guide/dist-folder.mjs';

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
