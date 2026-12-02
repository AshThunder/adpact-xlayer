import { useEffect, useMemo, useRef, useState } from 'react'
import { regexParse, validateDraft, schedule, defaultDraft, type Draft, type Span } from '@/lib/parse.js'
import { approveToken, chainTime, createDealTx, fmtAmount, formatEther, isDemo, parseUnits, platformBps, revertReason, setupFee, tokenAddr, tokenAllowance, cfg, ZERO, type Terms } from '@/lib/chain'
import { useWallet } from '@/lib/wallet'
import { Check, Field, Icon, useAction } from '@/components/bits'
import { fmtDate } from '@/lib/time'

const EXAMPLES = [
  '$500 for 10 creators over a month, post is for X Layer TapeOut, must contain #TapeOut and web3.okx.com/xlayer',
  '80 USDT each for 4 creators, keep it up 2 weeks, mention @XLayerOfficial',
  '$1,200 for 3 creators over 2 months, paid in stages, link okx.com/web3',
]
const SPLITS: { label: string; bps: number[] }[] = [{ label: '30 / 70', bps: [3000, 7000] }, { label: '50 / 50', bps: [5000, 5000] }, { label: '50 / 30 / 20', bps: [5000, 3000, 2000] }]
type Parsed = { draft: Draft; spans: Span[]; source: 'gemini' | 'fallback'; reason?: string }

async function parse(text: string): Promise<Parsed> {
  try {
    const r = await fetch('/api/parse', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(9000) })
    if (!r.ok) throw new Error(String(r.status))
    const j = await r.json()
    if (!j?.draft) throw new Error('bad response')
    // Re-validate on this side too; the server's word is not enough.
    return { draft: { ...defaultDraft(), ...j.draft }, spans: Array.isArray(j.spans) ? j.spans : regexParse(text).spans, source: j.source === 'gemini' ? 'gemini' : 'fallback', reason: j.reason }
  } catch {
    const l = regexParse(text)
    return { ...l, source: 'fallback', reason: 'offline' }
  }
}

function Sentence({ text, spans }: { text: string; spans: Span[] }) {
  const out: React.ReactNode[] = []
  let at = 0
  spans.forEach((s, i) => {
    if (s.start > at) out.push(text.slice(at, s.start))
    out.push(<span key={i} className={`tk ${s.kind}`}>{text.slice(s.start, s.end)}</span>)
    at = s.end
  })
  out.push(text.slice(at))
  return <>{out}</>
}

const num = (v: string) => (v.trim() === '' ? NaN : Number(v))
const shown = (n: number) => (Number.isFinite(n) && n !== 0 ? String(n) : '')

const STEPS = ['Campaign', 'Budget', 'Timing', 'Post rules', 'Review'] as const
const STEP_KEYS: (keyof Draft | 'rules')[][] = [[], ['perSlot', 'slots', 'total', 'token'], ['postWindowDays', 'durationDays', 'split'], ['link', 'tag', 'text', 'rules', 'handles', 'wallets'], []]
const motion = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth') as ScrollBehavior

