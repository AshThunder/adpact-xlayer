import { addrEq, campaignTitle, fmtAmount, groupCampaigns, isDemo, listDeals } from '@/lib/chain'
import { useWallet } from '@/lib/wallet'
import { Icon, Loading, StatusChip, slotState, useData } from '@/components/bits'

export default function Deals() {
  const w = useWallet()
  const { data, error } = useData(listDeals, [])
  if (error) return <div className="wrap"><p className="alert" role="alert" style={{ marginTop: 40 }}>{error}</p></div>
  if (!data) return <Loading />
  const campaigns = groupCampaigns(data)
  const mine = (f: string) => addrEq(f, w.address)
  return (
    <>
      <section className="page-top">
        <div className="wrap">
          <p className="eyebrow">Creator marketplace</p>
          <h1 className="md" style={{ marginTop: 12 }}>Open campaigns</h1>
          <p>Pick a campaign and apply. The project approves creators one by one; each slot is one deal with its own container on X Layer.</p>
          <div className="actions"><a className="btn k" href="#/new"><Icon name="sparkle" />Create campaign</a><a className="btn o" href="#/dashboard">Dashboard</a></div>
        </div>
      </section>
      <div className="wrap main-pad">
        <div className="stack lift">
          {campaigns.length === 0 && <div className="empty"><h2>No campaigns yet</h2><p>Start one with the campaign form.</p><div className="actions"><a className="btn k" href="#/new">Start a campaign</a></div></div>}
          <div className="market">
            {campaigns.map((c) => {
              const taken = c.deals.filter((d) => slotState(d) !== 'open').length
              const open = c.deals.length - taken
              const done = c.deals.filter((d) => d.status === 'Paid' || d.status === 'Refunded').length
              return (
                <div key={c.id} className="card mcard">
                  <span className="top"><span className="mono">Campaign {c.id}</span>{mine(c.funder) && isDemo() ? <span className="mine-tag">Yours</span> : <span className={`chipx ${open ? 'open' : 'claimed'}`}>{open ? `${open} open` : 'Full'}</span>}</span>
                  <h2><a href={`#/campaign/${c.id}`}>{campaignTitle(c)}</a></h2>
                  <div className="bar" role="img" aria-label={`${taken} of ${c.deals.length} slots taken`}><i style={{ width: `${(taken / c.deals.length) * 100}%` }} /></div>
                  <div className="meta">
                    <div><span>Budget</span><strong>{fmtAmount(c.token, c.total)}</strong></div>
                    <div><span>Per creator</span><strong>{fmtAmount(c.token, c.deals[0].terms.amount)}</strong></div>
                    <div><span>Slots taken</span><strong>{taken} / {c.deals.length}</strong></div>
                    <div><span>Settled</span><strong>{done}</strong></div>
                  </div>
                  <div className="mact">
                    {mine(c.funder)
                      ? <a className="btn k sm" href={`#/campaign/${c.id}`}>Review applications</a>
                      : open > 0 && <a className="btn y sm" href={`#/campaign/${c.id}/apply`}>Apply<Icon name="arrow" /></a>}
                    <a className="btn o sm" href={`#/campaign/${c.id}`}>View campaign</a>
                  </div>
                </div>
              )
            })}
          </div>
          <div className="card">
            <h2>All deals</h2>
            <div className="scroll-x">
              <div className="tscroll" role="region" aria-label="Deals table" tabIndex={0}><table className="table" style={{ marginTop: 16 }}>
                <thead><tr><th scope="col">Deal</th><th scope="col">Campaign</th><th scope="col">Creator</th><th scope="col">Status</th><th scope="col" className="num">Amount</th><th scope="col" className="num">Released</th></tr></thead>
                <tbody>
                  {data.map((d) => (
                    <tr key={d.id}>
                      <td><a className="rowlink" href={`#/d/${d.id}`}>Deal {d.id}</a></td>
                      <td><a href={`#/campaign/${d.campaignId}`}>#{d.campaignId}</a></td>
                      <td>{d.terms.handle ? '@' + d.terms.handle : <span style={{ color: 'var(--mute)' }}>open</span>}</td>
                      <td><StatusChip d={d} /></td>
                      <td className="num">{fmtAmount(d.terms.token, d.terms.amount)}</td>
                      <td className="num">{fmtAmount(d.terms.token, d.released)}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
