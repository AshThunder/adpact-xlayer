import deploy from '@/demo/deploy.json'
import * as demo from './demo'
import { DEAL_TYPES, TERMS_TYPES, decodeReturn, decodeTuple, encodeFun, formatUnits, parseUnits, formatEther, addrEq, type AbiType } from './abi'
import { rpc, injected, connectInjected, type Wallet, type Log, type Receipt, RpcError } from './rpc'
import { getLogsPaged } from './logs'
import { FN, EV, ERR, HANDLE_FN, HANDLE_EV } from './sel'

export { formatUnits, parseUnits, formatEther, addrEq, injected }
export const isDemo = demo.isDemo
export { skipTo, resetDemo, DEMO_PROJECT, DEMO_CREATOR, onDemoChange, demoWallet, demoNow, demoHandleOf, demoChallenge } from './demo'
export type { Wallet }

export const cfg = deploy
export const STATUS = ['None', 'Funded', 'Live', 'Paid', 'Refunded'] as const
export type Status = (typeof STATUS)[number]
export const ZERO = '0x0000000000000000000000000000000000000000'
export const REFUND_REASON: Record<number, string> = {
  1: 'A recheck found the post down or off terms',
  2: 'No accepted post before the deadline',
  3: 'A payout went unclaimed for 3 days',
}
export const SLOT_TTL = 72 * 3600
export const CLAIM_GRACE = 3 * 86400
export const POST_GRACE = 86400

const ERC20 = { approve: '0x095ea7b3', allowance: '0xdd62ed3e', balanceOf: '0x70a08231' }
const REG_READ = '0xccaa7afb'
const topicName: Record<string, string> = Object.fromEntries(Object.entries(EV).map(([k, v]) => [v, k]))

export const TOKENS: Record<string, { symbol: string; decimals: number }> = Object.fromEntries(
  Object.entries(cfg.tokens).map(([symbol, addr]) => [String(addr).toLowerCase(), { symbol, decimals: 6 }]),
)
export const tokenAddr = (symbol: string) => (cfg.tokens as Record<string, string>)[symbol]
export const tokenInfo = (a: string) => TOKENS[a.toLowerCase()] ?? { symbol: 'token', decimals: 18 }
export const fmtNum = (token: string, v: bigint) => Number(formatUnits(v, tokenInfo(token).decimals)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const fmtAmount = (token: string, v: bigint) => `${fmtNum(token, v)} ${tokenInfo(token).symbol}`

export type Terms = {
  kol: string; token: string; amount: bigint; notBefore: bigint; postBy: bigint
  handle: string; link: string; tag: string; text: string; at: bigint[]; bps: number[]
}
export type Deal = {
  id: number; funder: string; container: string; circuitId: bigint; campaignId: number; released: bigint; okbLeft: bigint
  createdAt: bigint; acceptedAt: bigint; claimedAt: bigint; postId: bigint; nextTranche: number; open: boolean; status: Status; terms: Terms
}
export type Campaign = { id: number; funder: string; deals: Deal[]; token: string; total: bigint; terms: Terms }

function localRpcOverride(): string | undefined {
  if (typeof window === 'undefined') return
  try {
    const q = new URLSearchParams(window.location.search).get('rpc')
    if (q && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/.*)?$/.test(q)) return q.replace(/\/$/, '')
  } catch { /* ignore */ }
}
let rpcUrl = localRpcOverride() || cfg.rpc
export const setRpcUrl = (u: string) => { rpcUrl = u }
export const getRpcUrl = () => rpcUrl
export async function latestBlock(): Promise<number> {
  if (demo.isDemo()) return 0
  return Number(BigInt(await rpc(rpcUrl, 'eth_blockNumber', [])))
}
const call = (to: string, data: string) => rpc(rpcUrl, 'eth_call', [{ to, data }, 'latest']) as Promise<string>
const viewUint = async (to: string, selector: string, types: AbiType[] = [], values: unknown[] = []) =>
  decodeReturn('uint256', await call(to, encodeFun(selector, types, values))) as bigint

export const circuitName = (id: bigint) => `${id}.2.${cfg.processorNumber}.tape`
export const gatewayUrl = (id: bigint) => demo.isDemo() ? '' : `https://${id}-2-${cfg.processorNumber}.tapekit.org`
export const claimLink = (campaignId: number) => `${location.origin}${location.pathname}#/c/${campaignId}`

