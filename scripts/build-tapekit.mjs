#!/usr/bin/env node
// Build the static AdPact app for a TapeKit / DeWEB upload.
// Points the bundle at mainnet (or dry-run) addresses from a public deploy file or env.
// Does not upload.
//
//   DEPLOY_JSON=.mainnet/deploy.json VERIFIER_URL=https://<host> node scripts/build-tapekit.mjs
//   ESCROW=0x... PROCESSOR_NUMBER=… CIRCUITS=0x... DEPLOY_BLOCK=… VERIFIER_URL=… node scripts/build-tapekit.mjs
//
// --placeholders writes a bundle with obvious tokens (not uploadable) so the file list and size can be inspected.
import { readFileSync, writeFileSync, mkdirSync, existsSync, cpSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { ROOT, X } from './lib.mjs';

const PLACEHOLDERS = process.argv.includes('--placeholders');
const src = process.env.DEPLOY_JSON || (existsSync(`${ROOT}.mainnet/deploy.json`) ? `${ROOT}.mainnet/deploy.json` : '');
const file = src && existsSync(src) ? JSON.parse(readFileSync(src, 'utf8')) : {};
const req = (k, env, fallback) => process.env[env] || file[k] || fallback;
const pub = {
  chainId: 196,
  rpc: process.env.APP_RPC || 'https://rpc.xlayer.tech',
  escrow: req('escrow', 'ESCROW', PLACEHOLDERS ? '0xESCROW_ADDRESS_PLACEHOLDER___________' : ''),
  processorNumber: Number(req('processorNumber', 'PROCESSOR_NUMBER', PLACEHOLDERS ? '0' : '')),
  circuits: req('circuits', 'CIRCUITS', PLACEHOLDERS ? '0xCIRCUITS_ADDRESS_PLACEHOLDER_________' : ''),
  registry: X.registry,
  tokens: { USDC: X.usdc, USDT: X.usdt, USDT0: X.usdt0 },
  deployBlock: Number(req('deployBlock', 'DEPLOY_BLOCK', PLACEHOLDERS ? '0' : '')),
  verifierUrl: process.env.VERIFIER_URL || file.verifierUrl || (PLACEHOLDERS ? 'https://VERIFIER_HOST' : ''),
  network: 'X Layer',
};
if (!PLACEHOLDERS) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(pub.escrow)) throw new Error('Set ESCROW or DEPLOY_JSON with a real escrow address (or pass --placeholders).');
  if (!/^0x[0-9a-fA-F]{40}$/.test(pub.circuits)) throw new Error('Set CIRCUITS or DEPLOY_JSON.');
  if (!pub.verifierUrl) throw new Error('Set VERIFIER_URL to the hosted verifier (or --placeholders).');
  if (pub.verifierUrl.includes('VERIFIER_HOST') && !file.dryRun && !PLACEHOLDERS) throw new Error('Set VERIFIER_URL to the hosted verifier (or --placeholders).');
}

const gen = `${ROOT}app/src/generated`;
mkdirSync(gen, { recursive: true });
writeFileSync(`${gen}/deploy.local.json`, JSON.stringify(pub, null, 2));
writeFileSync(`${gen}/deploy.json`, JSON.stringify(pub, null, 2));
// ABI is already generated; refresh from the artifact if present.
try {
  const { artifact } = await import('./lib.mjs');
  writeFileSync(`${gen}/abi.json`, JSON.stringify(artifact('DealEscrow').abi));
} catch { /* keep existing abi.json */ }

const env = { ...process.env, VITE_DEMO: '0' };
const r = spawnSync('npm', ['run', 'build'], { cwd: `${ROOT}app`, env, stdio: 'inherit' });
if (r.status !== 0) process.exit(r.status ?? 1);

const out = `${ROOT}tapekit-bundle`;
rmSync(out, { recursive: true, force: true });
cpSync(`${ROOT}app/dist`, out, { recursive: true });
writeFileSync(`${out}/.bundle-meta.json`, JSON.stringify({
  builtAt: new Date().toISOString(),
  placeholders: PLACEHOLDERS,
  dryRun: !!file.dryRun,
  escrow: pub.escrow,
  processorNumber: pub.processorNumber,
  circuits: pub.circuits,
  deployBlock: pub.deployBlock,
  verifierUrl: pub.verifierUrl,
  note: 'Do not upload a dry-run or placeholder bundle to TapeKit. Rebuild with live addresses after go.',
}, null, 2));
console.log('tapekit-bundle ready at', out, PLACEHOLDERS ? '(placeholders only)' : file.dryRun ? '(fork/dry-run addresses — not for live upload)' : '(live addresses)');
