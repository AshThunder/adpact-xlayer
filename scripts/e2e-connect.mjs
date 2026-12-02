// Fork e2e: connect an X handle (challenge tweet, two public sources, EIP-712 handle attestation),
// then apply / approve, then post-verify a real public post and pay out.
// The connect step stubs syndication + FxTwitter because we cannot post a live ADPACT-<hex> tweet
// from a throwaway handle in CI. The post-verify step uses the real TapeOutCF post, un-stubbed.
import { Contract, parseUnits, formatUnits } from 'ethers';
import { ABIS, provider, signer, loadDeploy, artifact } from './lib.mjs';
import { attest, attestHandle } from '../verifier/src/attest.js';
import { loadSigner } from '../verifier/src/chain.js';
import { challengeCode } from '../verifier/src/challenge.js';

const POST = process.env.POST || 'https://x.com/TapeOutCF/status/2120843420050809214';
const d = loadDeploy();
if (!d.handles) throw new Error('deploy.json is missing handles; re-run fork-setup after the HandleRegistry deploy');
const [project, creator, other] = await Promise.all([2, 3, 4].map(signer));
const esc = new Contract(d.escrow, artifact('DealEscrow').abi, provider);
const handles = new Contract(d.handles, artifact('HandleRegistry').abi, provider);
const usdc = new Contract(d.tokens.USDC, ABIS.erc20, provider);
const verifier = loadSigner();
const ctx = { provider, escrow: esc, handles, signer: verifier };
const now = async () => (await provider.getBlock('latest')).timestamp;
const usd = (v) => formatUnits(v, 6);
const log = (...a) => console.log(...a);
const errName = async (p) => { try { await p; return 'UNEXPECTED: allowed'; } catch (e) { return esc.interface.parseError(e.data)?.name ?? handles.interface.parseError(e.data)?.name ?? e.shortMessage; } };
await provider.send('anvil_setBalance', [other.address, '0x8AC7230489E80000']);

const t0 = await now();
const terms = {
  kol: '0x0000000000000000000000000000000000000000', token: d.tokens.USDC, amount: parseUnits('40', 6),
  notBefore: 1775000000, postBy: t0 + 5 * 86400, handle: '', link: 'web3.okx.com/zh-hans/xlayer/hackathon-voting', tag: '#TapeOut', text: '',
  at: [t0 + 10 * 86400], bps: [10000],
};
const fee = await esc.setupFee(1);
await (await usdc.connect(project).approve(d.escrow, terms.amount)).wait();
const rc0 = await (await esc.connect(project).createDeal(terms, 0, { value: fee })).wait();
const ev0 = rc0.logs.map((l) => { try { return esc.interface.parseLog(l); } catch { return null; } }).find((p) => p?.name === 'DealCreated');
const cid = ev0.args.campaignId, dealId = Number(ev0.args.dealId);
log(`campaign ${cid}: deal ${dealId} funded`);

// Apply without a linked handle is rejected.
log('apply before connect ->', await errName(esc.connect(creator).applyToCampaign.staticCall(cid, 'tapeoutcf', 'I cover X Layer builds.')));

// 1. Connect: challenge code from the registry, stub both public sources, sign, linkHandle.
const code = await handles.handleChallenge(creator.address, 'tapeoutcf');
const expected = challengeCode(creator.address, 'tapeoutcf', d.handles, 196);
if (code !== expected) throw new Error(`challenge mismatch: on-chain ${code} vs js ${expected}`);
log(`challenge ${code}`);
const stubId = '2120843420050809214';
const tweetText = `Verifying my AdPact identity: ${code} #AdPact #XLayer`;
const fetchImpl = async (url) => {
  const ok = (body) => ({ status: 200, ok: true, json: async () => body });
  if (String(url).includes('syndication')) return ok({ id_str: stubId, user: { screen_name: 'tapeoutcf' }, text: tweetText, entities: { urls: [], user_mentions: [], hashtags: [{ text: 'AdPact' }] } });
  return ok({ tweet: { id: stubId, author: { screen_name: 'tapeoutcf' }, text: tweetText, raw_text: { facets: [{ type: 'hashtag', original: 'AdPact' }] } } });
};
const h = await attestHandle(ctx, { wallet: creator.address, handle: 'tapeoutcf', post: stubId }, fetchImpl);
if (h.verdict !== 'handle-ok' || !h.signature) throw new Error(`handle attest failed: ${h.verdict} ${h.reasons}`);
const linkRc = await (await handles.connect(creator).linkHandle('tapeoutcf', h.postId, h.checkedAt, h.signature)).wait();
log(`linkHandle tx ${linkRc.hash}; linked ${await handles.linked(creator.address, 'tapeoutcf')}`);

// 2. Apply now succeeds; another wallet cannot apply as the same handle without linking it.
const appRc = await (await esc.connect(creator).applyToCampaign(cid, 'tapeoutcf', 'I cover X Layer builds every week.')).wait();
log(`applyToCampaign tx ${appRc.hash}`);
log('unlinked stranger apply ->', await errName(esc.connect(other).applyToCampaign.staticCall(cid, 'someoneelse', '')));
await (await esc.connect(project).approveApplication(dealId, creator.address)).wait();
log(`approved into deal ${dealId} as @${(await esc.getDeal(dealId)).terms.handle}`);

// 3. Post-verify the real public TapeOutCF post (no stub) and pay out.
const p = await attest(ctx, { dealId, post: POST, kind: 'post' });
log('post check:', p.outcome, p.verdict);
if (!p.signature) throw new Error('no post attestation');
await (await esc.connect(creator).submitPost(dealId, p.postId, p.checkedAt, p.signature)).wait();
const before = await usdc.balanceOf(creator.address);
await provider.send('evm_increaseTime', [Number(terms.at[0]) - (await now()) + 60]); await provider.send('evm_mine', []);
const tr = await attest(ctx, { dealId, kind: 'tranche' });
log('payout check:', tr.outcome, tr.verdict);
const pay = await (await esc.connect(creator).claimTranche(dealId, 0, tr.checkedAt, tr.signature)).wait();
log(`claimTranche tx ${pay.hash}; creator +${usd((await usdc.balanceOf(creator.address)) - before)} USDC; deal status ${['None', 'Funded', 'Live', 'Paid', 'Refunded'][Number((await esc.getDeal(dealId)).status)]}`);
