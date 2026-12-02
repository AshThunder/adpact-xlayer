import { Icon } from '@/components/bits'

const FAQ_ADV = [
  ['How is my budget protected?', 'Each creator slot is its own deal. Its fee sits in a TapeOut container that only the escrow contract can move, and the contract releases it only against a proof signed by the verifier.'],
  ['What if the post is deleted early?', 'Before every payout the verifier checks the post again. If it is gone or no longer meets the rules, the verifier signs a refund and the unreleased amount goes back to you, with no fee.'],
  ['What does it cost?', 'A small setup fee per slot covers the on-chain container. On top of that, 2.5% of each payout goes to the platform. Refunds carry no fee.'],
  ['Can I pick the creators?', 'Yes. Name handles in the brief to pre-assign slots, leave slots open for the claim link, or revoke a claim that has no post yet.'],
] as const
const FAQ_CRE = [
  ['When do I get paid?', 'As soon as the check is signed after the payout date. With a single payout that is the end of the campaign; with stages, 30% when the posting window closes and 70% at the end.'],
  ['What platforms are supported?', 'X (Twitter) posts today. The verifier reads public posts, so there is nothing to install or connect on your account.'],
  ['Is my payment guaranteed?', 'The money is locked before you post. If your post meets the rules and stays up, the contract pays you. Nobody can move the funds out of the container in the meantime.'],
  ['Why does my claim expire?', 'A claimed slot with no verified post after 72 hours reopens, so one inactive claim cannot block a campaign.'],
] as const

function Faq({ items }: { items: readonly (readonly [string, string])[] }) {
  return <>{items.map(([q, a]) => <details key={q}><summary>{q}<Icon name="chevron" /></summary><p>{a}</p></details>)}</>
}

export default function About() {
  return (
    <>
      <section className="about-hero">
        <div className="wrap">
          <p className="eyebrow">Trustless transparency</p>
          <h1>Sponsorships secured by code, not just contracts.</h1>
          <p>AdPact automates the creator&ndash;brand deal so payment only happens when the post is verified, and comes back if it is not.</p>
        </div>
      </section>

      <section className="wrap" aria-labelledby="steps4">
        <h2 id="steps4" className="sr">How a deal works, in four steps</h2>
        <div className="bento">
          <div className="card c7">
            <span className="num">1</span>
            <h3>Campaign creation & escrow</h3>
            <p className="sub">Brands write the brief in one sentence: budget, creators, duration, required link or #tag. AdPact drafts it, and on confirm every slot is funded into its own container on X Layer.</p>
            <div className="mock" aria-hidden="true">
              <div className="row"><span>Budget</span><span>500 USDC</span></div>
              <div className="row"><span>Creators</span><span>10 slots · 50 each</span></div>
              <div className="row"><span>Must include</span><span>#TapeOut</span></div>
              <div className="row"><span>Keep up for</span><span>30 days</span></div>
            </div>
          </div>
          <div className="card c5">
            <span className="num">2</span>
            <h3>Claim a slot & post</h3>
            <p className="sub">Creators open the claim link, connect a wallet and enter their X handle. One slot per wallet and per handle. Then they post.</p>
            <div className="mock post" aria-hidden="true">
              <div className="post-card">
                <div className="hd"><span className="av">CG</span><span><b>Chris Gold</b><br /><span className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>@ChrisGold__</span></span><span className="tagx">Slot claimed</span></div>
                Paid partnership: testing escrowed creator deals on X Layer. Every post checked twice before anyone gets paid. #TapeOut
              </div>
            </div>
          </div>
          <div className="card c5">
            <span className="num">3</span>
            <h3>Two-source verification</h3>
            <p className="sub">The verifier reads the live post from two public sources and confirms the author, the required link or tag, and that it is still up. Then it signs an EIP-712 proof.</p>
            <p className="status-line"><span>Verifier check active</span><span aria-hidden="true">● ● ●</span></p>
          </div>
          <div className="card c7">
            <span className="num">4</span>
            <h3>Automated payout</h3>
            <p className="sub">With a signed proof the escrow releases the fee from the container, less 2.5%, and writes a receipt into the deal&rsquo;s own container. No invoices, no net-30, no chasing.</p>
            <div className="pay-tiles" aria-hidden="true">
              <div><Icon name="checkCircle" />Post verified</div>
              <div><Icon name="coins" />Payment sent</div>
            </div>
          </div>
        </div>
      </section>

      <section className="sec" aria-labelledby="proto">
        <div className="wrap">
          <div className="sec-head">
            <p className="eyebrow">Technical protocol</p>
            <h2 id="proto">An escrow state machine on X Layer</h2>
            <p>Every deal moves through strict on-chain states. The contract accepts a state change only with a proof the verifier signed for that exact deal.</p>
          </div>
          <div className="proto">
            <div className="card">
              <h3><Icon name="route" />State machine</h3>
              <p className="sub">Each slot is a deal that moves through:</p>
              <ul className="ticks">
                <li><Icon name="checkCircle" /><span><b>Funded:</b> fee locked in the deal&rsquo;s container.</span></li>
                <li><Icon name="checkCircle" /><span><b>Claimed:</b> a wallet and handle took the slot.</span></li>
                <li><Icon name="checkCircle" /><span><b>Live:</b> the post passed its first check.</span></li>
                <li><Icon name="checkCircle" /><span><b>Paid or refunded:</b> settled, with a receipt.</span></li>
              </ul>
            </div>
            <div className="card">
              <h3><Icon name="scan" />Two-source verifier</h3>
              <p className="sub">An off-chain service reads X syndication and FxTwitter, and signs only when both agree.</p>
              <p className="code">{'// Proof kinds\npost    → first check, starts the deal\ntranche → recheck before each payout\ncheck   → refund if the post is gone\n'}<b>verdict: POST_OK · signed</b></p>
            </div>
            <div className="card">
              <h3><Icon name="box" />A container per deal</h3>
              <p className="sub">Built on TapeOut. Each deal tapes out its own circuit and ERC-6551 container.</p>
              <ul className="ticks">
                <li><Icon name="checkCircle" /><span><b>Isolated funds:</b> one deal&rsquo;s money never mixes with another&rsquo;s.</span></li>
                <li><Icon name="checkCircle" /><span><b>Escrow-only access:</b> the contract holds the circuit, so nobody else can move it.</span></li>
                <li><Icon name="checkCircle" /><span><b>Receipts on-chain:</b> each settlement writes <span className="mono">/receipt.json</span> into the container.</span></li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="sec" aria-labelledby="faq" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <div className="sec-head">
            <h2 id="faq">Common questions</h2>
            <p>Everything you need to know before you fund or claim a slot.</p>
          </div>
          <div className="faq">
            <div><h3><Icon name="megaphone" />For advertisers</h3><Faq items={FAQ_ADV} /></div>
            <div><h3><Icon name="user" />For creators</h3><Faq items={FAQ_CRE} /></div>
          </div>
        </div>
      </section>

      <section className="wrap" style={{ paddingBottom: 96 }} aria-labelledby="ready2">
        <div className="band dark">
          <h2 id="ready2">Ready to build trustless partnerships?</h2>
          <p>Fund a campaign or browse open slots.</p>
          <div className="actions">
            <a className="btn or lg" href="#/new"><Icon name="megaphone" />Start a campaign</a>
            <a className="btn wh lg" href="#/deals">Browse opportunities</a>
          </div>
        </div>
      </section>
    </>
  )
}
