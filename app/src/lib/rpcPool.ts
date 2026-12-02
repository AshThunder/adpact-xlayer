/** Official X Layer mainnet RPC fallbacks, retry/backoff, and user-facing load errors. */

export const MAINNET_RPCS = [
  'https://rpc.xlayer.tech',
  'https://xlayerrpc.okx.com',
] as const

export const LOAD_ERROR = 'The network is busy. Retry to load this page.'

const RATE_RE = /rate limit|too many requests|429|limit exceeded|call rate|over rate/i
const NET_RE = /failed to fetch|networkerror|network error|fetch failed|timeout|timed out|econnreset|enotfound|503|502|504|408/i
const FATAL_RE = /block range|execution reverted|invalid (argument|params)|method not found|revert/i

export function normalizeRpcUrl(url: string): string {
  return String(url || '').trim().replace(/\/$/, '')
}

export function isLocalRpc(url: string): boolean {
  try {
    const host = new URL(url).hostname
    return host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host.endsWith('.local')
  } catch {
    return true
  }
}

/** Preferred URL first, then official mainnet fallbacks. Local/anvil URLs stay single-host. */
export function endpointsFor(preferred: string): string[] {
  const p = normalizeRpcUrl(preferred)
  if (!p) return [...MAINNET_RPCS]
  if (isLocalRpc(p)) return [p]
  const official = MAINNET_RPCS.map(normalizeRpcUrl)
  const rest = official.filter((u) => u !== p)
  if (official.includes(p)) return [p, ...rest]
  return [p, ...official]
}

export function isRateLimit(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  const code = (err as { code?: number | string } | undefined)?.code
  return RATE_RE.test(msg) || code === 429 || code === '429'
}

export function isRetryable(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  if (FATAL_RE.test(msg) && !RATE_RE.test(msg)) return false
  return isRateLimit(err) || NET_RE.test(msg)
}

/** Never return raw RPC text. Load/read failures always get a retry prompt. */
export function userFacingLoadError(_err?: unknown): string {
  return LOAD_ERROR
}

export function userFacingActionError(err: unknown): string {
  if (isRateLimit(err) || (isRetryable(err) && NET_RE.test(err instanceof Error ? err.message : String(err)))) return LOAD_ERROR
  const msg = err instanceof Error ? err.message : String(err)
  if (RATE_RE.test(msg) || /json-rpc|eth_get|eth_call|http error|rpc error/i.test(msg)) return LOAD_ERROR
  return msg || LOAD_ERROR
}

const sticky = new Map<string, string>()

export function rememberEndpoint(preferred: string, used: string) {
  const p = normalizeRpcUrl(preferred)
  const u = normalizeRpcUrl(used)
  if (p && u && !isLocalRpc(p)) sticky.set(p, u)
}

export function orderedEndpoints(preferred: string): string[] {
  const list = endpointsFor(preferred)
  const pin = sticky.get(normalizeRpcUrl(preferred))
  if (pin && list.includes(pin)) return [pin, ...list.filter((u) => u !== pin)]
  return list
}

export async function withFallback<T>(
  preferred: string,
  fn: (url: string) => Promise<T>,
  opts: { rounds?: number; baseMs?: number } = {},
): Promise<T> {
  const urls = orderedEndpoints(preferred)
  const rounds = opts.rounds ?? 3
  const baseMs = opts.baseMs ?? 300
  let last: unknown
  const max = Math.max(urls.length * rounds, 1)
  for (let i = 0; i < max; i++) {
    const url = urls[i % urls.length]
    try {
      const out = await fn(url)
      rememberEndpoint(preferred, url)
      return out
    } catch (e) {
      last = e
      if (!isRetryable(e)) throw e
      if (i < max - 1) await new Promise((ok) => setTimeout(ok, baseMs * 2 ** Math.floor(i / urls.length)))
    }
  }
  throw last
}

export function resetRpcPool() { sticky.clear() }
