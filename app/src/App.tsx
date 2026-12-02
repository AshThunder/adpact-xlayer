import { Suspense, lazy, useEffect, useState } from 'react'
import { isDemo, resetDemo } from '@/lib/chain'
import { short } from '@/lib/time'
import { WalletProvider, useHashRoute, useWallet } from '@/lib/wallet'
import { Check, Icon, LiveCue, Logo, Loading } from '@/components/bits'
import { XConnectProvider, XConnectButton } from '@/components/XConnect'

const Landing = lazy(() => import('@/pages/Landing'))
const About = lazy(() => import('@/pages/About'))
const NewCampaign = lazy(() => import('@/pages/NewCampaign'))
const CampaignPage = lazy(() => import('@/pages/CampaignPage'))
const ClaimPage = lazy(() => import('@/pages/ClaimPage'))
const DealPage = lazy(() => import('@/pages/DealPage'))
const ReceiptPage = lazy(() => import('@/pages/ReceiptPage'))
const Deals = lazy(() => import('@/pages/Deals'))
const Inbox = lazy(() => import('@/pages/Inbox'))
const Dashboard = lazy(() => import('@/pages/Dashboard'))
const XLayer = lazy(() => import('@/pages/XLayer'))

function DemoBanner() {
  const w = useWallet()
  const role = (r: 'project' | 'creator', label: string) => (
    <button type="button" className="rb" aria-pressed={w.role === r} onClick={() => w.setRole?.(r)}><Check />{label}</button>
  )
  return (
    <div className="demo">
      <div className="wrap">
        <p><b>Demo, no real funds.</b> Simulated data. Nothing is sent to X Layer. The live app is on X Layer mainnet at adpact.xyz.</p>
        <div className="roles" role="group" aria-label="Demo controls">
          <span>Viewing as</span>{role('project', 'Project')}{role('creator', 'Creator')}
          <button type="button" className="rb" onClick={() => { resetDemo(); location.hash = '#/' }}>Reset demo</button>
        </div>
      </div>
    </div>
  )
}

const NAV = [['#/deals', 'Marketplace'], ['#/new', 'Create campaign'], ['#/dashboard', 'Dashboard'], ['#/xlayer', 'Built on X Layer'], ['#/about', 'How it works']] as const
const isActive = (h: string, route: string) =>
  route.startsWith(h.slice(1)) || (h === '#/deals' && /^\/(d|r|campaign)\//.test(route)) || (h === '#/dashboard' && /^\/(creator|c\/)/.test(route))

function Header({ route }: { route: string }) {
  const w = useWallet()
  // The menu closes on navigation: it is open only for the route it was opened on.
  const [openOn, setOpenOn] = useState<string>()
  const open = openOn === route
  const connectBtn = w.address
    ? <span className="who">{isDemo() ? (w.role === 'creator' ? 'Creator · ' : 'Project · ') : ''}{short(w.address)}</span>
    : <button type="button" className="btn k sm" onClick={w.connect} disabled={w.busy}><Icon name="wallet" />{w.busy ? 'Connecting…' : 'Connect wallet'}</button>
  return (
    <header className="nav">
      <div className="wrap">
        <a className="logo" translate="no" href="#/"><Logo />AdPact</a>
        <nav className="links" aria-label="Main">
          {NAV.map(([h, label]) => <a key={h} href={h} aria-current={isActive(h, route) ? 'page' : undefined}>{label}</a>)}
        </nav>
        <div className="right">
          <LiveCue />
          <span className="net" title={isDemo() ? 'Demo data, modelled on X Layer' : 'X Layer mainnet, chain 196'}><span className="dot" aria-hidden="true" />{isDemo() ? 'X Layer · demo' : 'X Layer'}</span>
          <XConnectButton />
          {connectBtn}
          <button type="button" className="menu-btn" aria-expanded={open} aria-controls="mnav" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpenOn(open ? undefined : route)}>
            <Icon name={open ? 'close' : 'menu'} />
          </button>
        </div>
      </div>
      <nav id="mnav" className="mnav" aria-label="Main" hidden={!open}>
        {NAV.map(([h, label]) => <a key={h} href={h} aria-current={isActive(h, route) ? 'page' : undefined}>{label}</a>)}
        <div className="mact">
          {w.address
            ? <><XConnectButton className="btn o" /><span className="who" style={{ display: 'block' }}>{isDemo() ? (w.role === 'creator' ? 'Creator · ' : 'Project · ') : ''}{short(w.address)}</span></>
            : <button type="button" className="btn k" onClick={w.connect} disabled={w.busy}><Icon name="wallet" />{w.busy ? 'Connecting…' : 'Connect wallet'}</button>}
        </div>
      </nav>
      {w.error && <div className="wrap"><p role="alert" className="alert" style={{ margin: '0 0 12px' }}>{w.error}</p></div>}
    </header>
  )
}

