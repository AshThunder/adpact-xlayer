import { Interface } from 'ethers';
import { readFileSync, writeFileSync } from 'node:fs';
const abi = JSON.parse(readFileSync(new URL('../contracts/out/DealEscrow.sol/DealEscrow.json', import.meta.url))).abi;
const i = new Interface(abi);
const fn = {}, ev = {}, er = {};
i.forEachFunction((f) => { fn[f.name] = f.selector; });
i.forEachEvent((e) => { ev[e.name] = e.topicHash; });
i.forEachError((e) => { er[e.name] = e.selector; });
er.EnforcedPause = '0xd93c0665'; er.ReentrancyGuardReentrantCall = '0x3ee5aeb5';
const pick = (o, ks) => Object.fromEntries(ks.map((k) => { if (!o[k]) throw new Error('missing ' + k); return [k, o[k]]; }));
const hAbi = JSON.parse(readFileSync(new URL('../contracts/out/HandleRegistry.sol/HandleRegistry.json', import.meta.url))).abi;
const hi = new Interface(hAbi);
const hfn = {}, hev = {}, her = {};
hi.forEachFunction((f) => { hfn[f.name] = f.selector; });
hi.forEachEvent((e) => { hev[e.name] = e.topicHash; });
hi.forEachError((e) => { her[e.name] = e.selector; });

const out = `// Generated from contracts/out/DealEscrow.json and HandleRegistry.json by scripts/gen-selectors.mjs. Do not edit by hand.
export const FN = ${JSON.stringify(pick(fn, ['setupFee','platformBps','dealCount','campaignCount','getDeal','createDeal','claimSlot','applyToCampaign','approveApplication','declineApplication','applications','revokeClaim','reopenLapsed','submitPost','claimTranche','refundOnFail','refundTimeout','trancheAmount']), null, 2)} as const
export const EV = ${JSON.stringify(ev, null, 2)} as const
export const ERR = ${JSON.stringify(Object.fromEntries(Object.entries({ ...her, ...er }).filter(([k]) => !k.startsWith('Ownable') && !k.startsWith('ECDSA') && !k.startsWith('SafeERC20') && !k.startsWith('Address') && !k.startsWith('Strings') && !k.startsWith('Invalid') && !k.startsWith('FailedCall') && !k.startsWith('ExpectedPause') && !k.startsWith('Insufficient'))), null, 2)} as const
export const HANDLE_FN = ${JSON.stringify(pick(hfn, ['linked','handleChallenge','ownerOfHandle','hashHandle','linkHandle','unlinkHandle']), null, 2)} as const
export const HANDLE_EV = ${JSON.stringify(hev, null, 2)} as const
`;
writeFileSync(new URL('../app/src/lib/sel.ts', import.meta.url), out);
console.log(out);
