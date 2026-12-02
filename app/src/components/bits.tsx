import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { onDemoChange, isDemo, fmtAmount, trancheAmount, latestBlock, type Deal, type Status } from '@/lib/chain'
import { userFacingActionError, userFacingLoadError } from '@/lib/rpcPool'
import { bumpLive, configureLive, noteUpdated, onLiveTick, onUpdatedCue, snapshot, startLive } from '@/lib/live'
import { fmtDate } from '@/lib/time'

export const Check = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8.5 6.5 12 13 4.5" /></svg>
)
export const Logo = () => <img src="/logo.svg" alt="" width={32} height={32} />

/** Line icons (Lucide geometry, 24px grid, currentColor). */
const P: Record<string, ReactNode> = {
  wallet: <><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" /><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" /></>,
  lock: <><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></>,
  link: <><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></>,
  scan: <><path d="M3 7V5a2 2 0 0 1 2-2h2" /><path d="M17 3h2a2 2 0 0 1 2 2v2" /><path d="M21 17v2a2 2 0 0 1-2 2h-2" /><path d="M7 21H5a2 2 0 0 1-2-2v-2" /><path d="m8 12 3 3 5-6" /></>,
  coins: <><circle cx="8" cy="8" r="6" /><path d="M18.09 10.37A6 6 0 1 1 10.34 18" /><path d="M7 6h1v4" /><path d="m16.71 13.88.7.71-2.82 2.82" /></>,
  check: <path d="M20 6 9 17l-5-5" />,
  checkCircle: <><circle cx="12" cy="12" r="10" /><path d="m9 12 2 2 4-4" /></>,
  chevron: <path d="m6 9 6 6 6-6" />,
  arrow: <><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></>,
  menu: <><path d="M4 6h16" /><path d="M4 12h16" /><path d="M4 18h16" /></>,
  close: <><path d="M18 6 6 18" /><path d="m6 6 12 12" /></>,
  shield: <><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" /></>,
  zap: <path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" />,
  clock: <><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></>,
  box: <><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /><path d="m3.3 7 8.7 5 8.7-5" /><path d="M12 22V12" /></>,
  route: <><circle cx="6" cy="19" r="3" /><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15" /><circle cx="18" cy="5" r="3" /></>,
  megaphone: <><path d="m3 11 18-5v12L3 14v-3z" /><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" /></>,
  user: <><circle cx="12" cy="8" r="5" /><path d="M20 21a8 8 0 0 0-16 0" /></>,
  sparkle: <path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0L14.06 8.5A2 2 0 0 0 15.5 9.94l6.14 1.58a.5.5 0 0 1 0 .96L15.5 14.06a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z" />,
}
export function Icon({ name, label }: { name: keyof typeof P | string; label?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>{P[name]}</svg>
  )
}

export function LoadError({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <div className="wrap">
      <div className="alert" role="alert" style={{ marginTop: 40 }}>
        <p style={{ margin: 0 }}>{error}</p>
        <button type="button" className="btn sm" onClick={onRetry} style={{ marginTop: 12 }}>Retry</button>
      </div>
    </div>
  )
}

/** Re-runs `fn` on mount, on demand, and whenever the demo state changes. */
function ensureBrowserLive() {
  if (typeof document === 'undefined' || isDemo()) return
  configureLive({
    now: () => Date.now(),
    hidden: () => document.visibilityState === 'hidden',
    onVisibility: (cb) => {
      const h = () => cb()
      document.addEventListener('visibilitychange', h)
      return () => document.removeEventListener('visibilitychange', h)
    },
    latestBlock,
  })
  startLive()
}

export function LiveCue() {
  const [on, setOn] = useState(false)
  const tRef = useRef<number>(0)
  useEffect(() => onUpdatedCue(() => {
    setOn(true)
    if (tRef.current) window.clearTimeout(tRef.current)
    tRef.current = window.setTimeout(() => setOn(false), 2500)
  }), [])
  return <span className={on ? 'live-cue on' : 'live-cue'} role="status" aria-live="polite">{on ? 'Updated' : ''}</span>
}

