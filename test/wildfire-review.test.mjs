import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  WILDFIRE_REVIEW,
  assertWildfireReview,
} from '../guide/wildfire-review.mjs';
import { signedWildfire } from '../guide/wildfire-sign.mjs';

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const GUIDE = join(REPO, 'guide');
const committedReceipt = JSON.parse(readFileSync(join(GUIDE, 'wildfire-review.json')));
const committedBytes = { 'wildfire.json': readFileSync(join(GUIDE, 'wildfire.json')) };
// The rules below are tested on an edition signed only here, in memory. Between
// an edit and its review the committed pair does not match, and every rule would
// otherwise seem to pass for that one reason.
const text = committedBytes['wildfire.json'].toString('utf8');
const edition = JSON.parse(text);
const signed = signedWildfire(text, {
  today: edition.reviewed_at,
  opened: edition.sources.map(({ id }) => id),
});
const receipt = JSON.parse(signed.receipt);
const sourceBytes = { 'wildfire.json': Buffer.from(signed.text) };
const dayAfter = (date, days = 1) =>
  new Date(Date.parse(`${date}T00:00:00.000Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
const clone = (value) => JSON.parse(JSON.stringify(value));

test('the emergency review receipt pins the exact wildfire source bytes', () => {
  const prepared = assertWildfireReview(committedReceipt, committedBytes, {
    today: committedReceipt.reviewed_at,
  });
  assert.equal(prepared.reviewed_at, committedReceipt.reviewed_at);
  assert.equal(prepared.next_review_due, committedReceipt.next_review_due);
  assert.deepEqual(prepared.sources, committedReceipt.sources);
  assert.deepEqual(WILDFIRE_REVIEW.source_names, ['wildfire.json']);
});

test('any unreviewed wildfire source byte change fails before a public build', () => {
  const changed = {
    'wildfire.json': Buffer.concat([sourceBytes['wildfire.json'], Buffer.from(' ')]),
  };
  assert.throws(
    () => assertWildfireReview(receipt, changed, { today: receipt.reviewed_at }),
    /wildfire\.json changed after emergency review/u
  );
});

test('an overdue emergency edition fails closed', () => {
  assert.doesNotThrow(() =>
    assertWildfireReview(receipt, sourceBytes, { today: receipt.next_review_due })
  );
  assert.throws(
    () =>
      assertWildfireReview(receipt, sourceBytes, {
        today: dayAfter(receipt.next_review_due),
      }),
    /review expired/u
  );
});

test('the receipt schema, scope, dates, names, and digests fail closed', () => {
  for (const [mutate, reason] of [
    [(value) => { value.extra = true; }, /unknown field extra/u],
    [
      (value) => { value.schema_version = 'mindicraft.wildfire-review/2'; },
      /unsupported schema_version/u,
    ],
    [
      (value) => { value.scope = 'Changes are accepted automatically.'; },
      /scope must keep the review boundary/u,
    ],
    [(value) => { value.reviewed_at = '2026-02-30'; }, /real calendar date/u],
    [
      (value) => { value.next_review_due = value.reviewed_at; },
      /next_review_due must follow reviewed_at/u,
    ],
    [
      (value) => { value.sources['wildfire.json'] = 'sha256:no'; },
      /must be a sha256 digest/u,
    ],
    [
      (value) => { value.sources['other.json'] = value.sources['wildfire.json']; },
      /unknown field other\.json/u,
    ],
  ]) {
    const changed = clone(receipt);
    mutate(changed);
    assert.throws(
      () => assertWildfireReview(changed, sourceBytes, { today: receipt.reviewed_at }),
      reason
    );
  }
});

test('receipt and source review dates cannot drift', () => {
  for (const field of ['reviewed_at', 'next_review_due']) {
    const changed = clone(receipt);
    changed[field] = dayAfter(receipt[field], field === 'reviewed_at' ? -1 : 1);
    assert.throws(
      () => assertWildfireReview(changed, sourceBytes, { today: receipt.reviewed_at }),
      /review date must match the receipt/u
    );
  }
});
