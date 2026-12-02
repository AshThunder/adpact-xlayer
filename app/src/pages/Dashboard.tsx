import { useState } from 'react'
import { addrEq, campaignTitle, chainTime, formatUnits, groupCampaigns, isDemo, listApplications, listDeals, platformBps, SLOT_TTL, type Deal } from '@/lib/chain'
import { useWallet } from '@/lib/wallet'
import { Check, Icon, LoadError, Loading, StatusChip, slotState, useData } from '@/components/bits'
import { LinkedHandleField } from '@/components/XConnect'
import { fmtDate } from '@/lib/time'

const usd = (v: bigint) => '$' + Number(formatUnits(v, 6)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const sum = (ds: Deal[], f: (d: Deal) => bigint) => ds.reduce((s, d) => s + f(d), 0n)

export default function Dashboard() {
  const w = useWallet()
  const [pick, setPick] = useState<{ role?: string; tab: 'advertiser' | 'creator' }>()
  // Follows the demo role switch until the user picks a view for that role.
  const tab = pick && pick.role === w.role ? pick.tab : w.role === 'creator' ? 'creator' : 'advertiser'
  const setTab = (t: 'advertiser' | 'creator') => setPick({ role: w.role, tab: t })
  const { data, error, reload } = useData(async () => ({ deals: await listDeals(), bps: await platformBps(), now: Number(await chainTime()) }), [])
  const appsQ = useData(async () => w.address ? listApplications() : [], [w.address])
  if (error) return <LoadError error={error} onRetry={reload} />
  if (!data) return <Loading />
  const { deals, bps, now } = data
  const apps = appsQ.data ?? []
  const all = groupCampaigns(deals)
  const title = (cid: number) => { const c = all.find((x) => x.id === cid); return c ? campaignTitle(c) : `Campaign ${cid}` }

  // Advertiser view
  const camps = all.filter((c) => addrEq(c.funder, w.address))
  const myDeals = camps.flatMap((c) => c.deals)
  const taken = myDeals.filter((d) => slotState(d) !== 'open').length
  const locked = sum(myDeals.filter((d) => d.status === 'Funded' || d.status === 'Live'), (d) => d.terms.amount - d.released)
  const awaiting = myDeals.filter((d) => slotState(d) === 'claimed' && (!d.open || Number(d.claimedAt) + SLOT_TTL > now)).length
  const paidOut = sum(myDeals, (d) => d.released)
  const toReview = apps.filter((a) => a.status === 'Pending' && camps.some((c) => c.id === a.campaignId))

  // Creator view
  const mineApps = apps.filter((a) => addrEq(a.kol, w.address))
  const slots = deals.filter((d) => addrEq(d.terms.kol, w.address))
  const active = slots.filter((d) => d.status === 'Funded' || d.status === 'Live')
  const earned = sum(slots, (d) => d.released - (d.released * bps) / 10000n)
  const upcoming = sum(active, (d) => d.terms.amount - d.released)

  const tabBtn = (k: typeof tab, label: string) => <button type="button" className="ch" aria-pressed={tab === k} onClick={() => setTab(k)}><Check />{label}</button>

  return (
    <>
      <section className="page-top">
        <div className="wrap">
          <p className="eyebrow">Dashboard</p>
          <h1 className="md" style={{ marginTop: 12 }}>{tab === 'advertiser' ? 'Your campaigns' : 'Your creator work'}</h1>
          <p>{w.address ? 'Everything tied to the connected wallet, read from X Layer.' : 'Connect a wallet to see your campaigns and slots.'}{isDemo() ? ' In the demo, the bar above switches between the project and the creator wallet.' : ''}</p>
          {w.address && (
            <div style={{ marginTop: 16 }}>
              <LinkedHandleField hint="No 𝕏 handle verified" />
            </div>
          )}
          <div className="seg" role="group" aria-label="Dashboard view" style={{ marginTop: 20 }}>{tabBtn('advertiser', 'Advertiser')}{tabBtn('creator', 'Creator')}</div>
        </div>
      </section>
      <div className="wrap main-pad">
        {appsQ.error && (
          <p className="alert" role="alert" style={{ marginBottom: 16 }}>
            Applications could not be refreshed.{' '}
            <button type="button" className="btn sm" onClick={appsQ.reload}>Retry</button>
          </p>
        )}
        {tab === 'advertiser' ? (
          <div className="stack lift">
            <div className="tiles">
              <div><span>Campaigns</span><strong>{camps.length}</strong></div>
              <div><span>Slots taken</span><strong>{taken} / {myDeals.length}</strong></div>
              <div><span>Funded, still locked</span><strong>{usd(locked)}</strong></div>
              <div><span>Waiting on a post</span><strong>{awaiting}</strong></div>
              <div><span>Paid out</span><strong>{usd(paidOut)}</strong></div>
            </div>
            {toReview.length > 0 && (
              <div className="card due-card">
                <h2>{toReview.length} application{toReview.length > 1 ? 's' : ''} to review</h2>
                <div className="apps">
                  {toReview.map((a) => (
                    <a key={a.campaignId + a.kol} className="app link" href={`#/campaign/${a.campaignId}`}>
                      <div><p className="h">@{a.handle}</p><p className="pitch">{title(a.campaignId)}{a.pitch ? ` · ${a.pitch}` : ''}</p></div>
                      <span className="btn k sm">Review<Icon name="arrow" /></span>
                    </a>
                  ))}
                </div>
              </div>
            )}
            <div className="card">
              <h2>Campaigns</h2>
              {camps.length === 0 ? <div className="empty" style={{ marginTop: 16 }}><p>No campaigns from this wallet yet.</p><div className="actions"><a className="btn k" href="#/new">Create a campaign</a></div></div> : (
                <div className="tscroll" role="region" aria-label="Your campaigns" tabIndex={0}><table className="table" style={{ marginTop: 16 }}>
                  <thead><tr><th scope="col">Campaign</th><th scope="col">Slots</th><th scope="col">Applications</th><th scope="col">Post by</th><th scope="col" className="num">Budget</th><th scope="col" className="num">Released</th></tr></thead>
                  <tbody>{camps.map((c) => {
                    const p = apps.filter((a) => a.campaignId === c.id && a.status === 'Pending').length
                    return (
                      <tr key={c.id}>
                        <td><a className="rowlink" href={`#/campaign/${c.id}`}>{campaignTitle(c)}</a></td>
                        <td>{c.deals.filter((d) => slotState(d) !== 'open').length} / {c.deals.length}</td>
                        <td>{p ? <span className="chipx claimed">{p} pending</span> : <span style={{ color: 'var(--muted)' }}>none</span>}</td>
                        <td>{fmtDate(c.terms.postBy)}</td>
                        <td className="num">{usd(c.total)}</td>
                        <td className="num">{usd(sum(c.deals, (d) => d.released))}</td>
                      </tr>
                    )
                  })}</tbody>
                </table></div>
              )}
            </div>
          </div>
        ) : (
          <div className="stack lift">
            <div className="tiles">
              <div><span>Applied</span><strong>{mineApps.length}</strong></div>
              <div><span>Waiting on approval</span><strong>{mineApps.filter((a) => a.status === 'Pending').length}</strong></div>
              <div><span>Active slots</span><strong>{active.length}</strong></div>
              <div><span>Earned</span><strong>{usd(earned)}</strong></div>
              <div><span>Still to earn</span><strong>{usd(upcoming - (upcoming * bps) / 10000n)}</strong></div>
            </div>
            <div className="grid2">
              <div className="card">
                <h2>Applications</h2>
                {mineApps.length === 0 ? <div className="empty" style={{ marginTop: 16 }}><p>You have not applied anywhere yet.</p><div className="actions"><a className="btn k" href="#/deals">Browse the marketplace</a></div></div> : (
                  <div className="apps">{mineApps.map((a) => (
                    <a key={a.campaignId} className="app link" href={a.dealId ? `#/d/${a.dealId}` : `#/campaign/${a.campaignId}`}>
                      <div><p className="h">{title(a.campaignId)}</p><p className="pitch">as @{a.handle}</p></div>
                      <span className={`chipx ${a.status === 'Approved' ? 'paid' : a.status === 'Declined' ? 'refunded' : 'claimed'}`}>{a.status === 'Approved' && <Check />}{a.status}</span>
                    </a>
                  ))}</div>
                )}
              </div>
              <div className="card">
                <h2>Slots</h2>
                {slots.length === 0 ? <p className="hint" style={{ marginTop: 16 }}>No slots yet. Apply to a campaign or use a share link.</p> : (
                  <div className="apps">{slots.map((d) => (
                    <a key={d.id} className="app link" href={`#/d/${d.id}`}>
                      <div><p className="h">{title(d.campaignId)}</p><p className="pitch">Deal {d.id} · @{d.terms.handle} · {usd(d.released)} of {usd(d.terms.amount)} released</p></div>
                      <StatusChip d={d} />
                    </a>
                  ))}</div>
                )}
                <div className="actions"><a className="btn o sm" href="#/creator">Open the to-do inbox</a></div>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