export function toDeal(id: number, f: unknown[]): Deal {
  const t = f[13] as unknown[]
  return {
    id, funder: f[0] as string, container: f[1] as string, circuitId: f[2] as bigint, campaignId: Number(f[3]),
    released: f[4] as bigint, okbLeft: f[5] as bigint, createdAt: f[6] as bigint, acceptedAt: f[7] as bigint, claimedAt: f[8] as bigint,
    postId: f[9] as bigint, nextTranche: Number(f[10]), open: f[11] as boolean, status: STATUS[Number(f[12])],
    terms: {
      kol: t[0] as string, token: t[1] as string, amount: t[2] as bigint, notBefore: t[3] as bigint, postBy: t[4] as bigint,
      handle: t[5] as string, link: t[6] as string, tag: t[7] as string, text: t[8] as string,
      at: t[9] as bigint[], bps: (t[10] as bigint[]).map(Number),
    },
  }
}

/** Gross payout `i` (before fee), with rounding dust in the last one, same as the contract. */
export function trancheAmount(t: Terms, i: number) {
  if (i === t.at.length - 1) return t.amount - t.bps.slice(0, i).reduce((s, b) => s + (t.amount * BigInt(b)) / 10000n, 0n)
  return (t.amount * BigInt(t.bps[i])) / 10000n
}
export const feeOf = (gross: bigint, bps: bigint) => (gross * bps) / 10000n
export const isOpenSlot = (d: Deal) => d.open && addrEq(d.terms.kol, ZERO)

export const setupFee = (tranches: number) => demo.isDemo() ? demo.demoSetupFee(tranches) : viewUint(cfg.escrow, FN.setupFee, ['uint256'], [BigInt(tranches)])
export const platformBps = () => demo.isDemo() ? demo.demoPlatformBps() : viewUint(cfg.escrow, FN.platformBps)
export const dealCount = async () => demo.isDemo() ? demo.demoDealCount() : Number(await viewUint(cfg.escrow, FN.dealCount))

export async function readDeal(id: number): Promise<Deal> {
  if (demo.isDemo()) return demo.demoReadDeal(id)
  const raw = await call(cfg.escrow, encodeFun(FN.getDeal, ['uint256'], [BigInt(id)]))
  return toDeal(id, decodeReturn({ tuple: DEAL_TYPES }, raw) as unknown[])
}
export async function listDeals(): Promise<Deal[]> {
  if (demo.isDemo()) return demo.demoListDeals()
  const n = await dealCount()
  return Promise.all(Array.from({ length: n }, (_, i) => readDeal(n - i)))
}
export function groupCampaigns(deals: Deal[]): Campaign[] {
  const by = new Map<number, Deal[]>()
  for (const d of deals) by.set(d.campaignId, [...(by.get(d.campaignId) || []), d])
  return [...by.entries()].sort((a, b) => b[0] - a[0]).map(([id, ds]) => {
    const sorted = ds.sort((a, b) => a.id - b.id)
    return { id, funder: sorted[0].funder, deals: sorted, token: sorted[0].terms.token, total: sorted.reduce((s, d) => s + d.terms.amount, 0n), terms: sorted[0].terms }
  })
}
export async function readCampaign(id: number): Promise<Campaign | null> {
  return groupCampaigns(await listDeals()).find((c) => c.id === id) ?? null
}

export type DealEvent = { name: string; args: Record<string, unknown>; block: number; tx: string; time?: number }
export async function dealEvents(id: number): Promise<DealEvent[]> {
  if (demo.isDemo()) return demo.demoEvents(id)
  const topic1 = '0x' + id.toString(16).padStart(64, '0')
  const logs: Log[] = await getLogsPaged(rpc, rpcUrl, { address: cfg.escrow, topics: [null, topic1], fromBlock: Number(cfg.deployBlock) })
  const out: DealEvent[] = []
  for (const l of logs) {
    const name = topicName[l.topics[0].toLowerCase()]
    if (!name || name === 'Applied' || name === 'ApplicationDecided') continue // keyed by campaign, not deal
    const block = await rpc(rpcUrl, 'eth_getBlockByNumber', [l.blockNumber, false])
    out.push({ name, args: decodeEvent(name, l), block: Number(l.blockNumber), tx: l.transactionHash, time: block?.timestamp ? Number(block.timestamp) : undefined })
  }
  return out
}

