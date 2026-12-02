/** Page eth_getLogs in inclusive windows of at most LOG_BLOCK_SPAN blocks.
 *  X Layer public RPCs reject a range greater than 100. */

const RATE_RE = /rate limit|too many requests|429|limit exceeded|call rate|over rate/i
export function isRateLimit(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  return RATE_RE.test(msg)
}

export const LOG_BLOCK_SPAN = 100
export const LOG_CONCURRENCY = 2

const hexNum = (n: number) => '0x' + BigInt(n).toString(16)
export type Log = { address: `0x${string}`; topics: `0x${string}`[]; data: `0x${string}`; blockNumber: `0x${string}`; transactionHash: `0x${string}` }


export async function rpcRetry<T>(fn: () => Promise<T>, tries = 6, baseMs = 400): Promise<T> {
  let last: unknown
  for (let i = 0; i < tries; i++) {
    try { return await fn() }
    catch (e) {
      if (!isRateLimit(e)) throw e
      last = e
      if (i === tries - 1) break
      await new Promise((ok) => setTimeout(ok, baseMs * 2 ** i))
    }
  }
  throw last
}


export type LogRange = { from: number; to: number }

/** Inclusive ranges of at most `span` blocks covering [fromBlock, toBlock]. */
export function logRanges(fromBlock: number, toBlock: number, span = LOG_BLOCK_SPAN): LogRange[] {
  if (!Number.isInteger(fromBlock) || !Number.isInteger(toBlock)) throw new Error('block numbers must be integers')
  if (span < 1) throw new Error('span must be at least 1')
  if (toBlock < fromBlock) return []
  const out: LogRange[] = []
  for (let from = fromBlock; from <= toBlock; from += span) {
    const to = Math.min(toBlock, from + span - 1)
    out.push({ from, to })
  }
  return out
}

export function rangeSize(r: LogRange): number {
  return r.to - r.from + 1
}

export async function mapPool<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  const workers = Math.min(Math.max(1, limit), items.length || 1)
  await Promise.all(Array.from({ length: items.length === 0 ? 0 : workers }, async () => {
    for (;;) {
      const i = next++
      if (i >= items.length) return
      out[i] = await fn(items[i], i)
    }
  }))
  return out
}

export type RpcFn = (url: string, method: string, params?: unknown[]) => Promise<any>

type CacheEntry = { scannedTo: number; fromBlock: number; logs: Log[] }
const cache = new Map<string, CacheEntry>()

export function logCacheKey(address: string, topics: (string | null)[]): string {
  return `${address.toLowerCase()}|${topics.map((t) => t ?? 'null').join(',')}`
}

export function clearLogCache() { cache.clear() }

export async function getLogsPaged(
  rpc: RpcFn,
  url: string,
  filter: { address: string; topics: (string | null)[]; fromBlock: number; toBlock?: number | 'latest' },
  opts: { span?: number; concurrency?: number } = {},
): Promise<Log[]> {
  const span = opts.span ?? LOG_BLOCK_SPAN
  const concurrency = opts.concurrency ?? LOG_CONCURRENCY
  const latestHex = filter.toBlock == null || filter.toBlock === 'latest'
    ? await rpcRetry(() => rpc(url, 'eth_blockNumber', []))
    : hexNum(filter.toBlock)
  const latest = Number(BigInt(latestHex))
  const start = filter.fromBlock
  if (latest < start) return []
  const key = logCacheKey(filter.address, filter.topics)
  const hit = cache.get(key)
  const scanFrom = hit && hit.fromBlock === start && hit.scannedTo >= start - 1 ? hit.scannedTo + 1 : start
  const prior = scanFrom > start && hit && hit.fromBlock === start ? hit.logs : []
  if (scanFrom > latest) return prior
  const ranges = logRanges(scanFrom, latest, span)
  const parts = await mapPool(ranges, concurrency, (r) => {
    if (rangeSize(r) > span) throw new Error(`log range ${r.from}-${r.to} exceeds ${span}`)
    return rpcRetry(() => rpc(url, 'eth_getLogs', [{
      address: filter.address,
      topics: filter.topics,
      fromBlock: hexNum(r.from),
      toBlock: hexNum(r.to),
    }])) as Promise<Log[]>
  })
  const logs = prior.concat(parts.flat())
  cache.set(key, { scannedTo: latest, fromBlock: start, logs })
  return logs
}
