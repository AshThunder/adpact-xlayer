import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { fetchHandleProof, handleChallengeOf, isDemo, linkHandleTx, readLinkedHandle, unlinkHandleTx } from '@/lib/chain'
import { HANDLE_RE, normalizeHandle, parseTweetUrl, tweetIntent } from '@/lib/handle'
import { useWallet } from '@/lib/wallet'
import { Check, Icon, useAction } from './bits'

type Ctx = { handle: string; open: () => void; reload: () => void }
const XCtx = createContext<Ctx>({ handle: '', open: () => {}, reload: () => {} })
export const useXConnect = () => useContext(XCtx)

export function XConnectProvider({ children }: { children: ReactNode }) {
  const w = useWallet()
  const [handle, setHandle] = useState('')
  const [show, setShow] = useState(false)
  const load = useCallback(() => { void readLinkedHandle(w.address).then(setHandle).catch(() => setHandle('')) }, [w.address])
  useEffect(() => { load() }, [load])
  return (
    <XCtx.Provider value={{ handle, open: () => setShow(true), reload: load }}>
      {children}
      {show && <XConnectModal onClose={() => { setShow(false); load() }} current={handle} />}
    </XCtx.Provider>
  )
}

export function XConnectButton({ className = 'btn o sm' }: { className?: string }) {
  const { handle, open } = useXConnect()
  const w = useWallet()
  if (!w.address) return null
  return (
    <button type="button" className={`${className}${handle ? ' x-on' : ''}`} onClick={open} aria-pressed={!!handle}>
      {handle ? <><Check />@{handle}</> : 'Verify 𝕏'}
    </button>
  )
}

/** One verified-handle control for page bodies. Never pair a HandleBadge with XConnectButton — that rendered two identical pills. */
export function LinkedHandleField({ hint }: { hint: string }) {
  const { handle } = useXConnect()
  return (
    <div className="linked-handle">
      {handle ? null : <p className="hint">{hint}</p>}
      <div style={{ marginTop: handle ? 0 : 8 }}><XConnectButton /></div>
    </div>
  )
}