const topicAddr = (t: string) => ('0x' + t.slice(26)).toLowerCase()
function decodeEvent(name: string, l: Log): Record<string, unknown> {
  const data = l.data || '0x'
  const dealId = BigInt(l.topics[1])
  if (name === 'DealCreated') {
    const [token, amount, circuitId, container, campaignId] = decodeTuple(['address', 'uint256', 'uint256', 'address', 'uint256'], data) as [string, bigint, bigint, string, bigint]
    return { dealId, funder: topicAddr(l.topics[2]), kol: topicAddr(l.topics[3]), token, amount, circuitId, container, campaignId }
  }
  if (name === 'SlotClaimed') { const [handle, campaignId] = decodeTuple(['string', 'uint256'], data); return { dealId, kol: topicAddr(l.topics[2]), handle, campaignId } }
  if (name === 'SlotReopened') { const [reason] = decodeTuple(['uint8'], data); return { dealId, kol: topicAddr(l.topics[2]), reason } }
  if (name === 'PostAccepted') { const [postId, firstPayoutAt] = decodeTuple(['uint64', 'uint64'], data); return { dealId, postId, firstPayoutAt } }
  if (name === 'TranchePaid') { const [index, net, fee] = decodeTuple(['uint8', 'uint256', 'uint256'], data); return { dealId, kol: topicAddr(l.topics[2]), index, net, fee } }
  if (name === 'Refunded') { const [amount, reason] = decodeTuple(['uint256', 'uint8'], data); return { dealId, funder: topicAddr(l.topics[2]), amount, reason } }
  if (name === 'ReceiptWritten') { const [container, ok] = decodeTuple(['address', 'bool'], data); return { dealId, container, ok } }
  return {}
}

export async function readReceipt(container: string, path = '/receipt.json'): Promise<string | null> {
  if (demo.isDemo()) return demo.demoReceipt(container, path)
  try {
    const raw = await call(cfg.registry, encodeFun(REG_READ, ['address', 'string'], [container, path]))
    const bytes = decodeReturn('bytes', raw) as string
    if (!bytes || bytes === '0x') return null
    const arr = new Uint8Array((bytes.length - 2) / 2)
    for (let i = 0; i < arr.length; i++) arr[i] = parseInt(bytes.slice(2 + i * 2, 4 + i * 2), 16)
    return new TextDecoder().decode(arr)
  } catch { return null }
}

export async function chainTime() {
  if (demo.isDemo()) return BigInt(demo.demoNow())
  const b = await rpc(rpcUrl, 'eth_getBlockByNumber', ['latest', false])
  return BigInt(b.timestamp)
}

export async function tokenBalance(token: string, owner: string) {
  if (demo.isDemo()) return demo.demoBalance(token, owner)
  return decodeReturn('uint256', await call(token, encodeFun(ERC20.balanceOf, ['address'], [owner]))) as bigint
}
export async function tokenAllowance(token: string, owner: string, spender: string) {
  if (demo.isDemo()) return 2n ** 256n - 1n
  return decodeReturn('uint256', await call(token, encodeFun(ERC20.allowance, ['address', 'address'], [owner, spender]))) as bigint
}

export async function connectWallet() {
  if (demo.isDemo()) return demo.demoWallet(demo.DEMO_PROJECT)
  return connectInjected(cfg.chainId, cfg.rpc, 'X Layer')
}

export const termsTuple = (t: Terms): unknown[] => [t.kol, t.token, t.amount, t.notBefore, t.postBy, t.handle, t.link, t.tag, t.text, t.at, t.bps]
export const encodeCreate = (t: Terms, campaignId: number) => encodeFun(FN.createDeal, [{ tuple: TERMS_TYPES }, 'uint256'], [termsTuple(t), BigInt(campaignId)])

