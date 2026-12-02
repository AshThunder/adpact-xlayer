import { test } from 'node:test'
import assert from 'node:assert/strict'
import { logRanges, rangeSize, mapPool, getLogsPaged, clearLogCache, LOG_BLOCK_SPAN, logCacheKey } from '../src/lib/logs.ts'

test('logRanges covers the interval with inclusive windows of at most 100 blocks', () => {
  assert.deepEqual(logRanges(100, 199, 100), [{ from: 100, to: 199 }])
  assert.equal(rangeSize({ from: 100, to: 199 }), 100)
  const rs = logRanges(77437757, 77437757 + 250, 100)
  assert.deepEqual(rs, [
    { from: 77437757, to: 77437856 },
    { from: 77437857, to: 77437956 },
    { from: 77437957, to: 77438007 },
  ])
  for (const r of rs) assert.ok(rangeSize(r) <= LOG_BLOCK_SPAN)
  assert.deepEqual(logRanges(10, 9, 100), [])
  assert.deepEqual(logRanges(5, 5, 100), [{ from: 5, to: 5 }])
})

test('mapPool runs items with a concurrency cap', async () => {
  let inflight = 0, peak = 0
  const out = await mapPool([1, 2, 3, 4, 5], 2, async (n) => {
    inflight++
    peak = Math.max(peak, inflight)
    await new Promise((ok) => setTimeout(ok, 20))
    inflight--
    return n * 10
  })
  assert.deepEqual(out, [10, 20, 30, 40, 50])
  assert.ok(peak <= 2, `peak concurrency ${peak}`)
})

test('getLogsPaged splits requests into <=100-block ranges and rejects a wide mock RPC', async () => {
  clearLogCache()
  const calls: { from: number; to: number }[] = []
  const rpc = async (_url: string, method: string, params: unknown[] = []) => {
    if (method === 'eth_blockNumber') return '0x' + (77437757 + 215).toString(16)
    if (method !== 'eth_getLogs') throw new Error(method)
    const f = params[0] as { fromBlock: string; toBlock: string }
    const from = Number(BigInt(f.fromBlock)), to = Number(BigInt(f.toBlock))
    if (to - from + 1 > 100) throw new Error('block range greater than 100 max')
    calls.push({ from, to })
    return [{ blockNumber: '0x' + to.toString(16), transactionHash: '0x' + to.toString(16).padStart(64, '0') }]
  }
  const logs = await getLogsPaged(rpc, 'http://x', {
    address: '0xEe8dC96F860824135593f425a5a7F25240558B54',
    topics: ['0xabc', null],
    fromBlock: 77437757,
  })
  assert.equal(calls.length, 3)
  for (const c of calls) assert.ok(c.to - c.from + 1 <= 100, JSON.stringify(c))
  assert.equal(logs.length, 3)
})

test('getLogsPaged caches scanned ranges and only fetches new blocks', async () => {
  clearLogCache()
  let latest = 77437757 + 50
  const calls: { from: number; to: number }[] = []
  const rpc = async (_url: string, method: string, params: unknown[] = []) => {
    if (method === 'eth_blockNumber') return '0x' + latest.toString(16)
    const f = params[0] as { fromBlock: string; toBlock: string }
    const from = Number(BigInt(f.fromBlock)), to = Number(BigInt(f.toBlock))
    if (to - from + 1 > 100) throw new Error('block range greater than 100 max')
    calls.push({ from, to })
    return []
  }
  const filter = { address: '0xabc', topics: [null], fromBlock: 77437757 }
  await getLogsPaged(rpc, 'http://x', filter)
  assert.deepEqual(calls, [{ from: 77437757, to: 77437807 }])
  calls.length = 0
  await getLogsPaged(rpc, 'http://x', filter)
  assert.deepEqual(calls, []) // no new blocks
  latest = 77437757 + 120
  await getLogsPaged(rpc, 'http://x', filter)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].from, 77437808)
  assert.equal(calls[0].to, 77437877)
  assert.ok(calls[0].to - calls[0].from + 1 <= 100)
})

test('logCacheKey is stable for the same address and topics', () => {
  assert.equal(
    logCacheKey('0xEe8dC96F860824135593f425a5a7F25240558B54', ['0xAB', null]),
    logCacheKey('0xee8dc96f860824135593f425a5a7f25240558b54', ['0xAB', null]),
  )
})

test('getLogsPaged retries rate-limited chunks and then returns', async () => {
  clearLogCache()
  let fails = 2
  const rpc = async (_url: string, method: string, params: unknown[] = []) => {
    if (method === 'eth_blockNumber') return '0x64' // 100
    if (fails > 0) { fails--; throw new Error('over rate limit') }
    return [{ blockNumber: '0x64', transactionHash: '0x' + '11'.repeat(32) }]
  }
  const logs = await getLogsPaged(rpc, 'http://x', { address: '0xabc', topics: [null], fromBlock: 1 }, { span: 100, concurrency: 1 })
  assert.equal(fails, 0)
  assert.equal(logs.length, 1)
})