function XConnectModal({ onClose, current }: { onClose: () => void; current: string }) {
  const w = useWallet()
  const act = useAction()
  const [handleInput, setHandleInput] = useState(current)
  const [code, setCode] = useState('')
  const [takenBy, setTakenBy] = useState<string | null>(null)
  const [tweetUrl, setTweetUrl] = useState('')
  const [linked, setLinked] = useState(current)
  const [step, setStep] = useState(current ? 2 : 0)
  const handle = normalizeHandle(handleInput)
  const bad = handle && !HANDLE_RE.test(handle) ? 'X handles are 1 to 15 letters, numbers or _.' : undefined
  const connected = step === 2 && !!linked && linked === handle

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [onClose])

  async function getCode() {
    if (!handle || bad) return
    if (!w.address) { await w.connect(); return }
    await act.run('challenge', async () => {
      const r = await handleChallengeOf(w.address!, handle)
      if (r.takenBy) { setTakenBy(r.takenBy); throw new Error('This X account is already verified by another wallet.') }
      setTakenBy(null)
      setCode(r.code)
      setStep(1)
    })
  }

  async function verify() {
    if (!w.wallet || !code) return
    await act.run('verify', async () => {
      const post = parseTweetUrl(tweetUrl)
      const r = await fetchHandleProof(w.address!, handle, post)
      if (r.verdict !== 'handle-ok' || !r.signature) throw new Error(r.reasons?.join('; ') || 'The post does not contain your challenge code, or the sources disagreed.')
      await linkHandleTx(w.wallet!, handle, r.postId || post, BigInt(r.checkedAt), r.signature)
      setLinked(handle); setStep(2)
    })
  }

  async function simulate() {
    if (!handle || bad) return
    if (!w.wallet) { await w.connect(); return }
    await act.run('simulate', async () => {
      const r = await handleChallengeOf(w.address!, handle)
      if (r.takenBy) throw new Error('This X account is already verified by another wallet.')
      setCode(r.code)
      await linkHandleTx(w.wallet!, handle, 1n, BigInt(Math.floor(Date.now() / 1000)), '0x' + 'ab'.repeat(65))
      setLinked(handle); setStep(2)
    })
  }

  async function disconnect() {
    if (!w.wallet) return
    await act.run('unlink', async () => { await unlinkHandleTx(w.wallet!); setLinked(''); setStep(0); setCode('') })
  }

  const tweet = code ? tweetIntent(code) : null
  const short = w.address ? `${w.address.slice(0, 6)}…${w.address.slice(-4)}` : 'Not connected'

  return (
    <div className="xoverlay" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="xmodal" role="dialog" aria-modal="true" aria-labelledby="xconnect-title">
        <div className="xhead">
          <div className="xbrand" aria-hidden="true">𝕏</div>
          <div>
            <h2 id="xconnect-title">{connected ? 'Your verified 𝕏 profile' : 'Verify your 𝕏 account'}</h2>
            <p>Prove account ownership via a challenge tweet</p>
          </div>
          <button type="button" className="xclose" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="xwallet"><span>Connected wallet</span><span className="mono">{short}</span></div>

        {connected ? (
          <div className="xdone">
            <div className="xavatar">𝕏</div>
            <div>
              <p className="h">@{linked} <Check /></p>
              <p className="hint">{isDemo() ? 'Simulated in the demo. Nothing was posted to 𝕏.' : 'Verified by a public challenge tweet, bound to this wallet on X Layer.'}</p>
            </div>
            <button type="button" className="btn o sm" onClick={() => void disconnect()} disabled={!!act.busy}>{act.busy ? 'Removing…' : 'Disconnect'}</button>
          </div>
        ) : (
          <>
            <ol className="xsteps">
              {['Handle', 'Post & verify'].map((label, i) => (
                <li key={label} className={i < step ? 'done' : i === step ? 'current' : ''} aria-current={i === step ? 'step' : undefined}>
                  <span className="xdot">{i < step ? <Check /> : i + 1}</span>
                  {label}
                </li>
              ))}
            </ol>

            {step === 0 && (
              <div className="xbody">
                <label htmlFor="x-handle">X / Twitter handle</label>
                <div className="xinput">
                  <span aria-hidden="true">@</span>
                  <input id="x-handle" className="inp mono" autoComplete="off" spellCheck={false} autoCapitalize="none" placeholder="your_handle" value={handleInput} onChange={(e) => setHandleInput(e.target.value)} disabled={!!act.busy} />
                </div>
                {bad && <p className="err">{bad}</p>}
                {takenBy && <p className="alert" role="alert">This X account is already verified by another wallet. Each account can only be linked to one wallet.</p>}
                <button type="button" className="btn y full" style={{ marginTop: 20 }} disabled={!!act.busy || !handle || !!bad} onClick={() => void getCode()}>
                  {act.busy ? 'Generating…' : 'Get your challenge code'}
                </button>
                {isDemo() && (
                  <button type="button" className="btn o full" style={{ marginTop: 8 }} disabled={!!act.busy || !handle || !!bad} onClick={() => void simulate()}>
                    Simulate verification (demo)
                  </button>
                )}
              </div>
            )}

            {step === 1 && tweet && (
              <div className="xbody">
                {isDemo() && <p className="alert ok">Demo: you can skip the tweet and simulate verification. The code below is what a live user would post.</p>}
                <p className="hint">Post this exact code from @{handle}. The verifier reads the public post from two sources. No X API key is used.</p>
                <p className="xcode" translate="no">{code}</p>
                <a className="btn k full" href={tweet.url} target="_blank" rel="noreferrer">Post the tweet</a>
                <label htmlFor="x-url" style={{ marginTop: 20, display: 'block' }}>Tweet URL</label>
                <input id="x-url" className="inp mono" autoComplete="off" placeholder="https://x.com/your_handle/status/…" value={tweetUrl} onChange={(e) => setTweetUrl(e.target.value)} />
                <button type="button" className="btn y full" style={{ marginTop: 16 }} disabled={!!act.busy || !tweetUrl} onClick={() => void verify()}>
                  {act.busy ? 'Checking the tweet…' : 'Confirm verification'}
                </button>
                {isDemo() && (
                  <button type="button" className="btn o full" style={{ marginTop: 8 }} disabled={!!act.busy} onClick={() => void simulate()}>
                    Simulate verification (demo)
                  </button>
                )}
                <button type="button" className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => { setStep(0); setCode(''); act.setError(undefined) }}>Back</button>
              </div>
            )}
            {act.error && <p className="alert" role="alert" style={{ marginTop: 16 }}>{act.error}</p>}
          </>
        )}
      </div>
    </div>
  )
}

export function HandleBadge({ handle, empty = 'Not connected' }: { handle?: string; empty?: string }) {
  if (!handle) return <span className="hint">{empty}</span>
  return <span className="xbadge"><Check />@{handle}</span>
}