export async function approveToken(w: Wallet, token: string, amount: bigint) {
  if (demo.isDemo()) return w.send({ to: token, data: '0x' })
  return w.send({ to: token, data: encodeFun(ERC20.approve, ['address', 'uint256'], [cfg.escrow, amount]) })
}
/** Funds one slot. campaignId 0 starts a new campaign. Returns { dealId, campaignId }. */
export async function createDealTx(w: Wallet, t: Terms, campaignId: number, fee: bigint, meta?: { name?: string }) {
  if (demo.isDemo()) return demo.demoCreate(w, t, campaignId, meta)
  const rec = await w.send({ to: cfg.escrow, data: encodeCreate(t, campaignId), value: fee })
  return createdIds(rec)
}
export function createdIds(rec: Receipt) {
  const ev = rec.logs.find((l) => l.topics[0]?.toLowerCase() === EV.DealCreated && l.address.toLowerCase() === cfg.escrow.toLowerCase())
  if (!ev) throw new Error('The slot was funded but its id could not be read from the receipt.')
  const [, , , , campaignId] = decodeTuple(['address', 'uint256', 'uint256', 'address', 'uint256'], ev.data) as bigint[]
  return { dealId: Number(BigInt(ev.topics[1])), campaignId: Number(campaignId) }
}
const tx = (w: Wallet, sel: string, types: AbiType[], vals: unknown[]) => w.send({ to: cfg.escrow, data: encodeFun(sel, types, vals) })
export const claimSlotTx = (w: Wallet, dealId: number, handle: string) =>
  demo.isDemo() ? demo.demoClaimSlot(w, dealId, handle) : tx(w, FN.claimSlot, ['uint256', 'string'], [BigInt(dealId), handle])
export const revokeClaimTx = (w: Wallet, dealId: number) =>
  demo.isDemo() ? demo.demoReopen(dealId, 1, w) : tx(w, FN.revokeClaim, ['uint256'], [BigInt(dealId)])
export const reopenLapsedTx = (w: Wallet, dealId: number) =>
  demo.isDemo() ? demo.demoReopen(dealId, 2) : tx(w, FN.reopenLapsed, ['uint256'], [BigInt(dealId)])
export const submitPostTx = (w: Wallet, dealId: number, postId: string | bigint, checkedAt: string | bigint, sig: string) =>
  demo.isDemo() ? demo.demoSubmit(w, dealId, postId) : tx(w, FN.submitPost, ['uint256', 'uint64', 'uint64', 'bytes'], [BigInt(dealId), BigInt(postId), BigInt(checkedAt), sig])
export const claimTrancheTx = (w: Wallet, dealId: number, index: number, checkedAt: string | bigint, sig: string) =>
  demo.isDemo() ? demo.demoClaimTranche(dealId, index) : tx(w, FN.claimTranche, ['uint256', 'uint8', 'uint64', 'bytes'], [BigInt(dealId), BigInt(index), BigInt(checkedAt), sig])
export const refundOnFailTx = (w: Wallet, dealId: number, checkedAt: string | bigint, sig: string) =>
  demo.isDemo() ? demo.demoRefund(dealId, 1) : tx(w, FN.refundOnFail, ['uint256', 'uint64', 'bytes'], [BigInt(dealId), BigInt(checkedAt), sig])
export const refundTimeoutTx = (w: Wallet, dealId: number) =>
  demo.isDemo() ? demo.demoRefundTimeout(dealId) : tx(w, FN.refundTimeout, ['uint256'], [BigInt(dealId)])

export type AppStatus = 'Pending' | 'Approved' | 'Declined'
export type Application = { campaignId: number; kol: string; handle: string; pitch: string; status: AppStatus; at: number; dealId: number }
const APP_STATUS = ['None', 'Pending', 'Approved', 'Declined'] as const
/** Applications for one campaign (or all), newest first. Status comes from contract storage; the pitch from the Applied event. */
export async function listApplications(campaignId?: number): Promise<Application[]> {
  if (demo.isDemo()) return (await demo.demoApplications(campaignId)).sort((a, b) => b.at - a.at)
  const topic1 = campaignId == null ? null : '0x' + campaignId.toString(16).padStart(64, '0')
  const logs: Log[] = await getLogsPaged(rpc, rpcUrl, { address: cfg.escrow, topics: [EV.Applied, topic1], fromBlock: Number(cfg.deployBlock) })
  const latest = new Map<string, Application>()
  for (const l of logs) {
    const cid = Number(BigInt(l.topics[1])), kol = topicAddr(l.topics[2])
    const [handle, pitch] = decodeTuple(['string', 'string'], l.data) as [string, string]
    latest.set(`${cid}:${kol}`, { campaignId: cid, kol, handle, pitch, status: 'Pending', at: Number(l.blockNumber), dealId: 0 })
  }
  const out = await Promise.all([...latest.values()].map(async (a) => {
    const [st, at] = decodeTuple(['uint8', 'uint64', 'string'], await call(cfg.escrow, encodeFun(FN.applications, ['uint256', 'address'], [BigInt(a.campaignId), a.kol]))) as [bigint, bigint]
    const s = APP_STATUS[Number(st)]
    return { ...a, status: (s === 'None' ? 'Pending' : s) as AppStatus, at: Number(at) }
  }))
  return out.sort((a, b) => b.at - a.at)
}
export const applyTx = (w: Wallet, campaignId: number, handle: string, pitch: string) =>
  demo.isDemo() ? demo.demoApply(w, campaignId, handle, pitch) : tx(w, FN.applyToCampaign, ['uint256', 'string', 'string'], [BigInt(campaignId), handle, pitch])
