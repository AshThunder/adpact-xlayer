import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeHandle, HANDLE_RE, tweetIntent, parseTweetUrl } from '../src/lib/handle.ts'
import { demoChallenge } from '../src/lib/demo.ts'

test('normalizes handles and tweet URLs', () => {
  assert.equal(normalizeHandle('@DevBrief'), 'devbrief')
  assert.ok(HANDLE_RE.test('tapeoutcf'))
  assert.ok(!HANDLE_RE.test('Has Space'))
  assert.equal(parseTweetUrl('https://x.com/devbrief/status/2120843420050809214?s=19'), '2120843420050809214')
  assert.throws(() => parseTweetUrl('https://x.com/devbrief'))
  const t = tweetIntent('ADPACT-ABCDEF12')
  assert.match(t.text, /ADPACT-ABCDEF12/)
  assert.ok(t.url.includes(encodeURIComponent('ADPACT-ABCDEF12')))
})

test('demo challenge is stable, uppercase ADPACT-hex, and bound to wallet and handle', () => {
  const a = demoChallenge('0x000000000000000000000000000000000000b0b1', 'devbrief')
  const b = demoChallenge('0x000000000000000000000000000000000000b0b1', 'DevBrief')
  const c = demoChallenge('0x000000000000000000000000000000000000b0b1', 'other')
  assert.match(a, /^ADPACT-[0-9A-F]{8}$/)
  assert.equal(a, b)
  assert.notEqual(a, c)
})
