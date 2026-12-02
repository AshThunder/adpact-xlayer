import hero from '@/assets/hero.webp'
import { Icon } from '@/components/bits'

const toHow = () => document.getElementById('how-it-works')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })

const STEPS = [
  { icon: 'lock', t: 'Create & escrow', p: 'Fill in four short steps, or describe the campaign in a sentence. Each creator slot is funded into its own TapeOut container on X Layer.' },
  { icon: 'user', t: 'Creators apply', p: 'Creators apply from the marketplace and you approve or decline. Or share a link for instant claims. A slot with no post in 72 hours reopens.' },
  { icon: 'scan', t: 'Verified on two sources', p: 'The verifier reads the post from two public sources: right author, required link or tag, still up.' },
  { icon: 'coins', t: 'Automated payout', p: 'A signed check releases the fee, less 2.5%. A failed check refunds what is left, with no fee.' },
]

export default function Landing() {
  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="wrap">
          <div>
            <h1 id="hero-title">Trustless creator sponsorships. <span className="accent">Paid when the post holds.</span></h1>
            <p className="lede">A brand pays up front, the post goes live, and three days later it is quietly deleted. AdPact locks each creator&rsquo;s fee on X Layer and releases it only while the post is still up, so neither side has to trust the other.</p>
            <div className="cta">
              <a className="btn k lg" href="#/new"><Icon name="sparkle" />Create a campaign</a>
              <button type="button" className="btn o lg" onClick={toHow}>View how it works</button>
            </div>
          </div>
          <div className="hero-art">
            <img src={hero} width={1024} height={1024} alt="A glass ring around a glowing orange core, with a heart and a share arrow floating beside it" fetchPriority="high" />
          </div>
        </div>
      </section>

      <div className="wrap">
        <div className="metrics">
          <div><strong>One escrow per post</strong><span>Funds sit in that deal&rsquo;s own container</span></div>
          <div><strong>2.5% on payouts only</strong><span>Refunds are free, nothing up front</span></div>
          <div><strong className="accent">Two-source check</strong><span>Signed proof before money moves</span></div>
        </div>
      </div>

      <section className="sec" aria-labelledby="problem">
        <div className="wrap">
          <div className="sec-head">
            <h2 id="problem">Sponsored posts run on trust. It breaks both ways.</h2>
            <p>Today the only enforcement is screenshots and arguments. Nobody refunds a deleted post, and nobody chases a late invoice for you.</p>
          </div>
          <div className="split problem">
            <div className="card">
              <h3>Advertisers worry about</h3>
              <ul className="ticks">
                <li><Icon name="close" /><span>Paying up front for a post that disappears a few days later.</span></li>
                <li><Icon name="close" /><span>Posts edited after payment so the link or tag is gone.</span></li>
                <li><Icon name="close" /><span>Agencies and manual disputes eating the budget.</span></li>
              </ul>
            </div>
            <div className="card">
              <h3>Creators worry about</h3>
              <ul className="ticks">
                <li><Icon name="close" /><span>Doing the work and never getting paid.</span></li>
                <li><Icon name="close" /><span>Waiting weeks for a payment to settle.</span></li>
                <li><Icon name="close" /><span>Vague approvals that change after the post is up.</span></li>
              </ul>
            </div>
          </div>
          <p className="stage-note"><b>AdPact&rsquo;s answer:</b> the fee is locked before the post goes up, checked against fixed rules, and released only while the post stays live. Fail the check and the advertiser gets back what is left.</p>
        </div>
      </section>

      <section className="sec" id="how-it-works" aria-labelledby="how" style={{ scrollMarginTop: 88 }}>
        <div className="wrap">
          <div className="sec-head">
            <h2 id="how">How it works</h2>
            <p>From campaign brief to payout, every step is enforced by the escrow contract on X Layer.</p>
          </div>
          <div className="how">
            {STEPS.map((s, i) => (
              <div className="st" key={s.t}>
                <span className="stepn">0{i + 1}</span>
                <h3><Icon name={s.icon} />{s.t}</h3>
                <p>{s.p}</p>
              </div>
            ))}
          </div>
          <p className="stage-note"><b>Optional: pay in stages.</b> Split a payout 30 / 70: part when the posting window closes, the rest at the end. Each stage needs a fresh check that the post is still up.</p>
        </div>
      </section>

      <section className="sec" aria-labelledby="loop" style={{ paddingTop: 0 }}>
        <div className="wrap loop">
          <div className="loop-panel" aria-hidden="true">
            <span className="pill">Post submitted (x.com/…/status/…)</span>
            <div className="nodes">
              <span className="node">Source 1<small>X syndication</small></span>
              <span className="node">Source 2<small>FxTwitter</small></span>
            </div>
            <span className="pill verdict">Verdict: POST_OK · signed</span>
          </div>
          <div>
            <h2 id="loop">The verification loop</h2>
            <p className="lede">The verifier reads each post from two independent public sources and signs an EIP-712 proof only when both agree. The escrow accepts nothing else.</p>
            <ul className="ticks">
              <li><Icon name="checkCircle" /><span>The post must come from the handle that claimed the slot.</span></li>
              <li><Icon name="checkCircle" /><span>The required link, #tag or text must be in the post.</span></li>
              <li><Icon name="checkCircle" /><span>Before each payout the post is checked again. If it is gone, the project is refunded.</span></li>
            </ul>
          </div>
        </div>
      </section>

      <section className="sec" aria-label="For advertisers and creators" style={{ paddingTop: 0 }}>
        <div className="wrap split">
          <div className="card">
            <h2>For advertisers</h2>
            <p className="sub">Stop paying for posts that never go up or quietly come down. Your budget stays locked until the post is verified.</p>
            <ul className="ticks">
              <li><Icon name="shield" /><span><b>Escrow protection.</b> Funds release only when the check passes.</span></li>
              <li><Icon name="sparkle" /><span><b>Form or chat.</b> Four short steps, or one sentence that fills the form for you.</span></li>
              <li><Icon name="user" /><span><b>You pick the creators.</b> Approve or decline each application.</span></li>
              <li><Icon name="clock" /><span><b>Post-and-delete cover.</b> Deleted posts trigger a refund of what is left.</span></li>
            </ul>
            <div className="actions"><a className="btn soft lg" href="#/new">Create campaign</a></div>
          </div>
          <div className="card">
            <h2>For creators</h2>
            <p className="sub">Focus on the post. The fee is already locked on-chain before you write a word.</p>
            <ul className="ticks">
              <li><Icon name="lock" /><span><b>Guaranteed payment.</b> The money is in the deal&rsquo;s container from the start.</span></li>
              <li><Icon name="scan" /><span><b>Objective checks.</b> Clear rules: your handle, the link, the tag. No subjective approvals.</span></li>
              <li><Icon name="zap" /><span><b>Fast settlement.</b> Claim the payout as soon as the check is signed.</span></li>
            </ul>
            <div className="actions"><a className="btn k lg" href="#/deals">Find sponsorships</a></div>
          </div>
        </div>
      </section>

      <section className="sec" aria-labelledby="xl" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <div className="card xl-teaser">
            <div>
              <h2 id="xl">Built on X Layer: stablecoins, one container per deal, a signed check.</h2>
              <p className="sub">USDC budgets on X Layer, a TapeOut circuit and container for every deal, and an open-source verifier. Here is what each piece does, in plain words.</p>
            </div>
            <a className="btn k lg" href="#/xlayer">See the stack<Icon name="arrow" /></a>
          </div>
        </div>
      </section>

      <section className="band" aria-labelledby="ready">
        <div className="wrap">
          <h2 id="ready">Ready to launch your first trustless campaign?</h2>
          <p>Open a campaign in a minute. Creators apply from the marketplace, or you share the link.</p>
          <div className="actions"><a className="btn or lg" href="#/new"><Icon name="megaphone" />Start a campaign</a></div>
        </div>
      </section>
    </>
  )
}