export const approveApplicationTx = (w: Wallet, dealId: number, kol: string) =>
  demo.isDemo() ? demo.demoApprove(w, dealId, kol) : tx(w, FN.approveApplication, ['uint256', 'address'], [BigInt(dealId), kol])
export const declineApplicationTx = (w: Wallet, campaignId: number, kol: string) =>
  demo.isDemo() ? demo.demoDecline(w, campaignId, kol) : tx(w, FN.declineApplication, ['uint256', 'address'], [BigInt(campaignId), kol])

export type ProofKind = 'post' | 'tranche' | 'check'
export type Proof = { dealId: string; postId?: string; verdict: 'post-ok' | 'tranche-ok' | 'fail'; index?: number; checkedAt: string; signature: string }
export function parseProof(raw: string, dealId: number): Proof {
  let p: Proof
  try { p = JSON.parse(raw.trim()) } catch { throw new Error('Paste the whole proof, starting with { and ending with }.') }
  if (String(p.dealId) !== String(dealId)) throw new Error(`This proof is for deal ${p.dealId}, not deal ${dealId}.`)
  if (!/^0x[0-9a-fA-F]{130}$/.test(p.signature ?? '')) throw new Error('The proof has no valid signature.')
  return p
}
export type VerifierResult = { verdict: string; signature?: string; checkedAt: number; postId?: string; index?: number; reasons?: string[]; dealId: number }
export async function fetchProof(dealId: number, kind: ProofKind, post?: string): Promise<VerifierResult> {
  if (demo.isDemo()) return demo.demoFetchProof(dealId, kind, post)
  const u = new URL('/attest', cfg.verifierUrl)
  u.searchParams.set('deal', String(dealId)); u.searchParams.set('kind', kind)
  if (post) u.searchParams.set('post', post)
  const res = await fetch(u, { signal: AbortSignal.timeout(20000) })
  const body = await res.json()
  if (!res.ok) throw new Error(body.error || 'Verifier error')
  return body
}
export const verifierPage = (dealId: number, kind: ProofKind, post?: string) => {
  const u = new URL('/attest', cfg.verifierUrl || 'http://127.0.0.1:8787')
  u.searchParams.set('deal', String(dealId)); u.searchParams.set('kind', kind); u.searchParams.set('format', 'html')
  if (post) u.searchParams.set('post', post)
  return u.toString()
}


export async function readLinkedHandle(address?: string): Promise<string> {
  if (!address) return ''
  if (demo.isDemo()) return demo.demoHandleOf(address)
  if (!cfg.handles) return ''
  const topic1 = '0x' + address.slice(2).toLowerCase().padStart(64, '0')
  const from = Number((cfg as { handlesDeployBlock?: number }).handlesDeployBlock ?? cfg.deployBlock)
  const logs: Log[] = await getLogsPaged(rpc, rpcUrl, { address: cfg.handles, topics: [HANDLE_EV.HandleLinked, topic1], fromBlock: from })
  for (const l of logs.slice().reverse()) {
    const [handle] = decodeTuple(['string', 'uint64'], l.data) as [string, bigint]
    const raw = await call(cfg.handles, encodeFun(HANDLE_FN.linked, ['address', 'string'], [address, handle]))
    if (decodeReturn('bool', raw)) return handle
  }
  return ''
}