export default function NewCampaign() {
  const w = useWallet()
  const [mode, setMode] = useState<'form' | 'describe'>('form')
  const [step, setStep] = useState(0)
  const [seen, setSeen] = useState<number[]>([])
  const [text, setText] = useState('')
  const [parsed, setParsed] = useState<Parsed>()
  const [sentence, setSentence] = useState('')
  const [d, setD] = useState<Draft>(() => ({ ...defaultDraft(), slots: 3, perSlot: 100, total: 300 }))
  const [name, setName] = useState('')
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  const [fee1, setFee] = useState<bigint>()
  const [bps, setBps] = useState(250n)
  const [progress, setProgress] = useState<{ label: string; state: string }[]>([])
  const act = useAction()
  const topRef = useRef<HTMLDivElement>(null)

  const n = d.stages ? d.split.length : 1
  useEffect(() => { setupFee(n).then(setFee).catch(() => {}); platformBps().then(setBps).catch(() => {}); chainTime().then((t) => setNow(Number(t))).catch(() => {}) }, [n])

  const v = useMemo(() => validateDraft(d), [d])
  const sch = useMemo(() => schedule(d, now), [d, now])
  const set = (p: Partial<Draft>) => setD((x) => {
    const y = { ...x, ...p }
    y.total = Math.round(y.perSlot * y.slots * 1e6) / 1e6
    return y
  })
  const stepErr = (i: number) => STEP_KEYS[i].some((k) => v.errors[k])
  const firstBad = () => { const i = STEP_KEYS.findIndex((_, j) => stepErr(j)); return i < 0 ? STEPS.length - 1 : i }
  const go = (i: number) => { setSeen((s) => [...new Set([...s, step])]); setStep(i); setTimeout(() => topRef.current?.scrollIntoView({ behavior: motion(), block: 'start' }), 30) }
  const next = () => { if (stepErr(step)) { setSeen((s) => [...new Set([...s, step])]); return } go(step + 1) }

  async function send(t = text) {
    const s = t.trim()
    if (!s) return
    await act.run('Reading', async () => {
      const p = await parse(s)
      const draft = { ...p.draft, total: Math.round(p.draft.perSlot * p.draft.slots * 1e6) / 1e6 }
      setParsed(p); setSentence(s); setD(draft); setText('')
      setName(p.draft.about || '')
      const bad = validateDraft(draft)
      const i = STEP_KEYS.findIndex((ks) => ks.some((k) => bad.errors[k]))
      setSeen([0, 1, 2, 3]); setStep(i < 0 ? STEPS.length - 1 : i); setMode('form')
      setTimeout(() => topRef.current?.scrollIntoView({ behavior: motion(), block: 'start' }), 50)
    })
  }

  async function confirm() {
    if (!v.ok || fee1 == null) { go(firstBad()); return }
    if (!w.wallet) { await w.connect(); return }
    if (isDemo() && w.role === 'creator') { act.setError('Switch to Project in the demo bar to fund a campaign.'); return }
    const token = tokenAddr(d.token)
    const per = parseUnits(String(d.perSlot), 6)
    const total = per * BigInt(d.slots)
    const steps = Array.from({ length: d.slots }, (_, i) => ({ label: `Slot ${i + 1}${d.handles[i] && d.wallets[i] ? ` for @${d.handles[i]}` : ' (open)'}`, state: 'waiting' }))
    setProgress(steps)
    await act.run('Funding', async () => {
      try {
        if (!isDemo()) {
          const allowance = await tokenAllowance(token, w.wallet!.address, cfg.escrow)
          if (allowance < total) await approveToken(w.wallet!, token, total)
        }
        let campaignId = 0
        for (let i = 0; i < d.slots; i++) {
          setProgress((p) => p.map((x, j) => (j === i ? { ...x, state: 'funding…' } : x)))
          const pre = d.handles[i] && d.wallets[i]
          const t: Terms = {
            kol: pre ? d.wallets[i] : ZERO, token, amount: per, notBefore: BigInt(sch.notBefore), postBy: BigInt(sch.postBy),
            handle: pre ? d.handles[i] : '', link: d.link, tag: d.tag, text: d.text, at: sch.at.map(BigInt), bps: sch.bps,
          }
          const r = await createDealTx(w.wallet!, t, campaignId, fee1, { name: name.trim() || undefined })
          campaignId = r.campaignId
          setProgress((p) => p.map((x, j) => (j === i ? { ...x, state: `deal ${r.dealId} funded` } : x)))
        }
        location.hash = `#/campaign/${campaignId}`
      } catch (e) { throw new Error(revertReason(e)) }
    })
  }

  const err = (k: keyof Draft | 'rules') => (seen.includes(STEP_KEYS.findIndex((ks) => ks.includes(k))) ? v.errors[k] : undefined)
  const tokenSym = d.token
  const setupTotal = fee1 != null ? fee1 * BigInt(Math.max(d.slots || 0, 0)) : undefined
  const totalTxt = Number.isFinite(d.total) ? d.total.toLocaleString('en-US', { minimumFractionDigits: 2 }) : '?'

  return (
    <>
      <section className="page-top">
        <div className="wrap">
          <div className="field-copy">
          <p className="eyebrow">Create campaign</p>
          <h1 style={{ marginTop: 12 }}>Set up a campaign.</h1>
          <p>Four short steps, or describe it in a sentence and let AdPact fill the form. Nothing is funded until you confirm on the last step.</p>
          </div>
        </div>
      </section>
      <div className="wrap main-pad" ref={topRef} style={{ scrollMarginTop: 16 }}>
        <div className="seg" role="group" aria-label="How to set up the campaign">
          <button type="button" className="ch" aria-pressed={mode === 'form'} onClick={() => setMode('form')}><Check />Fill in the form</button>
          <button type="button" className="ch" aria-pressed={mode === 'describe'} onClick={() => setMode('describe')}><Check />Describe it instead</button>
        </div>

        {mode === 'describe' ? (
          <div className="chat" style={{ marginTop: 24 }}>
            <div className="msg-a"><div className="bub">Optional shortcut. Tell me how many creators, how much each, how long the posts must stay up and what each post must contain. I fill the form; you check every field before anything is funded.</div></div>
            <form className="composer" onSubmit={(e) => { e.preventDefault(); void send() }}>
              <label htmlFor="say" className="sr">Describe your campaign</label>
              <textarea id="say" name="say" className="inp" rows={2} autoComplete="off" maxLength={500} value={text} onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send() } }}
                placeholder="$500 for 10 creators over a month, must contain #TapeOut…" />
              <button type="submit" className="btn k" disabled={!!act.busy || !text.trim()}>{act.busy === 'Reading' ? 'Reading…' : 'Fill the form'}</button>
            </form>
            <div>
              <p className="hint">Try one:</p>
              <div className="examples">{EXAMPLES.map((x) => <button type="button" key={x} className="ex" onClick={() => void send(x)}>{x}</button>)}</div>
            </div>
            {act.error && <p className="alert" role="alert">{act.error}</p>}
          </div>
        ) : (
          <div className="draft-grid" style={{ marginTop: 24 }}>
            <div className="stack" style={{ gap: 16 }}>
              {sentence && parsed && (
                <div className="prefill" aria-live="polite">
                  <p className="lab">Filled from your description <span className="src">{parsed.source === 'gemini' ? 'read by Gemini, checked here' : 'read by the built-in parser'}</span></p>
                  <p className="said"><Sentence text={sentence} spans={parsed.spans} /></p>
                </div>
              )}
              <ol className="stepper" aria-label="Steps">
                {STEPS.map((label, i) => {
                  const done = i !== step && seen.includes(i) && !stepErr(i) && i < STEPS.length - 1
                  return (
                    <li key={label}>
                      <button type="button" className={`stp${done ? ' done' : ''}${seen.includes(i) && stepErr(i) ? ' bad' : ''}`} aria-current={i === step ? 'step' : undefined} onClick={() => go(i)}>
                        <span className="n">{done ? <Check /> : i + 1}</span>{label}
                      </button>
                    </li>
                  )
                })}
              </ol>
              <form className="card" onSubmit={(e) => { e.preventDefault(); if (step < STEPS.length - 1) next(); else void confirm() }} noValidate>
                <p className="mono step-of">Step {step + 1} of {STEPS.length}</p>
                {step === 0 && (<>
                  <h2>Name the campaign</h2>
                  <p className="sub">Creators see this on the marketplace and the campaign page. Posts are on X.</p>
                  <div className="fields">
                    <Field label="Campaign name" id="name" hint="Optional. A short title like a product launch."><input id="name" name="name" className="inp" autoComplete="off" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="X Layer TapeOut launch…" /></Field>
                  </div>
                </>)}
                {step === 1 && (<>
                  <h2>Budget</h2>
                  <p className="sub">Each creator gets their own slot with its own locked funds.</p>
                  <div className="fields">
                    <div className="two">
                      <Field label="Pay per creator" id="per" error={err('perSlot')}><input id="per" name="per" className="inp mono" inputMode="decimal" autoComplete="off" aria-invalid={!!err('perSlot')} value={shown(d.perSlot)} onChange={(e) => set({ perSlot: num(e.target.value) })} /></Field>
                      <Field label="Number of creators" id="slots" error={err('slots')}><input id="slots" name="slots" className="inp mono" inputMode="numeric" autoComplete="off" aria-invalid={!!err('slots')} value={shown(d.slots)} onChange={(e) => set({ slots: Math.round(num(e.target.value)) })} /></Field>
                    </div>
                    <div>
                      <p className="lab">Paid in</p>
                      <div className="choices" role="group" aria-label="Token">
                        {(['USDC', 'USDT', 'USDT0'] as const).map((t) => <button type="button" key={t} className="ch" aria-pressed={d.token === t} onClick={() => set({ token: t })}><Check />{t}</button>)}
                      </div>
                    </div>
                    <p className="hint">Total locked: <strong className="mono">{totalTxt} {tokenSym}</strong></p>
                    {err('total') && <p className="err">{err('total')}</p>}
                  </div>
                </>)}
                {step === 2 && (<>
                  <h2>Timing and payout</h2>
                  <p className="sub">Creators post inside the window, then keep the post up until the end.</p>
                  <div className="fields">
                    <div className="two">
                      <Field label="Days to post" id="win" error={err('postWindowDays')}><input id="win" name="win" className="inp mono" inputMode="numeric" autoComplete="off" value={shown(d.postWindowDays)} onChange={(e) => set({ postWindowDays: Math.round(num(e.target.value)) })} /></Field>
                      <Field label="Keep the post up for (days)" id="dur" error={err('durationDays')}><input id="dur" name="dur" className="inp mono" inputMode="numeric" autoComplete="off" value={shown(d.durationDays)} onChange={(e) => set({ durationDays: Math.round(num(e.target.value)) })} /></Field>
                    </div>
                    <button type="button" className="toggle" aria-pressed={d.stages} onClick={() => set({ stages: !d.stages, split: !d.stages ? (d.split.length > 1 ? d.split : SPLITS[0].bps) : d.split })}>
                      <span>Pay in stages<small>Optional. Default 30% when the posting window closes and 70% at the end. Each stage needs a fresh check.</small></span>
                      <span className="box"><Check /></span>
                    </button>
                    {d.stages && (
                      <div className="choices" role="group" aria-label="Split">
                        {SPLITS.map((s) => <button type="button" key={s.label} className="ch mono" aria-pressed={s.bps.join() === d.split.join()} onClick={() => set({ split: s.bps })}><Check />{s.label}</button>)}
                      </div>
                    )}
                    {err('split') && <p className="err">{err('split')}</p>}
                  </div>
                </>)}
                {step === 3 && (<>
                  <h2>What each post must contain</h2>
                  <p className="sub">At least one rule. The verifier checks these on the live post.</p>
                  <div className="fields">
                    <Field label="Link the post must include" id="link" error={err('link')}><input id="link" name="link" className="inp mono" autoComplete="off" spellCheck={false} value={d.link} onChange={(e) => set({ link: e.target.value.trim() })} placeholder="example.com/page…" /></Field>
                    <div className="two">
                      <Field label="#tag or @mention" id="tag" error={err('tag')}><input id="tag" name="tag" className="inp mono" autoComplete="off" spellCheck={false} value={d.tag} onChange={(e) => set({ tag: e.target.value.trim() })} placeholder="#TapeOut…" /></Field>
                      <Field label="Exact text (optional)" id="text" error={err('text')}><input id="text" name="text" className="inp" autoComplete="off" value={d.text} onChange={(e) => set({ text: e.target.value })} placeholder="Built on X Layer…" /></Field>
                    </div>
                    {err('rules') && <p className="err">{err('rules')}</p>}
                    {(d.handles.length > 0 || err('handles') || err('wallets')) && (
                      <div>
                        <p className="lab">Named creators</p>
                        <p className="hint">{d.handles.map((h) => '@' + h).join(', ')}. {d.wallets.length ? 'Pre-assigned to their wallets.' : 'They apply or use the share link like anyone else.'}</p>
                        {(err('handles') || err('wallets')) && <p className="err">{err('handles') || err('wallets')}</p>}
                      </div>
                    )}
                  </div>
                </>)}
                {step === 4 && (<>
                  <h2>Review and lock</h2>
                  <p className="sub">Check the terms. Confirming funds one slot per creator on X Layer.</p>
                  <dl className="kv" style={{ marginTop: 16 }}>
                    <div><dt>Campaign</dt><dd>{name.trim() || 'Untitled'} <button type="button" className="lnk" onClick={() => go(0)}>Edit</button></dd></div>
                    <div><dt>Creators</dt><dd>{d.slots || '?'} × {shown(d.perSlot) || '?'} {tokenSym} <button type="button" className="lnk" onClick={() => go(1)}>Edit</button></dd></div>
                    <div><dt>Timing</dt><dd>post within {d.postWindowDays} days, keep up {d.durationDays} days{d.stages ? `, ${d.split.map((b) => b / 100).join(' / ')} split` : ', paid once'} <button type="button" className="lnk" onClick={() => go(2)}>Edit</button></dd></div>
                    <div><dt>Post must</dt><dd>{[d.link && `link ${d.link}`, d.tag && `include ${d.tag}`, d.text && `say “${d.text}”`].filter(Boolean).join(', ') || 'no rules yet'} <button type="button" className="lnk" onClick={() => go(3)}>Edit</button></dd></div>
                  </dl>
                  {!v.ok && <p className="alert" role="alert" style={{ marginTop: 16 }}>Some steps need a look: {STEPS.filter((_, i) => stepErr(i)).join(', ')}.</p>}
                  {progress.length > 0 && <ul className="progress" style={{ color: 'var(--ink)' }} aria-live="polite">{progress.map((p) => <li key={p.label} style={{ borderColor: 'var(--hair)' }}><span>{p.label}</span><span className="st">{p.state}</span></li>)}</ul>}
                  {act.error && <p className="alert" role="alert" style={{ marginTop: 16 }}>{act.error}</p>}
                </>)}
                <div className="step-nav">
                  {step > 0 ? <button type="button" className="btn o" onClick={() => go(step - 1)}>Back</button> : <span />}
                  {step < STEPS.length - 1
                    ? <button type="submit" className="btn k">Next: {STEPS[step + 1]}<Icon name="arrow" /></button>
                    : <button type="submit" className="btn y" disabled={!!act.busy}>{act.busy === 'Funding' ? 'Funding…' : !w.wallet ? 'Connect wallet to confirm' : `Confirm and lock ${d.slots || 0} slots`}</button>}
                </div>
                {step === STEPS.length - 1 && <p className="hint">Opens {d.slots || 0} deals, one container each. Creators can apply from the marketplace, or you can share the campaign link.</p>}
              </form>
            </div>

            <div className="side">
              <div className="card">
                <h2>Cost and payout</h2>
                <dl className="cost" style={{ marginTop: 16 }}>
                  <div><dt>Locked for creators</dt><dd>{totalTxt} {tokenSym}</dd></div>
                  <div><dt>Setup, paid now ({d.slots || 0} × {fee1 != null ? formatEther(fee1) : '…'})</dt><dd>{setupTotal != null ? formatEther(setupTotal) : '…'} OKB</dd></div>
                  <div><dt>Platform fee, on each payout only</dt><dd>{Number(bps) / 100}%</dd></div>
                  {v.ok && <div><dt>Post by</dt><dd>{fmtDate(sch.postBy)}</dd></div>}
                  {v.ok && sch.at.map((t, i) => {
                    const g = parseUnits(String(d.perSlot), 6) * BigInt(sch.bps[i]) / 10000n
                    return <div key={i}><dt>{sch.at.length > 1 ? `Payout ${i + 1}, ${fmtDate(t)}` : `Paid after ${fmtDate(t)}`}</dt><dd>{fmtAmount(tokenAddr(tokenSym), g - (g * bps) / 10000n)}</dd></div>
                  })}
                  <div className="tot"><dt>Funds locked today</dt><dd>{totalTxt} {tokenSym}</dd></div>
                </dl>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
