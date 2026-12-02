import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAINNET_RPCS, endpointsFor, isRetryable, isRateLimit, userFacingLoadError, userFacingActionError,
  withFallback, resetRpcPool, orderedEndpoints,  LOAD_ERROR,
} from '../src/lib/rpcPool.ts'

test('official X Layer fallbacks put the preferred official URL first', () => {
  assert.deepEqual(endpointsFor('https://rpc.xlayer.tech'), ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'])
  assert.deepEqual(endpointsFor('https://xlayerrpc.okx.com/'), ['https://xlayerrpc.okx.com', 'https://rpc.xlayer.tech'])
  assert.deepEqual(MAINNET_RPCS, ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'])
})

test('local and anvil RPCs do not fall back to mainnet', () => {
  assert.deepEqual(endpointsFor('http://127.0.0.1:8545'), ['http://127.0.0.1:8545'])
  assert.deepEqual(endpointsFor('http://localhost:8547'), ['http://localhost:8547'])
})

test('user-facing load errors never include raw RPC text', () => {
  assert.equal(userFacingLoadError(new Error('over rate limit')), LOAD_ERROR)
  assert.equal(userFacingLoadError(new Error('block range greater than 100 max')), LOAD_ERROR)
  assert.ok(!userFacingLoadError(new Error('over rate limit')).toLowerCase().includes('rate limit'))
  assert.equal(userFacingActionError(new Error('over rate limit')), LOAD_ERROR)
  assert.equal(userFacingActionError(new Error('Connect a wallet first.')), 'Connect a wallet first.')
})

test('isRetryable is true for rate limits and network failures, not reverts', () => {
  assert.equal(isRateLimit(new Error('over rate limit')), true)
  assert.equal(isRetryable(new Error('over rate limit')), true)
  assert.equal(isRetryable(new Error('failed to fetch')), true)
  assert.equal(isRetryable(new Error('execution reverted')), false)
  assert.equal(isRetryable(new Error('block range greater than 100 max')), false)
})

test('withFallback switches to the next URL after a rate limit', async () => {
  resetRpcPool()
  const seen: string[] = []
  const out = await withFallback('https://rpc.xlayer.tech', async (url) => {
    seen.push(url)
    if (url.includes('rpc.xlayer.tech')) throw new Error('over rate limit')
    return 'ok:' + url
  }, { rounds: 1, baseMs: 1 })
  assert.equal(out, 'ok:https://xlayerrpc.okx.com')
  assert.deepEqual(seen, ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'])
  assert.equal(orderedEndpoints('https://rpc.xlayer.tech')[0], 'https://xlayerrpc.okx.com')
})