export async function handleChallengeOf(wallet: string, handle: string): Promise<{ code: string; takenBy: string | null }> {
  if (demo.isDemo()) {
    const taken = demo.demoOwnerOfHandle(handle)
    return { code: demo.demoChallenge(wallet, handle), takenBy: taken && taken !== wallet.toLowerCase() ? taken : null }
  }
  if (cfg.verifierUrl) {
    try {
      const u = new URL('/challenge', cfg.verifierUrl)
      u.searchParams.set('wallet', wallet); u.searchParams.set('handle', handle)
      const res = await fetch(u, { signal: AbortSignal.timeout(20000) })
      const body = await res.json()
      if (res.ok && body.code) return { code: body.code, takenBy: body.takenBy || null }
    } catch { /* fall through to the on-chain view */ }
  }
  const code = decodeReturn('string', await call(cfg.handles, encodeFun(HANDLE_FN.handleChallenge, ['address', 'string'], [wallet, handle]))) as string
  const owner = (decodeReturn('address', await call(cfg.handles, encodeFun(HANDLE_FN.ownerOfHandle, ['string'], [handle]))) as string).toLowerCase()
  const takenBy = owner !== '0x0000000000000000000000000000000000000000' && owner !== wallet.toLowerCase() ? owner : null
  return { code, takenBy }
}

export async function fetchHandleProof(wallet: string, handle: string, post: string): Promise<{ verdict: string; signature?: string; checkedAt: number; postId?: string; reasons?: string[]; code?: string }> {
  if (demo.isDemo()) {
    return { verdict: 'handle-ok', signature: '0x' + 'ab'.repeat(65), checkedAt: demo.demoNow(), postId: '1', code: demo.demoChallenge(wallet, handle) }
  }
  const u = new URL('/attest', cfg.verifierUrl)
  u.searchParams.set('kind', 'handle'); u.searchParams.set('wallet', wallet); u.searchParams.set('handle', handle); u.searchParams.set('post', post)
  const res = await fetch(u, { signal: AbortSignal.timeout(20000) })
  const body = await res.json()
  if (!res.ok) throw new Error(body.error || 'Verifier error')
  return body
}

export const linkHandleTx = (w: Wallet, handle: string, postId: string | bigint, checkedAt: string | bigint, sig: string) =>
  demo.isDemo() ? demo.demoLinkHandle(w, handle) : w.send({ to: cfg.handles, data: encodeFun(HANDLE_FN.linkHandle, ['string', 'uint64', 'uint64', 'bytes'], [handle, BigInt(postId), BigInt(checkedAt), sig]) })

export const unlinkHandleTx = (w: Wallet) =>
  demo.isDemo() ? demo.demoUnlinkHandle(w) : w.send({ to: cfg.handles, data: encodeFun(HANDLE_FN.unlinkHandle, [], []) })

const errName: Record<string, string> = Object.fromEntries(Object.entries(ERR).map(([k, v]) => [v, k]))
const FRIENDLY: Record<string, string> = {
  SlotTaken: 'That slot is taken, or this wallet or handle already holds a slot in this campaign.',
  BadHandle: 'X handles are 1 to 15 lowercase letters, numbers or _.',
  NotFunder: 'Only the project that funded this campaign can do that.',
  NotKol: 'Only the creator bound to this slot can do that.',
  TooEarly: 'Too early for that yet.',
  TooLate: 'Too late: the deadline for that has passed.',
  BadStatus: 'The deal is not in the right state for that.',
  AlreadyApplied: 'This wallet already applied to this campaign.',
  NotLinked: 'Verify your 𝕏 handle first: post the challenge tweet, then apply or claim.',
}
export function revertReason(e: any): string {
  const data: string | undefined = e?.data ?? e?.info?.error?.data ?? e?.error?.data ?? e?.error?.error?.data
  const hex = typeof data === 'string' && data.startsWith('0x') ? data.slice(0, 10).toLowerCase() : ''
  if (hex && errName[hex]) {
    const name = errName[hex]
    if (name === 'FeeTooLow' && data && data.length >= 138) {
      const sent = BigInt('0x' + data.slice(10, 74)), need = BigInt('0x' + data.slice(74, 138))
      return `Setup fee too low (sent ${formatEther(sent)} OKB, need ${formatEther(need)} OKB).`
    }
    return FRIENDLY[name] ?? name.replace(/([a-z])([A-Z])/g, '$1 $2')
  }
  if (e?.code === 'ACTION_REJECTED' || e?.code === 4001 || /user rejected/i.test(e?.message || '')) return 'You rejected the request in your wallet.'
  if (e instanceof RpcError) return e.message
  return e?.shortMessage || e?.message || String(e)
}

export { demoFailProof } from './demo'
export const campaignTitle = (c: { id: number; terms: Terms }) =>
  (demo.isDemo() && demo.demoCampaignName(c.id)) || `Campaign ${c.id}${c.terms.tag ? ` · ${c.terms.tag}` : ''}`
