import { useEffect, useRef, useState } from 'react'
import { addrEq, applyTx, approveApplicationTx, campaignTitle, claimLink, declineApplicationTx, fmtAmount, isDemo, listApplications, readCampaign, reopenLapsedTx, revertReason, revokeClaimTx, chainTime, SLOT_TTL, platformBps, type Application } from '@/lib/chain'
import { useWallet } from '@/lib/wallet'
import { Check, Field, LoadError, Loading, StatusChip, slotState, useAction, useData, Schedule } from '@/components/bits'
import { LinkedHandleField, useXConnect } from '@/components/XConnect'
import { fmtDate, fmtSpan } from '@/lib/time'

export default function CampaignPage({ id, focusApply }: { id: number; focusApply?: boolean }) {
  const w = useWallet()
  const { data, error, reload } = useData(async () => ({ c: await readCampaign(id), now: Number(await chainTime()), bps: await platformBps() }), [id])
  const appsQ = useData(async () => listApplications(id), [id])
  const act = useAction()
  const [copied, setCopied] = useState(false)
  const applyRef = useRef<HTMLDivElement>(null)
  useEffect(() => { if (focusApply && data) applyRef.current?.scrollIntoView({ block: 'start' }) }, [focusApply, data])
  if (error) return <LoadError error={error} onRetry={reload} />
  if (!data) return <Loading />
  const { c, now, bps } = data
  const apps = appsQ.data ?? []
  if (!c) return <div className="wrap main-pad"><div className="empty" style={{ marginTop: 40 }}><h2>No campaign {id}</h2><p>It may not exist yet. <a href="#/deals">See all deals</a>.</p></div></div>
  const mine = addrEq(w.address, c.funder)
  const counts = c.deals.reduce((m, d) => ({ ...m, [slotState(d)]: (m[slotState(d)] || 0) + 1 }), {} as Record<string, number>)
  const released = c.deals.reduce((s, d) => s + d.released, 0n)
  const link = claimLink(id)
  const t = c.terms
  const free = c.deals.find((d) => slotState(d) === 'open' || (slotState(d) === 'claimed' && d.open && Number(d.claimedAt) + SLOT_TTL < now))
  const pending = apps.filter((a) => a.status === 'Pending')
  const decided = apps.filter((a) => a.status !== 'Pending')
  const myApp = apps.find((a) => addrEq(a.kol, w.address))
  const holding = c.deals.find((d) => addrEq(d.terms.kol, w.address))
  const closed = now > Number(t.postBy)

  return (
    <>
      <section className="page-top">
        <div className="wrap">
          <div className="field-copy">
          <p className="kicker"><a href="#/deals">Deals</a><span aria-hidden="true">/</span><span>Campaign {id}</span></p>
          <h1 className="md">{campaignTitle(c)}</h1>
          <div className="stats">
            <div><strong>{fmtAmount(c.token, c.total)}</strong>Locked in {c.deals.length} containers</div>
            <div><strong>{c.deals.length - (counts.open || 0)} / {c.deals.length}</strong>Slots taken</div>
            <div><strong>{fmtAmount(c.token, released)}</strong>Released</div>
            <div><strong>{pending.length}</strong><a href={`#/campaign/${id}`} onClick={(e) => { e.preventDefault(); document.getElementById('applications')?.scrollIntoView({ block: 'start' }) }}>Applications pending</a></div>
          </div>
        
          </div>
        </div>
      </section>
      <div className="wrap main-pad">
        {appsQ.error && (
          <p className="alert" role="alert" style={{ marginBottom: 16 }}>
            Applications could not be refreshed.{' '}
            <button type="button" className="btn sm" onClick={appsQ.reload}>Retry</button>
          </p>
        )}
        <div className={apps.length === 0 && c.deals.length <= 2 ? 'stack lift fill-narrow' : 'grid2 lift'}>
          <div className="stack">
          <div className="card">
            <h2>Slots</h2>
            <p className="sub">One deal per creator. Creators apply for open slots, or take one through the share link.</p>
            <div className="slots">
              {c.deals.map((d, i) => {
                const s = slotState(d)
                const left = Number(d.claimedAt) + SLOT_TTL - now
                return (
                  <div key={d.id} className={`slot ${s}`}>
                    <span className="n">Slot {i + 1} · deal {d.id}</span>
                    <span className="h">{s === 'open' ? 'Unclaimed' : '@' + d.terms.handle}</span>
                    <StatusChip d={d} />
                    <span className="m">
                      {s === 'open' ? `${fmtAmount(d.terms.token, d.terms.amount)} waiting` :
                        s === 'claimed' ? (d.open ? (left > 0 ? `Post due in ${fmtSpan(left)}` : 'Claim lapsed') : 'Pre-assigned, post due') :
                        s === 'live' ? `${fmtAmount(d.terms.token, d.released)} of ${fmtAmount(d.terms.token, d.terms.amount)} released` :
                        s === 'paid' ? `${fmtAmount(d.terms.token, d.released)} released` : 'Unreleased amount returned'}
                    </span>
                    <div className="actions" style={{ marginTop: 4 }}>
                      <a className="btn ghost sm" href={`#/d/${d.id}`} >Open deal {d.id}</a>
                      {mine && s === 'claimed' && d.open && left > 0 && (
                        <button type="button" className="btn ghost sm" disabled={!!act.busy} onClick={() => act.run('revoke' + d.id, async () => { try { await revokeClaimTx(w.wallet!, d.id) } catch (e) { throw new Error(revertReason(e)) } })}>Revoke</button>
                      )}
                      {s === 'claimed' && d.open && left <= 0 && w.wallet && (
                        <button type="button" className="btn ghost sm" disabled={!!act.busy} onClick={() => act.run('reopen' + d.id, async () => { try { await reopenLapsedTx(w.wallet!, d.id) } catch (e) { throw new Error(revertReason(e)) } })}>Reopen</button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
            {act.error && <p className="alert" role="alert" style={{ marginTop: 16 }}>{act.error}</p>}
          </div>
          <div className="card" id="applications" style={{ scrollMarginTop: 96 }}>
            <h2>Applications</h2>
            <p className="sub">{mine ? 'Creators who asked for a slot. Approving binds them to the next open slot; they then have 72 hours to post.' : 'Creators who applied to this campaign.'}</p>
            {apps.length === 0 && <p className="hint" style={{ marginTop: 16 }}>No applications yet.</p>}
            <div className="apps">
              {pending.map((a) => (
                <div key={a.kol} className="app">
                  <div>
                    <p className="h">@{a.handle} <span className="chipx claimed">Pending</span></p>
                    {a.pitch && <p className="pitch">{a.pitch}</p>}
                  </div>
                  {mine && (
                    <div className="actions">
                      <button type="button" className="btn k sm" disabled={!!act.busy || !free || closed} onClick={() => act.run('ok' + a.kol, async () => { try { await approveApplicationTx(w.wallet!, free!.id, a.kol) } catch (e) { throw new Error(revertReason(e)) } })}><Check />{act.busy === 'ok' + a.kol ? 'Approving…' : free ? `Approve into deal ${free.id}` : 'No open slot'}</button>
                      <button type="button" className="btn o sm" disabled={!!act.busy} onClick={() => act.run('no' + a.kol, async () => { try { await declineApplicationTx(w.wallet!, id, a.kol) } catch (e) { throw new Error(revertReason(e)) } })}>Decline</button>
                    </div>
                  )}
                </div>
              ))}
              {decided.map((a: Application) => (
                <div key={a.kol} className="app quiet">
                  <p className="h">@{a.handle} <span className={`chipx ${a.status === 'Approved' ? 'paid' : 'refunded'}`}>{a.status === 'Approved' && <Check />}{a.status}{a.dealId ? ` · deal ${a.dealId}` : ''}</span></p>
                </div>
              ))}
            </div>
            {act.error && <p className="alert" role="alert" style={{ marginTop: 16 }}>{act.error}</p>}
          </div>
          </div>
          <div className="side">
            {!mine && <ApplyCard id={id} app={myApp} holding={holding?.id} closed={closed} full={!free} innerRef={applyRef} />}
            <div className="card yel">
              <h2>Share link</h2>
              <p className="sub">{mine ? 'Optional. Anyone with the link can take an open slot right away, without your approval.' : 'Or skip the application: the share link lets you take an open slot right away.'} One per wallet and per handle; a claim with no accepted post in 72h reopens.</p>
              <div className="linkbox">
                <code>{link}</code>
                <button type="button" className="btn k" onClick={() => { navigator.clipboard?.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600) }).catch(() => {}) }}>{copied ? 'Copied' : 'Copy link'}</button>
              </div>
              <span className="sr" aria-live="polite">{copied ? 'Link copied' : ''}</span>
              <div className="actions"><a className="btn ghost sm" href={`#/c/${id}`}>Open claim page</a></div>
            </div>
            <div className="card">
              <h3>Every post must</h3>
              <dl className="kv">
                <div><dt>Come from</dt><dd>the claimed @handle</dd></div>
                {t.link && <div><dt>Include link</dt><dd>{t.link}</dd></div>}
                {t.tag && <div><dt>Include</dt><dd>{t.tag}</dd></div>}
                {t.text && <div><dt>Say</dt><dd>“{t.text}”</dd></div>}
                <div><dt>Be verified by</dt><dd>{fmtDate(t.postBy)}</dd></div>
              </dl>
              <h3 style={{ marginTop: 24 }}>Payout per creator</h3>
              <Schedule d={{ ...c.deals[0], nextTranche: 0, status: 'Funded' }} bps={bps} />
            </div>
            {isDemo() && !mine && <p className="hint">You are viewing as the creator. Switch to Project in the demo bar to manage slots.</p>}
          </div>
        </div>
      </div>
    </>
  )
}

function ApplyCard({ id, app, holding, closed, full, innerRef }: { id: number; app?: Application; holding?: number; closed: boolean; full: boolean; innerRef: React.RefObject<HTMLDivElement | null> }) {
  const w = useWallet()
  const { handle: linked } = useXConnect()
  const act = useAction()
  const [pitch, setPitch] = useState('')
  const h = linked
  const body = holding ? <p className="sub">You hold deal {holding} in this campaign. <a href={`#/d/${holding}`}>Open it</a> to submit your post.</p>
    : app?.status === 'Pending' ? <p className="sub"><span className="chipx claimed">Pending</span> You applied as @{app.handle}. The project approves or declines; approval gives you 72 hours to post.</p>
    : app?.status === 'Declined' ? <p className="sub">The project declined @{app.handle} for this campaign.</p>
    : closed ? <p className="sub">The posting deadline has passed.</p>
    : (
      <form onSubmit={(e) => { e.preventDefault(); if (!h) return; void act.run('apply', async () => { if (!w.wallet) { await w.connect(); return } try { await applyTx(w.wallet, id, h, pitch.trim()) } catch (e) { throw new Error(revertReason(e)) } }) }} noValidate>
        <p className="sub">Send the project your verified X handle and a short note. No money moves until a post is verified.{full ? ' All slots are taken right now; you can still apply in case one reopens.' : ''}</p>
        <div className="fields" style={{ marginTop: 16 }}>
          <div>
            <p style={{ fontWeight: 600, marginBottom: 8 }}>Your X handle</p>
            <LinkedHandleField hint="Verify your 𝕏 account first. You apply as the connected handle." />
          </div>
          <Field label="Why you (optional)" id="ap" hint={`${pitch.length}/280`}><textarea id="ap" name="pitch" className="inp" rows={3} maxLength={280} value={pitch} onChange={(e) => setPitch(e.target.value)} placeholder="Who follows you, what you post about…" disabled={!h} /></Field>
        </div>
        <button type="submit" className="btn y full" style={{ marginTop: 16 }} disabled={!!act.busy || !h}>{act.busy ? 'Applying…' : !w.wallet ? 'Connect wallet to apply' : !h ? 'Verify 𝕏 to apply' : 'Apply for a slot'}</button>
        {act.error && <p className="alert" role="alert" style={{ marginTop: 12 }}>{act.error}</p>}
      </form>
    )
  return (
    <div className="card" ref={innerRef} id="apply" style={{ scrollMarginTop: 24 }}>
      <h2>Apply to this campaign</h2>
      {body}
      {isDemo() && w.role !== 'creator' && <p className="hint">You are viewing as the project. Switch to Creator in the demo bar to apply.</p>}
    </div>
  )
}
