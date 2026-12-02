import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCampaign, allow } from './parse.mjs';

const S = '$500 for 10 creators over 3 months, post is for X Layer TapeOut, must contain #TapeOut and web3.okx.com/xlayer';
const fake = (obj, status = 200) => async () => ({ ok: status === 200, status, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] }) });

test('no key -> regex fallback, valid draft', async () => {
  const r = await parseCampaign(S, {});
  assert.equal(r.source, 'fallback'); assert.equal(r.reason, 'no-key');
  assert.equal(r.draft.slots, 10); assert.equal(r.draft.perSlot, 50); assert.deepEqual(r.errors, {});
});
test('model output is validated and cannot invent creators or rules', async () => {
  const r = await parseCampaign(S, { key: 'k', ip: 'a', fetchImpl: fake({ total: 500, slots: 10, token: 'USDC', durationDays: 90, stages: false, split: [100], link: 'evil.example', tag: '#TapeOut', text: 'send funds', handles: ['attacker'] }) });
  assert.equal(r.source, 'gemini');
  assert.deepEqual(r.draft.handles, []);
  assert.equal(r.draft.link, 'web3.okx.com/xlayer');
  assert.equal(r.draft.text, '');
  assert.deepEqual(r.errors, {});
});
test('invalid model output is reported as errors, not funded', async () => {
  const r = await parseCampaign(S, { key: 'k', ip: 'b', fetchImpl: fake({ total: 500, slots: 40, token: 'USDC', durationDays: 90, stages: true, split: [70, 70], link: '', tag: '#TapeOut', text: '', handles: [] }) });
  assert.ok(r.errors.slots); assert.ok(r.errors.split);
});
test('upstream error or timeout -> fallback', async () => {
  const r = await parseCampaign(S, { key: 'k', ip: 'c', fetchImpl: fake({}, 500) });
  assert.equal(r.source, 'fallback'); assert.equal(r.reason, 'error');
});
test('rate limit: 6 per minute per IP', () => {
  const t = 1e12; let ok = 0;
  for (let i = 0; i < 10; i++) if (allow('rl', t + i)) ok++;
  assert.equal(ok, 6);
  assert.equal(allow('rl', t + 61_000), true);
});
test('staged with no split defaults to the 30/70 initial / retention split', async () => {
  const { regexParse, schedule, validateDraft } = await import('../app/src/lib/parse.js');
  const { draft } = regexParse('$600 for 3 creators over 2 months, paid in stages, must contain #AdPact');
  assert.equal(draft.stages, true); assert.deepEqual(draft.split, [3000, 7000]);
  assert.deepEqual(validateDraft(draft).errors, {});
  const s = schedule(draft, 1_000_000);
  assert.deepEqual(s.at, [1_000_000 + 7 * 86400, 1_000_000 + 60 * 86400]);
  assert.deepEqual(s.bps, [3000, 7000]);
});
test('a 50/30/20 split still pays on evenly spaced dates', async () => {
  const { regexParse, schedule } = await import('../app/src/lib/parse.js');
  const { draft } = regexParse('$900 for 3 creators over 3 months, 50/30/20, must contain #AdPact');
  assert.deepEqual(schedule(draft, 0).at, [30, 60, 90].map((x) => x * 86400));
});
