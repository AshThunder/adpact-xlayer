// Apply / approve on a local X Layer fork with a real public X post. Two open slots:
// a creator applies with their handle and a pitch -> the project approves them into slot 1 -> the verifier
// accepts their real post -> the payout releases. A second applicant is declined and cannot reapply.
// The share link (claimSlot) still works on slot 2. Uses anvil dev accounts only.
import { Contract, parseUnits, formatUnits } from 'ethers';
import { ABIS, provider, signer, loadDeploy, artifact, linkXHandle } from './lib.mjs';
import { attest } from '../verifier/src/attest.js';
import { loadSigner } from '../verifier/src/chain.js';

const POST = process.env.POST || 'https://x.com/TapeOutCF/status/2120843420050809214';
const d = loadDeploy();
const [project, creator, other, linker] = await Promise.all([2, 3, 4, 6].map(signer));
const esc = new Contract(d.escrow, artifact('DealEscrow').abi, provider);
const handles = new Contract(d.handles, artifact('HandleRegistry').abi, provider);
const usdc = new Contract(d.tokens.USDC, ABIS.erc20, provider);
const ctx = { provider, escrow: esc, signer: loadSigner() };
const now = async () => (await provider.getBlock('latest')).timestamp;
const usd = (v) => formatUnits(v, 6);
const STATUS = ['None', 'Pending', 'Approved', 'Declined'];
const app = async (cid, who) => STATUS[Number((await esc.applications(cid, who.address)).status)];
const errName = async (p) => { try { await p; return 'UNEXPECTED: allowed'; } catch (e) { return esc.interface.parseError(e.data)?.name ?? e.shortMessage; } };
const log = (...a) => console.log(...a);
for (const a of [other, linker]) await provider.send('anvil_setBalance', [a.address, '0x8AC7230489E80000']);

// 1. Project funds 2 open slots x 40 USDC, paid once after +10 days.
const t0 = await now();
const terms = {
  kol: '0x0000000000000000000000000000000000000000', token: d.tokens.USDC, amount: parseUnits('40', 6),
  notBefore: 1775000000, postBy: t0 + 5 * 86400, handle: '', link: 'web3.okx.com/zh-hans/xlayer/hackathon-voting', tag: '#TapeOut', text: '',
  at: [t0 + 10 * 86400], bps: [10000],
};
const fee = await esc.setupFee(1);
await (await usdc.connect(project).approve(d.escrow, terms.amount * 2n)).wait();
const ids = []; let cid = 0n;
for (let i = 0; i < 2; i++) {
  const rc = await (await esc.connect(project).createDeal(terms, cid, { value: fee })).wait();
  const ev = rc.logs.map((l) => { try { return esc.interface.parseLog(l); } catch { return null; } }).find((p) => p?.name === 'DealCreated');
  cid = ev.args.campaignId; ids.push(Number(ev.args.dealId));
}
const [a, b] = ids;
log(`campaign ${cid}: deals ${a}, ${b} funded with ${usd(terms.amount)} USDC each`);

// 2. Creator connects 𝕏, then applies. Nothing is bound and no money moves.
await linkXHandle(creator, 'tapeoutcf', handles);
let rc = await (await esc.connect(creator).applyToCampaign(cid, 'tapeoutcf', 'I cover X Layer builds every week.')).wait();
const applied = rc.logs.map((l) => { try { return esc.interface.parseLog(l); } catch { return null; } }).find((p) => p?.name === 'Applied');
log(`applyToCampaign tx ${rc.hash}; event Applied(@${applied.args.handle}, "${applied.args.pitch}"); status ${await app(cid, creator)}; slot ${a} kol ${(await esc.getDeal(a)).terms.kol}`);
log('apply twice ->', await errName(esc.connect(creator).applyToCampaign.staticCall(cid, 'tapeoutcf', '')));
log('stranger approves ->', await errName(esc.connect(other).approveApplication.staticCall(a, creator.address)));

// 3. Project approves into slot 1.
rc = await (await esc.connect(project).approveApplication(a, creator.address)).wait();
const dl = await esc.getDeal(a);
log(`approveApplication(${a}) tx ${rc.hash}; status ${await app(cid, creator)}; slot bound to ${dl.terms.kol} @${dl.terms.handle}`);

// 4. Second applicant is declined and cannot reapply.
await linkXHandle(other, 'someoneelse', handles);
await (await esc.connect(other).applyToCampaign(cid, 'someoneelse', 'pick me')).wait();
rc = await (await esc.connect(project).declineApplication(cid, other.address)).wait();
log(`declineApplication tx ${rc.hash}; status ${await app(cid, other)}`);
log('declined reapplies ->', await errName(esc.connect(other).applyToCampaign.staticCall(cid, 'someoneelse', '')));
log('approve declined ->', await errName(esc.connect(project).approveApplication.staticCall(b, other.address)));

// 5. The share link still works for slot 2.
await linkXHandle(linker, 'linkclaimer', handles);
rc = await (await esc.connect(linker).claimSlot(b, 'linkclaimer')).wait();
log(`claimSlot(${b}) via share link tx ${rc.hash}; bound to @${(await esc.getDeal(b)).terms.handle}`);

// 6. The approved creator's real post is verified and paid.
const p = await attest(ctx, { dealId: a, post: POST, kind: 'post' });
log('post check:', p.outcome, p.verdict);
if (!p.signature) throw new Error('no post attestation');
await (await esc.connect(creator).submitPost(a, p.postId, p.checkedAt, p.signature)).wait();
const before = await usdc.balanceOf(creator.address);
await provider.send('evm_increaseTime', [Number(terms.at[0]) - (await now()) + 60]); await provider.send('evm_mine', []);
const tr = await attest(ctx, { dealId: a, kind: 'tranche' });
log('payout check:', tr.outcome, tr.verdict);
rc = await (await esc.connect(creator).claimTranche(a, 0, tr.checkedAt, tr.signature)).wait();
log(`claimTranche tx ${rc.hash}; creator +${usd((await usdc.balanceOf(creator.address)) - before)} USDC; deal status ${['None', 'Funded', 'Live', 'Paid', 'Refunded'][Number((await esc.getDeal(a)).status)]}`);
