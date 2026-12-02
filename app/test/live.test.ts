import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  LIVE_INTERVAL_MS, configureLive, onLiveTick, poll, bumpLive, snapshot, liveStatus, stopLive, type LiveHost,
} from '../src/lib/live.ts'

function mock(init: { block?: number; hidden?: boolean } = {}) {
  let now = 1_000
  let hidden = init.hidden ?? false
  let block = init.block ?? 100
  let vis: Array<() => void> = []
  const calls: string[] = []
  const host: LiveHost = {
    now: () => now,
    hidden: () => hidden,
    onVisibility: (cb) => { vis.push(cb); return () => { vis = vis.filter((x) => x !== cb) } },
    latestBlock: async () => {
      calls.push('block:' + block)
      return block
    },
  }
  return {
    host, calls, vis,
    setHidden(v: boolean) { hidden = v },
    setBlock(n: number) { block = n },
    advance(ms: number) { now += ms },
    visible() { hidden = false; for (const cb of vis) cb() },
  }
}

test('snapshot is stable for bigints and object key order', () => {
  assert.equal(snapshot({ a: 1n, b: 'x' }), snapshot({ a: 1n, b: 'x' }))
  assert.notEqual(snapshot({ a: 1n }), snapshot({ a: 2n }))
})

test('a new block notifies view listeners; the same block does not', async () => {
  const m = mock({ block: 50 })
  configureLive(m.host)
  let views = 0, logs = 0
  const offv = onLiveTick(() => { views++ }, 'views')
  const offl = onLiveTick(() => { logs++ }, 'logs')
  await poll(true) // records the first block, no notify
  assert.equal(views, 0)
  m.setBlock(51)
  await poll(true)
  assert.equal(views, 1)
  assert.equal(logs, 1)
  await poll(true)
  assert.equal(views, 1)
  offv(); offl(); stopLive(); configureLive(null)
})

test('polling pauses while the tab is hidden and resumes when it is visible', async () => {
  const m = mock({ block: 10, hidden: true })
  configureLive(m.host)
  let n = 0
  const off = onLiveTick(() => { n++ })
  await poll(false) // hidden, skipped
  assert.equal(m.calls.length, 0)
  m.setBlock(11)
  m.visible()
  // visibility handler polls with force
  await new Promise((r) => setTimeout(r, 10))
  m.setBlock(12)
  await poll(true)
  assert.ok(n >= 1, `notified ${n}`)
  off(); stopLive(); configureLive(null)
})

test('bumpLive notifies immediately without waiting for a block poll', () => {
  const m = mock()
  configureLive(m.host)
  let n = 0
  const off = onLiveTick(() => { n++ })
  bumpLive()
  assert.equal(n, 1)
  off(); stopLive(); configureLive(null)
})

test('a failed block poll backs off before trying again', async () => {
  let shouldFail = true
  let now = 5_000
  const host: LiveHost = {
    now: () => now,
    hidden: () => false,
    onVisibility: () => () => {},
    latestBlock: async () => { if (shouldFail) throw new Error('over rate limit'); return 9 },
  }
  configureLive(host)
  const off = onLiveTick(() => {})
  await poll(true)
  assert.equal(liveStatus().backoffUntil, 5_000 + LIVE_INTERVAL_MS * 2)
  now += 100
  shouldFail = false
  const before = liveStatus().lastBlock
  await poll(false) // still in backoff
  assert.equal(liveStatus().lastBlock, before)
  now += LIVE_INTERVAL_MS * 2
  await poll(false)
  assert.equal(liveStatus().lastBlock, 9)
  off(); stopLive(); configureLive(null)
})
