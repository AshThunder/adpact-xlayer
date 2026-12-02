import { readFileSync, existsSync } from 'node:fs';
import { Contract, JsonRpcProvider, Wallet } from 'ethers';

const here = new URL('.', import.meta.url);
export const ABI = JSON.parse(readFileSync(new URL('./abi.json', here)));
export const HANDLE_ABI = [
  'function linked(address wallet, string handle) view returns (bool)',
  'function handleChallenge(address wallet, string handle) view returns (string)',
  'function ownerOfHandle(string handle) view returns (address)',
  'function hashHandle(address wallet, string handle, uint64 postId, uint64 checkedAt) view returns (bytes32)',
  'function linkHandle(string handle, uint64 postId, uint64 checkedAt, bytes sig)',
  'function unlinkHandle()',
];
export const Verdict = { PostOk: 1, Fail: 3 };
export const DOMAIN = { name: 'AdPact', version: '1' };
export const Status = ['None', 'Funded', 'Live', 'Paid', 'Refunded'];

export function config() {
  const deployPath = process.env.DEPLOY_JSON || new URL('../../.fork/deploy.json', here).pathname;
  let deploy = {};
  try { deploy = JSON.parse(readFileSync(deployPath, 'utf8')); } catch {}
  return {
    rpc: process.env.RPC_URL || deploy.rpc || 'http://127.0.0.1:8546',
    escrow: process.env.ESCROW || deploy.escrow,
    handles: process.env.HANDLES || deploy.handles,
    keyFile: process.env.VERIFIER_KEY_FILE || new URL('../../.fork/verifier.key', here).pathname,
    // VERIFIER_KEY may hold the hex key (Fly/Render secret). Never log it.
    key: process.env.VERIFIER_KEY || undefined,
  };
}

export function connect(cfg = config()) {
  const provider = new JsonRpcProvider(cfg.rpc, undefined, { staticNetwork: true });
  const escrow = new Contract(cfg.escrow, ABI, provider);
  const handles = cfg.handles ? new Contract(cfg.handles, HANDLE_ABI, provider) : null;
  return { provider, escrow, handles, cfg };
}

/** Loads the verifier key from VERIFIER_KEY or a chmod-600 file. The key is never logged. */
export function loadSigner(cfg = config()) {
  const key = (cfg.key || (cfg.keyFile && existsSync(cfg.keyFile) && readFileSync(cfg.keyFile, 'utf8')) || '').trim();
  if (!key) throw new Error('Verifier key missing. Set VERIFIER_KEY or VERIFIER_KEY_FILE.');
  return new Wallet(key);
}

export async function chainNow(provider) {
  const b = await provider.getBlock('latest');
  return Number(b.timestamp);
}

export async function readDeal(escrow, id) {
  const d = await escrow.getDeal(id);
  const t = d.terms;
  // ethers Results expose Array#at, which shadows the `at` field: read schedule arrays by position.
  const at = typeof t.at === 'function' ? Array.from(t[9]) : t.at;
  const bps = typeof t.at === 'function' ? Array.from(t[10]) : t.bps;
  return {
    id: Number(id), funder: d.funder, container: d.container, circuitId: d.circuitId, campaignId: Number(d.campaignId),
    released: d.released, createdAt: Number(d.createdAt), acceptedAt: Number(d.acceptedAt), claimedAt: Number(d.claimedAt),
    postId: d.postId.toString(), nextTranche: Number(d.nextTranche), open: d.open, status: Status[Number(d.status)],
    terms: {
      kol: t.kol, token: t.token, amount: t.amount, notBefore: Number(t.notBefore), postBy: Number(t.postBy),
      handle: t.handle, link: t.link, tag: t.tag, text: t.text, at: at.map(Number), bps: bps.map(Number),
    },
  };
}

async function domain(escrow) {
  const net = await escrow.runner.provider.getNetwork();
  return { ...DOMAIN, chainId: net.chainId, verifyingContract: await escrow.getAddress() };
}

/** post-ok or fail attestation. */
export async function signAttestation(signer, escrow, { dealId, postId, verdict, checkedAt }) {
  const types = { Attestation: [
    { name: 'dealId', type: 'uint256' }, { name: 'postId', type: 'uint64' }, { name: 'verdict', type: 'uint8' }, { name: 'checkedAt', type: 'uint64' },
  ] };
  return signer.signTypedData(await domain(escrow), types, { dealId, postId, verdict, checkedAt });
}

/** Payout recheck passed: the post was live and on terms at checkedAt, on or after payout `index`'s date. */
export async function signTranche(signer, escrow, { dealId, postId, index, checkedAt }) {
  const types = { Tranche: [
    { name: 'dealId', type: 'uint256' }, { name: 'postId', type: 'uint64' }, { name: 'index', type: 'uint8' }, { name: 'checkedAt', type: 'uint64' },
  ] };
  return signer.signTypedData(await domain(escrow), types, { dealId, postId, index, checkedAt });
}

/** Handle attestation bound to the HandleRegistry (verifyingContract is the registry). */
export async function signHandle(signer, handles, { wallet, handle, postId, checkedAt }) {
  const net = await handles.runner.provider.getNetwork();
  const domain = { ...DOMAIN, chainId: net.chainId, verifyingContract: await handles.getAddress() };
  const types = { HandleAttestation: [
    { name: 'wallet', type: 'address' }, { name: 'handle', type: 'string' }, { name: 'postId', type: 'uint64' }, { name: 'checkedAt', type: 'uint64' },
  ] };
  return signer.signTypedData(domain, types, { wallet, handle, postId, checkedAt });
}
