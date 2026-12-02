import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const xlayer = readFileSync(new URL('../src/pages/XLayer.tsx', import.meta.url), 'utf8')
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8')

test('X Layer and README say the app is live on mainnet, not pending', () => {
  for (const [name, s] of [['XLayer', xlayer], ['App', app], ['README', readme]]) {
    assert.equal(s.includes('mainnet launch is pending'), false, name)
    assert.equal(s.includes('in demo today'), false, name)
  }
  assert.match(xlayer, /live on X Layer mainnet/)
  assert.match(readme, /live on X Layer mainnet/)
  assert.match(app, /live app is on X Layer mainnet/)
})