function Routes({ route }: { route: string }) {
  const id = (re: RegExp) => { const m = route.match(re); return m ? Number(m[1]) : undefined }
  const d = id(/^\/d\/(\d+)/), r = id(/^\/r\/(\d+)/), cp = id(/^\/campaign\/(\d+)/), cl = id(/^\/c\/(\d+)/)
  const page =
    d != null ? <DealPage id={d} /> :
    r != null ? <ReceiptPage id={r} /> :
    cp != null ? <CampaignPage id={cp} focusApply={route.endsWith('/apply')} /> :
    cl != null ? <ClaimPage id={cl} /> :
    route.startsWith('/new') ? <NewCampaign /> :
    route.startsWith('/deals') ? <Deals /> :
    route.startsWith('/about') ? <About /> :
    route.startsWith('/creator') ? <Inbox /> :
    route.startsWith('/dashboard') ? <Dashboard /> :
    route.startsWith('/xlayer') ? <XLayer /> : <Landing />
  return (
    <main id="main" tabIndex={-1} key={route} className="page-enter">
      <Suspense fallback={<Loading />}>{page}</Suspense>
    </main>
  )
}

const TITLES: [RegExp, string][] = [
  [/^\/deals/, 'Marketplace'], [/^\/new/, 'Create campaign'], [/^\/creator/, 'Creator inbox'], [/^\/about/, 'How it works'], [/^\/dashboard/, 'Dashboard'], [/^\/xlayer/, 'Built on X Layer'],
  [/^\/campaign\//, 'Campaign'], [/^\/c\//, 'Claim a slot'], [/^\/d\//, 'Deal'], [/^\/r\//, 'Receipt'],
]

export default function App() {
  const route = useHashRoute()
  useEffect(() => {
    const t = TITLES.find(([r]) => r.test(route))?.[1]
    document.title = t ? `${t} | AdPact` : 'AdPact: pay creators for posts that stay up'
  }, [route])
  return (
    <WalletProvider>
    <XConnectProvider>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus() }}>Skip to content</a>
      {isDemo() && <DemoBanner />}
      <Header route={route} />
      <Routes route={route} />
      <footer className="f">
        <div className="wrap">
          <div className="row">
            <p>© 2026 AdPact. Settled on X Layer, one TapeOut container per deal.</p>
            <nav aria-label="Footer">
              <a href="#/about">How it works</a>
              <a href="https://www.oklink.com/xlayer" target="_blank" rel="noreferrer">X Layer explorer</a>
              <a href="https://github.com/AshThunder/adpact-xlayer" target="_blank" rel="noreferrer">Source</a>
            </nav>
          </div>
          <p className="note">{isDemo() ? 'This is a demo with simulated data. No transaction is sent and no funds move.' : "Funds sit in each deal's own TapeOut container on X Layer. This page reads the chain directly."}</p>
        </div>
      </footer>
    </XConnectProvider>
    </WalletProvider>
  )
}
