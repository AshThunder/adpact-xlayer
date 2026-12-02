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

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const pagesDir = join(dirname(fileURLToPath(import.meta.url)), '../src/pages')

test('dashboard, apply, and claim render a single handle control, not a badge plus a button', () => {
  const files = {
    'Dashboard.tsx': 'No 𝕏 handle verified',
    'CampaignPage.tsx': 'You apply as the connected handle',
    'ClaimPage.tsx': 'Claiming binds this handle to the slot',
  }
  for (const [file, hint] of Object.entries(files)) {
    const src = readFileSync(join(pagesDir, file), 'utf8')
    assert.match(src, /LinkedHandleField/, `${file} should use LinkedHandleField`)
    assert.match(src, new RegExp(hint.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), `${file} should keep its unverified hint`)
    // The old pairing produced two identical ✓ @handle pills.
    assert.doesNotMatch(src, /HandleBadge[\s\S]{0,400}XConnectButton/, `${file} must not mount HandleBadge next to XConnectButton`)
    assert.doesNotMatch(src, /<HandleBadge/, `${file} should not render HandleBadge in the handle field`)
  }
})

test('LinkedHandleField shows one XConnectButton and hides the hint when a handle is set', () => {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/components/XConnect.tsx'), 'utf8')
  assert.match(src, /export function LinkedHandleField/)
  // Verified path: no hint, a single XConnectButton. Unverified path: hint, then the same button.
  const fn = src.slice(src.indexOf('export function LinkedHandleField'), src.indexOf('function XConnectModal'))
  assert.match(fn, /handle \? null : <p className="hint">\{hint\}<\/p>/)
  assert.equal((fn.match(/<XConnectButton/g) || []).length, 1)
  assert.doesNotMatch(fn, /HandleBadge/)
})