export function useData<T>(fn: () => Promise<T>, deps: unknown[] = [], opts?: { live?: boolean | 'logs' }) {
  const live = opts?.live ?? true
  const [data, setData] = useState<T>()
  const [error, setError] = useState<string>()
  const dataRef = useRef<T | undefined>(undefined)
  const load = useCallback((mode: 'full' | 'quiet' = 'full') => {
    return fn().then((d) => {
      const prev = dataRef.current === undefined ? undefined : snapshot(dataRef.current)
      const next = snapshot(d)
      dataRef.current = d
      setData(d)
      setError(undefined)
      if (mode === 'quiet' && prev !== undefined && prev !== next) noteUpdated()
    }).catch((e) => {
      if (dataRef.current === undefined) setError(userFacingLoadError(e))
    })
  }, deps) // eslint-disable-line
  useEffect(() => {
    load('full')
    if (isDemo()) return onDemoChange(() => load('full'))
    if (!live) return
    ensureBrowserLive()
    return onLiveTick(() => { void load('quiet') }, live === 'logs' ? 'logs' : 'views')
  }, [load])
  return { data, error, reload: () => load('full') }
}

/** Runs an async action with busy and error state. */
export function useAction() {
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<string>()
  const run = useCallback(async (label: string, f: () => Promise<unknown>) => {
    setBusy(label); setError(undefined)
    try { const out = await f(); bumpLive(); return out } catch (e: any) { setError(userFacingActionError(e)) } finally { setBusy(undefined) }
  }, [])
  return { busy, error, setError, run }
}

export type SlotState = 'open' | 'claimed' | 'live' | 'paid' | 'refunded'
export function slotState(d: Deal): SlotState {
  if (d.status === 'Paid') return 'paid'
  if (d.status === 'Refunded') return 'refunded'
  if (d.status === 'Live') return 'live'
  return /^0x0{40}$/i.test(d.terms.kol) ? 'open' : 'claimed'
}
const LABEL: Record<SlotState, string> = { open: 'Open', claimed: 'Claimed', live: 'Post live', paid: 'Paid', refunded: 'Refunded' }
export function StatusChip({ d, status }: { d?: Deal; status?: Status }) {
  const s = d ? slotState(d) : (status === 'Paid' ? 'paid' : status === 'Refunded' ? 'refunded' : status === 'Live' ? 'live' : 'claimed')
  const partial = d && d.status === 'Live' && d.released > 0n
  return <span className={`chipx ${s}`}>{s === 'paid' && <Check />}{partial ? `Paid ${d!.nextTranche} of ${d!.terms.at.length}` : LABEL[s]}</span>
}

export function Field({ label, id, error, hint, children }: { label: string; id: string; error?: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? <p className="err" id={`${id}-err`}>{error}</p> : hint ? <p className="hint">{hint}</p> : null}
    </div>
  )
}

/** Compact payout schedule. Single payouts read as one line; stages list each date. */
export function Schedule({ d, bps }: { d: Deal; bps: bigint }) {
  const t = d.terms
  return (
    <div className="sched" role="list">
      {t.at.map((at, i) => {
        const g = trancheAmount(t, i)
        const paid = i < d.nextTranche
        const cls = paid ? 'paid' : i === d.nextTranche && d.status === 'Live' ? 'next' : ''
        return (
          <div role="listitem" key={i} className={`row ${cls}`}>
            <span className="dot">{paid && <Check />}</span>
            <span>{t.at.length > 1 ? `Payout ${i + 1} · ${t.bps[i] / 100}%` : 'Payout'}<span className="when"> · {paid ? 'paid' : d.status === 'Refunded' ? 'refunded to the project' : `after a check on ${fmtDate(at)}`}</span></span>
            <span className="amt">{fmtAmount(t.token, g - (g * bps) / 10000n)}</span>
          </div>
        )
      })}
    </div>
  )
}

export function Loading({ what = 'Loading…' }: { what?: string }) {
  return <p className="loading wrap" role="status">{what}</p>
}
