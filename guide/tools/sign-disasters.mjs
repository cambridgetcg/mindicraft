// Write a signature for words a person has read and accepted. Never run this on
// your own judgment: the page will say that a person read it.
//   node tools/sign-disasters.mjs flood/yue places/yue 2026-12-29
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { HELP_REVIEW_SCOPE, partText } from '../disasters.mjs';

const at = (name) => new URL(`../${name}`, import.meta.url);
const parts = process.argv.slice(2);
const reviewed_at = parts.pop();
if (!parts.length || !/^\d{4}-\d{2}-\d{2}$/u.test(reviewed_at ?? '')) throw new Error('say what was read, then the day: flood/yue places/yue 2026-12-29');
const source = JSON.parse(readFileSync(at('disasters.json'), 'utf8'));
const receipt = existsSync(at('disasters-review.json'))
  ? JSON.parse(readFileSync(at('disasters-review.json'), 'utf8'))
  : { schema_version: 'mindicraft.disasters-review/2', scope: HELP_REVIEW_SCOPE, read: {} };
const next_review_due = new Date(Date.parse(reviewed_at) + 184 * 86_400_000).toISOString().slice(0, 10);
for (const part of parts) {
  const sha256 = `sha256:${createHash('sha256').update(partText(source, ...part.split('/'))).digest('hex')}`;
  receipt.read[part] = { sha256, reviewed_at, next_review_due };
}
writeFileSync(at('disasters-review.json'), `${JSON.stringify(receipt, null, 2)}\n`);
console.log(`signed ${parts.join(', ')}; to be read again by ${next_review_due}`);
