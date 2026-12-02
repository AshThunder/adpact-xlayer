/** Light in-page refresh: poll for a new block while the tab is visible, pause when hidden. */

export const LIVE_INTERVAL_MS = 10_000

export type LiveHost = {
  now: () => number
  hidden: () => boolean
  onVisibility: (cb: () => void) => () => void
  latestBlock: () => Promise<number>
}

export type LiveKind = 'views' | 'logs'

type Listener = { fn: () => void; kind: LiveKind }

const listeners = new Set<Listener>()
const cueFns = new Set<(at: number) => void>()
let host: LiveHost | null = null
let timer: ReturnType<typeof setInterval> | null = null
let unvis: (() => void) | null = null
let lastBlock = 0
let inflight = false
let backoffUntil = 0
let started = false

export function snapshot(data: unknown): string {
  return JSON.stringify(data, (_k, v) => (typeof v === 'bigint' ? v.toString() + 'n' : v))
}

export function configureLive(next: LiveHost | null) {
  stopLive()
  host = next
  lastBlock = 0
  backoffUntil = 0
  if (next && listeners.size) startLive()
}

export function startLive(next?: LiveHost) {
  if (next) host = next
  if (!host || started) return
  started = true
  unvis = host.onVisibility(() => {
    if (!host?.hidden()) void poll(true)
  })
  timer = setInterval(() => { void poll(false) }, LIVE_INTERVAL_MS)
}

export function stopLive() {
  started = false
  if (timer) clearInterval(timer)
  timer = null
  unvis?.()
  unvis = null
}

function ensure() {
  if (!started && host) startLive()
}

export function onLiveTick(fn: () => void, kind: LiveKind = 'views'): () => void {
  const rec: Listener = { fn, kind }
  listeners.add(rec)
  ensure()
  return () => {
    listeners.delete(rec)
    if (listeners.size === 0) stopLive()
  }
}

export function bumpLive() { notifyAll() }

function notifyAll() {
  for (const l of listeners) {
    try { l.fn() } catch { /* page will surface its own errors */ }
  }
}

export async function poll(force: boolean) {
  if (!host) return
  if (host.hidden() && !force) return
  if (inflight) return
  const t = host.now()
  if (!force && t < backoffUntil) return
  inflight = true
  try {
    const n = await host.latestBlock()
    const first = lastBlock === 0
    if (n !== lastBlock) {
      lastBlock = n
      if (!first) notifyAll()
    }
    backoffUntil = 0
  } catch {
    backoffUntil = host.now() + LIVE_INTERVAL_MS * 2
  } finally {
    inflight = false
  }
}

export function noteUpdated(at = (host?.now() ?? Date.now())) {
  for (const fn of cueFns) fn(at)
}

export function onUpdatedCue(fn: (at: number) => void): () => void {
  cueFns.add(fn)
  return () => { cueFns.delete(fn) }
}

/** Test hook: current scheduler flags. */
export function liveStatus() {
  return { started, lastBlock, backoffUntil, listeners: listeners.size }
}
