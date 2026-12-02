import { Icon } from '@/components/bits'

const TOOLS = [
  { icon: 'route', t: 'X Layer', p: 'OKX’s Layer 2 network, compatible with Ethereum. Fees are low enough that one small deal per creator makes sense. The escrow contract that holds and releases money lives here.' },
  { icon: 'coins', t: 'USDC (and USDT, USDT0)', p: 'Budgets are set in dollar stablecoins, so a $100 slot pays about $100, not a token that moved overnight. Creators are paid in the same coin the advertiser locked.' },
  { icon: 'box', t: 'TapeOut circuit + ERC-6551 container', p: 'Every deal tapes out its own tiny TapeOut circuit, which owns a token-bound account (ERC-6551). That account is the deal’s container: its funds sit there, not in a shared pool, and its receipts are written into it.' },
  { icon: 'scan', t: 'Two-source verifier, EIP-712', p: 'A small service reads the post from two public sources (X syndication and FxTwitter), checks the author, link, tag and text, and that the post is still up. It signs the verdict as EIP-712 typed data; the contract accepts only that key’s signatures.' },
  { icon: 'sparkle', t: 'Gemini, for drafting only', p: 'Optional. Describe a campaign in a sentence and Gemini fills in the form. Every field is checked again and you confirm it. Gemini never touches funds or verdicts.' },
]

const GIVES = [
  { t: 'Real USDC volume', p: 'Each campaign locks stablecoins on X Layer and pays them out there. Every payout and refund is an on-chain transfer anyone can look up.' },
  { t: 'New users and creators', p: 'Creators get paid in a wallet on X Layer, often their first. Advertisers bring marketing budgets on-chain.' },
  { t: 'One TapeOut circuit per deal', p: 'Each deal mints a circuit and opens a container on TapeOut, so every sponsorship is also TapeOut usage on X Layer.' },
  { t: 'An open-source verifier', p: 'The verifier and contracts are MIT licensed. Anyone can read how posts are checked, run their own copy, or reuse it for other deals.' },
]

export default function XLayer() {
  return (
    <>
      <section className="page-top">
        <div className="wrap">
          <p className="eyebrow">Built on X Layer</p>
          <h1 className="md" style={{ marginTop: 12 }}>What AdPact runs on</h1>
          <p>Five pieces, each doing one job. No jargon needed to use the app; this page is for the curious.</p>
        </div>
      </section>
      <div className="wrap main-pad">
        <div className="tools lift">
          {TOOLS.map((x) => (
            <div className="tool" key={x.t}>
              <h2><Icon name={x.icon} />{x.t}</h2>
              <p>{x.p}</p>
            </div>
          ))}
        </div>

        <div className="sec-head" style={{ marginTop: 64 }}>
          <h2>What AdPact adds to X Layer</h2>
          <p>Every campaign that runs here brings the following. AdPact is in demo today; mainnet launch is pending, so there are no volume numbers to show yet.</p>
        </div>
        <div className="gives">
          {GIVES.map((g, i) => (
            <div key={g.t}>
              <span className="stepn">0{i + 1}</span>
              <h3>{g.t}</h3>
              <p>{g.p}</p>
            </div>
          ))}
        </div>

        <div className="card flow" style={{ marginTop: 48 }}>
          <h2>One deal, start to finish</h2>
          <ol>
            <li><b>Lock.</b> The advertiser funds a slot in USDC. A TapeOut circuit and its container are created; the money moves into the container.</li>
            <li><b>Apply.</b> A creator applies and is approved, or claims through a share link.</li>
            <li><b>Check.</b> The creator submits the post. The verifier reads it from two sources and signs a verdict.</li>
            <li><b>Release.</b> The contract checks the signature and pays the creator from the container, less 2.5%. A failed check refunds the rest.</li>
          </ol>
          <div className="actions">
            <a className="btn k" href="#/new">Create a campaign</a>
            <a className="btn o" href="https://github.com/AshThunder/adpact-xlayer" target="_blank" rel="noreferrer">Read the source</a>
          </div>
        </div>
      </div>
    </>
  )
}
