#!/usr/bin/env node
// AdPact X Layer mainnet launch. Default is a dry run on a local anvil fork of mainnet.
// It will not send a mainnet transaction unless CONFIRM_MAINNET=YES is set.
//
//   RPC_URL=http://127.0.0.1:8547 node scripts/launch-mainnet.mjs --dry-run --all
//   RPC_URL=http://127.0.0.1:8547 node scripts/launch-mainnet.mjs --dry-run --minimal --all --test-token USDT0
//   RPC_URL=http://127.0.0.1:8547 node scripts/launch-mainnet.mjs --dry-run --step create-processor
//
// Keys are read from ~/.adpact/deployer.env and ~/.adpact/verifier.env (chmod 600). Never printed.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { Contract, ContractFactory, JsonRpcProvider, Wallet, formatEther, formatUnits, parseEther, parseUnits, Interface } from 'ethers';
import { ABIS, X, artifact } from './lib.mjs';

const LIVE_RPC = 'https://rpc.xlayer.tech';
const ARGS = process.argv.slice(2);
const DRY = ARGS.includes('--dry-run') || process.env.CONFIRM_MAINNET !== 'YES';
const RUN_ALL = ARGS.includes('--all');
const MINIMAL = ARGS.includes('--minimal');
const STEP = (ARGS.find((a, i) => ARGS[i - 1] === '--step') || (RUN_ALL ? 'all' : 'check'));
const STOCK = Number(process.env.STOCK_NAND || (MINIMAL ? 1 : 50));
const TEST_SYMBOL = (ARGS.find((a, i) => ARGS[i - 1] === '--test-token') || process.env.TEST_TOKEN || 'USDC').toUpperCase();
const TEST_TOKEN = ({ USDC: X.usdc, USDT: X.usdt, USDT0: X.usdt0 })[TEST_SYMBOL];
if (!TEST_TOKEN) throw new Error(`Unknown --test-token ${TEST_SYMBOL}. Use USDC, USDT or USDT0.`);
const TEST_AMOUNT = parseUnits(process.env.TEST_AMOUNT || process.env.TEST_USDC || '1', 6);
const NAND_ID = 0;
const NETLIST = '0x00000002000002';
const CHUNK = 24000;
const SETUP_MARGIN = parseEther('0.01');
const RELEASE_FEE = 1300000000000000n;
const PLATFORM_BPS = 250;
const CPU_NAME = 'AdPact';
const CPU_SYMBOL = 'ADPT';
const CPU_DESC = 'One circuit per paid post. AdPact deal containers.';
const WOKB = '0xe538905cf8410324e03A5A23C1c177a474D59b2b';
const QUOTER = '0xd1b797d92d87b688193a2b976efc8d577d204343';
const SWAP_ROUTER = '0x4f0c28f5926afda16bf2506d5d9e57ea190f9bca';
const POOL_FEE = 10_000; // Uniswap V3 BEM/WOKB 1%
const OUT = `${new URL('../.mainnet/', import.meta.url).pathname}`;
const STATE_PATH = `${OUT}${DRY ? (MINIMAL ? 'dry-run-minimal' : 'dry-run') : 'launch'}.json`;

const rpc = process.env.RPC_URL || (DRY ? 'http://127.0.0.1:8547' : LIVE_RPC);
const provider = new JsonRpcProvider(rpc, 196, { staticNetwork: true, cacheTimeout: -1 });
const live = new JsonRpcProvider(LIVE_RPC, 196, { staticNetwork: true });

function loadEnvFile(p) {
  if (!existsSync(p)) throw new Error(`Missing ${p}. Generate it first (chmod 600, never commit).`);
  const env = {};
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const i = line.indexOf('=');
    env[line.slice(0, i)] = line.slice(i + 1).trim();
  }
  return env;
}
const deployerEnv = loadEnvFile(`${homedir()}/.adpact/deployer.env`);
const verifierEnv = loadEnvFile(`${homedir()}/.adpact/verifier.env`);
const deployerKey = deployerEnv.DEPLOYER_PRIVATE_KEY;
const verifierKey = verifierEnv.VERIFIER_PRIVATE_KEY;
if (!deployerKey || !verifierKey) throw new Error('Key files are missing a private-key field.');
const wallet = new Wallet(deployerKey, provider);
const deployer = wallet.address;
const verifier = new Wallet(verifierKey).address;
if (deployerEnv.ADDRESS && deployerEnv.ADDRESS.toLowerCase() !== deployer.toLowerCase()) {
  throw new Error('deployer.env ADDRESS does not match the key.');
}
if (verifierEnv.ADDRESS && verifierEnv.ADDRESS.toLowerCase() !== verifier.toLowerCase()) {
  throw new Error('verifier.env ADDRESS does not match the key.');
}
const feeRecipient = process.env.FEE_RECIPIENT || deployer;

function loadState() {
  return existsSync(STATE_PATH) ? JSON.parse(readFileSync(STATE_PATH, 'utf8')) : { steps: {}, txs: [] };
}
function saveState(s) {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(STATE_PATH, JSON.stringify(s, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2));
}
const log = (...a) => console.log(...a);
const wei = (n) => BigInt(n);
const okb = (n) => formatEther(n);
const bemFmt = (n) => formatUnits(n, 8);
const usdcFmt = (n) => formatUnits(n, 6);

async function isAnvil() {
  try { await provider.send('anvil_nodeInfo', []); return true; } catch { return false; }
}
async function assertSafeTarget() {
  const anvil = await isAnvil();
  if (DRY && !anvil) throw new Error(`Dry run requires an anvil fork (RPC_URL=${rpc}). Start: anvil --fork-url ${LIVE_RPC} --port 8547 --chain-id 196`);
  if (!DRY) {
    if (anvil) throw new Error('CONFIRM_MAINNET is set but RPC is an anvil fork. Refusing.');
    if (process.env.CONFIRM_MAINNET !== 'YES') throw new Error('Refusing a live send. Prep only. Set CONFIRM_MAINNET=YES only when Chris says go.');
    log('CONFIRM_MAINNET=YES on live X Layer RPC. Live sends are enabled.');
  }
}

async function fundFromHolder(token, to, amount) {
  const t = new Contract(token, ABIS.erc20, provider);
  const { keccak256, AbiCoder, zeroPadValue, toBeHex } = await import('ethers');
  const want = (await t.balanceOf(to)) + amount;
  for (let slot = 0; slot < 80; slot++) {
    const key = keccak256(AbiCoder.defaultAbiCoder().encode(['address', 'uint256'], [to, slot]));
    const prev = await provider.getStorage(token, key);
    await provider.send('anvil_setStorageAt', [token, key, zeroPadValue(toBeHex(want), 32)]);
    if ((await t.balanceOf(to)) === want) return slot;
    await provider.send('anvil_setStorageAt', [token, key, prev]);
  }
  throw new Error(`could not find balance slot for ${token}`);
}

async function send(state, label, txp) {
  const tx = await txp;
  const rc = await tx.wait();
  const entry = { label, hash: rc.hash, gasUsed: rc.gasUsed.toString(), block: Number(rc.blockNumber) };
  state.txs.push(entry);
  state.steps[label] = { ...(state.steps[label] || {}), ...entry };
  saveState(state);
  const explorer = `https://www.oklink.com/x-layer/tx/${rc.hash}`;
  if (!DRY) {
    entry.explorer = explorer;
    log(`  ${label}: gas ${rc.gasUsed}  tx ${rc.hash}  ${explorer}`);
  } else {
    log(`  ${label}: gas ${rc.gasUsed}  tx ${rc.hash}`);
  }
  return rc;
}

async function quoteBem(amountOut) {
  const bem = X.bem || (await new Contract(X.factory, ABIS.factory, provider).bem());
  const quoter = new Contract(QUOTER, [
    'function quoteExactOutputSingle((address tokenIn, address tokenOut, uint256 amount, uint24 fee, uint160 sqrtPriceLimitX96)) returns (uint256 amountIn, uint160, uint32, uint256)',
  ], provider);
  const [amountIn] = await quoter.quoteExactOutputSingle.staticCall({
    tokenIn: WOKB, tokenOut: bem, amount: amountOut, fee: POOL_FEE, sqrtPriceLimitX96: 0n,
  });
  return { bem, amountIn };
}

async function swapOkbForBem(state, amountOut, amountInMax) {
  const bem = await new Contract(X.factory, ABIS.factory, provider).bem();
  const wokb = new Contract(WOKB, [
    ...ABIS.erc20,
    'function deposit() payable',
    'function withdraw(uint256)',
  ], wallet);
  const router = new Contract(SWAP_ROUTER, [
    'function exactOutputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 amountOut, uint256 amountInMaximum, uint160 sqrtPriceLimitX96)) payable returns (uint256 amountIn)',
  ], wallet);
  const before = await wokb.balanceOf(deployer);
  await send(state, 'wokb-deposit', wokb.deposit({ value: amountInMax }));
  await send(state, 'wokb-approve', wokb.approve(SWAP_ROUTER, amountInMax));
  const rc = await send(state, 'swap-bem', router.exactOutputSingle({
    tokenIn: WOKB, tokenOut: bem, fee: POOL_FEE, recipient: deployer,
    amountOut, amountInMaximum: amountInMax, sqrtPriceLimitX96: 0n,
  }));
  const spent = before + amountInMax - (await wokb.balanceOf(deployer));
  // unwrap leftover WOKB
  const left = await wokb.balanceOf(deployer);
  if (left > 0n) await send(state, 'wokb-withdraw', wokb.withdraw(left));
  state.steps['swap-bem'].wokbSpent = spent.toString();
  const prevSpent = BigInt(state.steps['swap-bem'].wokbSpentTotal || 0);
  state.steps['swap-bem'].wokbSpentTotal = (prevSpent + spent).toString();
  saveState(state);
  return { spent, bem, receipt: rc };
}

async function codeOf(addr, via = provider) {
  return await via.getCode(addr);
}

async function stepCheck(state) {
  log(`deployer ${deployer}`);
  log(`verifier ${verifier} (public address only)`);
  log(`fee recipient ${feeRecipient}`);
  log(`rpc ${rpc}  dry-run=${DRY}  minimal=${MINIMAL}  stockNand=${STOCK}  testToken=${TEST_SYMBOL}`);
  const liveCode = await codeOf(deployer, live);
  const forkCode = await codeOf(deployer, provider);
  if (liveCode !== '0x') throw new Error('Deployer has contract code on X Layer mainnet. Use a plain EOA (no EIP-7702).');
  if (forkCode !== '0x' && forkCode !== liveCode) log('warning: fork code differs from live (unexpected)');
  const [okbBal, liveOkb, gasLive, blockLive, factory] = await Promise.all([
    provider.getBalance(deployer),
    live.getBalance(deployer),
    live.getFeeData(),
    live.getBlockNumber(),
    Promise.resolve(new Contract(X.factory, ABIS.factory, provider)),
  ]);
  const bem = await factory.bem();
  X.bem = bem;
  const deployFee = await factory.deployFee();
  const bemTok = new Contract(bem, ABIS.erc20, provider);
  const usdc = new Contract(X.usdc, ABIS.erc20, provider);
  const testTok = new Contract(TEST_TOKEN, ABIS.erc20, provider);
  const opener = new Contract(X.opener, ABIS.opener, provider);
  const [bemBal, usdcBal, testBal, openerFee, liveBem, liveUsdc, liveTest] = await Promise.all([
    bemTok.balanceOf(deployer),
    usdc.balanceOf(deployer),
    testTok.balanceOf(deployer),
    opener.FEE(),
    bemTok.connect(live).balanceOf(deployer).catch(() => 0n),
    usdc.connect(live).balanceOf(deployer).catch(() => 0n),
    testTok.connect(live).balanceOf(deployer).catch(() => 0n),
  ]);
  state.check = {
    deployer, verifier, feeRecipient, bem, deployFee: deployFee.toString(), openerFee: openerFee.toString(),
    liveBlock: blockLive, liveGasPrice: (gasLive.gasPrice ?? 0n).toString(), liveMaxFee: (gasLive.maxFeePerGas ?? 0n).toString(),
    forkOkb: okbBal.toString(), liveOkb: liveOkb.toString(), forkBem: bemBal.toString(), liveBem: (liveBem ?? 0n).toString(),
    forkUsdc: usdcBal.toString(), liveUsdc: (liveUsdc ?? 0n).toString(),
    testToken: TEST_SYMBOL, testTokenAddr: TEST_TOKEN,
    forkTest: testBal.toString(), liveTest: (liveTest ?? 0n).toString(),
    liveCode, stockNand: STOCK,
    at: new Date().toISOString(),
  };
  saveState(state);
  log(`live block ${blockLive}  gasPrice ${gasLive.gasPrice} wei  maxFee ${gasLive.maxFeePerGas} wei`);
  log(`createCPU deployFee ${bemFmt(deployFee)} BEM   opener FEE ${okb(openerFee)} OKB`);
  log(`balances on this RPC: ${okb(okbBal)} OKB, ${bemFmt(bemBal)} BEM, ${usdcFmt(usdcBal)} USDC, ${usdcFmt(testBal)} ${TEST_SYMBOL}`);
  log(`balances on live:     ${okb(liveOkb)} OKB, ${bemFmt(liveBem ?? 0n)} BEM, ${usdcFmt(liveUsdc ?? 0n)} USDC, ${usdcFmt(liveTest ?? 0n)} ${TEST_SYMBOL}`);
  return state;
}

async function stepLivePreflight(state) {
  if (DRY) return;
  const okbBal = await provider.getBalance(deployer);
  const testBal = await new Contract(TEST_TOKEN, ABIS.erc20, provider).balanceOf(deployer);
  const bemTok = new Contract(X.bem || (await new Contract(X.factory, ABIS.factory, provider).bem()), ABIS.erc20, provider);
  const bemHave = await bemTok.balanceOf(deployer);
  const factory = new Contract(X.factory, ABIS.factory, provider);
  const deployFee = await factory.deployFee();
  const bemNeed = MINIMAL ? deployFee + parseUnits('0.01', 8) : parseUnits('0.61', 8);
  const bemBuy = bemNeed > bemHave ? bemNeed - bemHave : 0n;
  const slip = bemBuy > 0n ? (await quoteBem(bemBuy)).amountIn * 105n / 100n : 0n;
  const openerFee = await new Contract(X.opener, ABIS.opener, provider).FEE();
  const setup1 = openerFee + 1300000000000000n + RELEASE_FEE + SETUP_MARGIN; // tapeout + opener + release + margin, gate paid in BEM
  const fee = await live.getFeeData();
  const livePrice = fee.gasPrice ?? fee.maxFeePerGas ?? 20000001n;
  const gasReserve = 9_500_000n * livePrice * 10n;
  const need = setup1 + slip + gasReserve;
  log(`live preflight: have ${okb(okbBal)} OKB, ${bemFmt(bemHave)} BEM, ${usdcFmt(testBal)} ${TEST_SYMBOL}`);
  log(`  need ${okb(need)} OKB = setup ${okb(setup1)} + BEM buy+5% ${okb(slip)} (for ${bemFmt(bemBuy)} BEM) + 10x-gas reserve ${okb(gasReserve)}, plus ${usdcFmt(TEST_AMOUNT)} ${TEST_SYMBOL}`);
  if (testBal < TEST_AMOUNT) throw new Error(`Insufficient ${TEST_SYMBOL}: need ${usdcFmt(TEST_AMOUNT)}, have ${usdcFmt(testBal)}. Stopping. No extra spend.`);
  if (okbBal < need) throw new Error(`Insufficient OKB: need ${okb(need)}, have ${okb(okbBal)}. Stopping. No extra spend.`);
  state.preflight = { okb: okbBal.toString(), need: need.toString(), setup1: setup1.toString(), slip: slip.toString(), gasReserve: gasReserve.toString(), test: testBal.toString(), testSymbol: TEST_SYMBOL };
  saveState(state);
  log('  preflight ok');
}

async function stepFundFork(state) {
  if (!DRY) throw new Error('fund-fork is dry-run only.');
  // Generous headroom so the later swap + protocol fees go through; leftover is reported.
  await provider.send('anvil_setBalance', [deployer, '0x' + parseEther('5').toString(16)]);
  await fundFromHolder(TEST_TOKEN, deployer, parseUnits('2', 6));
  if (TEST_TOKEN.toLowerCase() !== X.usdc.toLowerCase()) {
    await fundFromHolder(X.usdc, deployer, parseUnits('2', 6)).catch((e) => log(`  (optional USDC fork fund skipped: ${e.message})`));
  }
  log(`fork: set 5 OKB and 2 ${TEST_SYMBOL} on the deployer (anvil_setBalance / storage). BEM will be bought on the Uniswap pool.`);
  state.steps['fund-fork'] = { okb: parseEther('5').toString(), testToken: TEST_SYMBOL, test: parseUnits('2', 6).toString() };
  saveState(state);
}

async function stepCreateProcessor(state) {
  const factory = new Contract(X.factory, ABIS.factory, wallet);
  const bem = new Contract(await factory.bem(), ABIS.erc20, wallet);
  const fee = await factory.deployFee();
  if ((await bem.balanceOf(deployer)) < fee) throw new Error(`Need ${bemFmt(fee)} BEM for createCPU, have ${bemFmt(await bem.balanceOf(deployer))}`);
  await send(state, 'approve-factory', bem.approve(X.factory, fee));
  const preview = await factory.createCPU.staticCall(CPU_NAME, CPU_SYMBOL, CPU_DESC, 210000, 0);
  const rc = await send(state, 'createCPU', factory.createCPU(CPU_NAME, CPU_SYMBOL, CPU_DESC, 210000, 0));
  const processorNumber = Number(await factory.cpuCount()) - 1;
  const [transistors, circuits] = preview;
  state.processor = { transistors, circuits, processorNumber, createCpuTx: rc.hash };
  saveState(state);
  const t = new Contract(transistors, [
    ...ABIS.transistors,
    'function mintPrice() view returns (uint256)',
    'function protocolFee() view returns (uint256)',
    'function name() view returns (string)',
    'function symbol() view returns (string)',
  ], provider);
  const c = new Contract(circuits, ABIS.circuits, provider);
  const [mintPrice, protocolFee, tapeoutFee] = await Promise.all([t.mintPrice(), t.protocolFee(), c.TAPEOUT_FEE()]);
  let name = '', symbol = '';
  try { name = await t.name(); symbol = await t.symbol(); } catch { name = CPU_NAME; symbol = CPU_SYMBOL; }
  state.fees = {
    mintPrice: mintPrice.toString(), protocolFee: protocolFee.toString(),
    tapeoutFee: tapeoutFee.toString(), openerFee: (await new Contract(X.opener, ABIS.opener, provider).FEE()).toString(),
    processorName: name, processorSymbol: symbol,
  };
  saveState(state);
  log(`  processor #${processorNumber}  transistors ${transistors}  circuits ${circuits}`);
  log(`  name/symbol ${name}/${symbol}  mintPrice ${bemFmt(mintPrice)} BEM  protocolFee ${bemFmt(protocolFee)} BEM  TAPEOUT_FEE ${okb(tapeoutFee)} OKB`);
}

async function stepDeployEscrow(state) {
  const { transistors, circuits, processorNumber } = state.processor;
  const hArt = artifact('HandleRegistry');
  const hFactory = new ContractFactory(hArt.abi, hArt.bytecode.object, wallet);
  const handles = await hFactory.deploy(verifier);
  const hRc = await handles.deploymentTransaction().wait();
  const handlesAddr = await handles.getAddress();
  state.txs.push({ label: 'deploy-HandleRegistry', hash: hRc.hash, gasUsed: hRc.gasUsed.toString(), block: Number(hRc.blockNumber) });
  state.handles = { address: handlesAddr, tx: hRc.hash, deployBlock: Number(hRc.blockNumber), gasUsed: hRc.gasUsed.toString() };
  log(`  HandleRegistry ${handlesAddr}  gas ${hRc.gasUsed}  block ${hRc.blockNumber}  tx ${hRc.hash}`);

  const art = artifact('DealEscrow');
  const factory = new ContractFactory(art.abi, art.bytecode.object, wallet);
  const esc = await factory.deploy(
    transistors, circuits, X.opener, X.registry, processorNumber,
    verifier, feeRecipient, PLATFORM_BPS, SETUP_MARGIN, RELEASE_FEE, handlesAddr,
  );
  const rc = await esc.deploymentTransaction().wait();
  const address = await esc.getAddress();
  state.txs.push({ label: 'deploy-DealEscrow', hash: rc.hash, gasUsed: rc.gasUsed.toString(), block: Number(rc.blockNumber) });
  state.escrow = { address, tx: rc.hash, deployBlock: Number(rc.blockNumber), gasUsed: rc.gasUsed.toString() };
  saveState(state);
  log(`  DealEscrow ${address}  gas ${rc.gasUsed}  block ${rc.blockNumber}  tx ${rc.hash}`);
}

async function stepConfigure(state) {
  const esc = new Contract(state.escrow.address, artifact('DealEscrow').abi, wallet);
  const bemAddr = await new Contract(X.factory, ABIS.factory, provider).bem();
  const bem = new Contract(bemAddr, ABIS.erc20, wallet);
  for (const [label, token] of [['setToken-USDC', X.usdc], ['setToken-USDT', X.usdt], ['setToken-USDT0', X.usdt0]]) {
    await send(state, label, esc.setToken(token, true));
  }
  const t = new Contract(state.processor.transistors, [...ABIS.transistors, 'function mintPrice() view returns (uint256)', 'function protocolFee() view returns (uint256)'], provider);
  const perGate = (await t.mintPrice()) + (await t.protocolFee());
  const need = perGate * BigInt(STOCK);
  if ((await bem.balanceOf(deployer)) < need) throw new Error(`Need ${bemFmt(need)} BEM to stock ${STOCK} NAND, have ${bemFmt(await bem.balanceOf(deployer))}`);
  await send(state, 'bem-to-escrow', bem.transfer(state.escrow.address, need));
  await send(state, 'stockNand', esc.stockNand(bemAddr, STOCK));
  const setup1 = await esc.setupFee(1);
  const setup2 = await esc.setupFee(2);
  const stock = await esc.nandStock();
  state.configure = { stockNand: STOCK, nandStock: stock.toString(), perGate: perGate.toString(), setupFee1: setup1.toString(), setupFee2: setup2.toString() };
  saveState(state);
  log(`  nandStock ${stock}  setupFee(1) ${okb(setup1)} OKB  setupFee(2) ${okb(setup2)} OKB  per gate ${bemFmt(perGate)} BEM`);
}

async function stepWriteConfig(state) {
  const pub = {
    chainId: 196,
    rpc: LIVE_RPC,
    escrow: state.escrow.address,
    handles: state.handles.address,
    processorNumber: state.processor.processorNumber,
    transistors: state.processor.transistors,
    circuits: state.processor.circuits,
    registry: X.registry,
    opener: X.opener,
    bem: X.bem || state.check?.bem,
    verifier,
    feeRecipient,
    owner: deployer,
    deployBlock: state.escrow.deployBlock,
    createCpuTx: state.processor.createCpuTx,
    escrowTx: state.escrow.tx,
    tokens: { USDC: X.usdc, USDT: X.usdt, USDT0: X.usdt0 },
    verifierUrl: process.env.VERIFIER_URL || 'https://VERIFIER_HOST',
    network: 'X Layer',
    dryRun: DRY,
    note: DRY ? 'Dry-run addresses from a local mainnet fork. Not on live X Layer.' : 'X Layer mainnet',
  };
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}deploy.json`, JSON.stringify(pub, null, 2));
  state.configPath = `${OUT}deploy.json`;
  saveState(state);
  log(`  wrote public config ${state.configPath} (no keys)`);
}

async function stepTestCampaign(state) {
  const esc = new Contract(state.escrow.address, artifact('DealEscrow').abi, wallet);
  const stable = new Contract(TEST_TOKEN, ABIS.erc20, wallet);
  const fee = await esc.setupFee(1);
  const now = (await provider.getBlock('latest')).timestamp;
  const terms = {
    kol: '0x0000000000000000000000000000000000000000',
    token: TEST_TOKEN,
    amount: TEST_AMOUNT,
    notBefore: 0,
    postBy: now + 5 * 86400,
    handle: '',
    link: 'adpact.xyz',
    tag: '#AdPact',
    text: '',
    at: [now + 10 * 86400],
    bps: [10000],
  };
  if ((await stable.balanceOf(deployer)) < TEST_AMOUNT) throw new Error(`Not enough ${TEST_SYMBOL} for the test campaign.`);
  await send(state, `approve-${TEST_SYMBOL}`, stable.approve(state.escrow.address, TEST_AMOUNT));
  const rc = await send(state, `createDeal-1${TEST_SYMBOL}`, esc.createDeal(terms, 0, { value: fee }));
  const ev = rc.logs.map((l) => { try { return esc.interface.parseLog(l); } catch { return null; } }).find((p) => p?.name === 'DealCreated');
  const containerBal = await stable.balanceOf(ev.args.container);
  state.testCampaign = {
    dealId: ev.args.dealId.toString(), campaignId: ev.args.campaignId.toString(),
    container: ev.args.container, circuitId: ev.args.circuitId.toString(),
    token: TEST_TOKEN, symbol: TEST_SYMBOL,
    amountInContainer: containerBal.toString(), usdcInContainer: containerBal.toString(), setupFee: fee.toString(),
  };
  saveState(state);
  log(`  deal ${ev.args.dealId} campaign ${ev.args.campaignId} container ${ev.args.container} holds ${usdcFmt(containerBal)} ${TEST_SYMBOL}; setup ${okb(fee)} OKB`);
}

async function stepSite(state) {
  const dist = new URL('../tapekit-bundle', import.meta.url).pathname;
  if (state.site?.container && existsSync(`${dist}/index.html`)) {
    log('  site container already open; uploading bundle into it (fork only).');
    await uploadSite(state, dist);
    return;
  }
  const { transistors, circuits, processorNumber } = state.processor;
  const bemAddr = await new Contract(X.factory, ABIS.factory, provider).bem();
  const bem = new Contract(bemAddr, ABIS.erc20, wallet);
  const t = new Contract(transistors, [...ABIS.transistors, 'function mintPrice() view returns (uint256)', 'function protocolFee() view returns (uint256)'], wallet);
  const c = new Contract(circuits, ABIS.circuits, wallet);
  const opener = new Contract(X.opener, ABIS.opener, wallet);
  const perGate = (await t.mintPrice()) + (await t.protocolFee());
  if ((await bem.balanceOf(deployer)) < perGate) throw new Error(`Need ${bemFmt(perGate)} BEM to mint the site NAND.`);
  if (perGate > 0n) await send(state, 'approve-transistors', bem.approve(transistors, perGate));
  await send(state, 'mint-site-nand', t.mint(NAND_ID, 1, { value: 0 }));
  const tapeFee = await c.TAPEOUT_FEE();
  const tapeRc = await send(state, 'site-tapeout', c.tapeout(NETLIST, 1, 1, { value: tapeFee }));
  const ev = tapeRc.logs.find((l) => l.address.toLowerCase() === circuits.toLowerCase() && l.topics.length === 4);
  const circuitId = BigInt(ev.topics[3]);
  const openFee = await opener.FEE();
  await send(state, 'site-open', opener.open(circuits, circuitId, { value: openFee }));
  const container = await opener.accountOf(circuits, circuitId);
  state.site = {
    circuitId: circuitId.toString(), container,
    name: `${circuitId}.2.${processorNumber}.tape`,
    gateway: `https://${circuitId}-2-${processorNumber}.tapekit.org`,
  };
  saveState(state);
  log(`  site ${state.site.name}  container ${container}  gateway ${state.site.gateway}`);

  if (!existsSync(dist) || !existsSync(`${dist}/index.html`)) {
    log('  no tapekit-bundle/ yet; measuring upload skipped. Run scripts/build-tapekit.mjs after writing config, then re-run --step site.');
    return;
  }
  await uploadSite(state, dist);
}

async function uploadSite(state, dist) {
  const container = state.site.container;
  const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2', json: 'application/json', png: 'image/png', webp: 'image/webp' };
  const walk = (dir) => readdirSync(dir).flatMap((f) => { const p = `${dir}/${f}`; return statSync(p).isDirectory() ? walk(p) : [p]; });
  const files = walk(dist).filter((p) => !p.endsWith('.woff') && !p.endsWith('.map') && !p.endsWith('.bundle-meta.json'));
  const reg = new Contract(X.registry, ABIS.registry, wallet);
  let bytes = 0, gas = 0n;
  for (const p of files) {
    const path = p.slice(dist.length).replace(/\\/g, '/');
    const data = readFileSync(p); bytes += data.length;
    const h = '0x' + createHash('sha256').update(data).digest('hex');
    const type = TYPES[path.split('.').pop()] || 'application/octet-stream';
    const chunks = []; for (let i = 0; i < data.length; i += CHUNK) chunks.push(data.subarray(i, i + CHUNK));
    const r1 = await send(state, `putFile:${path}`, reg.putFile(container, path, type, h, chunks[0] ?? new Uint8Array()));
    gas += r1.gasUsed;
    for (let i = 1; i < chunks.length; i++) {
      const r = await send(state, `append:${path}#${i}`, reg.appendChunk(container, path, i, chunks[i]));
      gas += r.gasUsed;
    }
    const back = Buffer.from((await reg.read(container, path)).slice(2), 'hex');
    if (createHash('sha256').update(back).digest('hex') !== h.slice(2)) throw new Error(`hash mismatch ${path}`);
  }
  const rf = await send(state, 'setFallback', reg.setFallback(container, '/index.html'));
  gas += rf.gasUsed;
  state.site.upload = { files: files.length, bytes, gasUsed: gas.toString() };
  saveState(state);
  log(`  uploaded ${files.length} files, ${bytes} bytes, gas ${gas} (fork only; not TapeKit)`);
}

async function stepVerify(state) {
  // Never pointed at a live explorer for a fork address. Record the exact commands for the go moment.
  const addr = state.escrow.address;
  const args = [
    state.processor.transistors, state.processor.circuits, X.opener, X.registry,
    state.processor.processorNumber, verifier, feeRecipient, PLATFORM_BPS,
    SETUP_MARGIN.toString(), RELEASE_FEE.toString(), state.handles.address,
  ];
  const ctor = artifact('DealEscrow').abi.find((x) => x.type === 'constructor');
  const encoded = new Interface([ctor]).encodeDeploy(args).slice(2);
  const hCtor = artifact('HandleRegistry').abi.find((x) => x.type === 'constructor');
  const hEncoded = new Interface([hCtor]).encodeDeploy([verifier]).slice(2);
  const hAddr = state.handles.address;
  state.verify = {
    skipped: DRY,
    reason: DRY ? 'Dry-run address is not on live X Layer; explorers would reject it.' : 'not run',
    sourcify: `forge verify-contract ${addr} src/DealEscrow.sol:DealEscrow --chain 196 --verifier sourcify --watch --constructor-args ${encoded}`,
    oklink: `forge verify-contract ${addr} src/DealEscrow.sol:DealEscrow --chain 196 --verifier oklink --verifier-url https://www.oklink.com/api/v5/explorer/contract/verify-source-code-plugin/XLAYER --watch --constructor-args ${encoded}`,
    handlesSourcify: `forge verify-contract ${hAddr} src/HandleRegistry.sol:HandleRegistry --chain 196 --verifier sourcify --watch --constructor-args ${hEncoded}`,
    explorer: `https://www.oklink.com/x-layer/address/${addr}`,
    constructorArgsHex: encoded,
    handlesConstructorArgsHex: hEncoded,
  };
  saveState(state);
  log('  verification skipped on the fork (address is not on live chain 196).');
  log('  go-moment Sourcify command is in the state file (constructor args encoded, no keys).');
}

function totalGas(state, pred = () => true) {
  return state.txs.filter(pred).reduce((s, t) => s + BigInt(t.gasUsed), 0n);
}

async function stepReport(state) {
  const fee = await live.getFeeData();
  const livePrice = fee.gasPrice ?? fee.maxFeePerGas ?? 20000001n;
  const conservative = livePrice * 10n; // 10× current mainnet gas price
  const gasAll = totalGas(state);
  const cost = (g, p) => g * p;
  const factory = new Contract(X.factory, ABIS.factory, provider);
  const bemAddr = await factory.bem();
  const t = state.processor ? new Contract(state.processor.transistors, [...ABIS.transistors, 'function mintPrice() view returns (uint256)', 'function protocolFee() view returns (uint256)'], provider) : null;
  const perGate = t ? (await t.mintPrice()) + (await t.protocolFee()) : 0n;
  const deployFee = await factory.deployFee();
  const bemForCpu = deployFee;
  const bemForStock = perGate * BigInt(STOCK);
  const bemForSite = MINIMAL ? 0n : perGate;
  const bemTotal = bemForCpu + bemForStock + bemForSite;
  const quote = await quoteBem(bemTotal);
  const slip = quote.amountIn * 105n / 100n; // +5% slippage on the 1% pool quote
  const openerFee = await new Contract(X.opener, ABIS.opener, provider).FEE();
  const tapeFee = state.fees ? BigInt(state.fees.tapeoutFee) : 1300000000000000n;
  const setup1 = state.configure ? BigInt(state.configure.setupFee1) : 92600000000000000n;
  // Protocol OKB: full launch includes a site tape+open; --minimal is only the 1-slot test campaign setup (tape+open+margin+release reserve).
  const protoOkb = MINIMAL ? setup1 : tapeFee + openerFee + setup1;
  const gasOkbLive = cost(gasAll, livePrice);
  const gasOkbSafe = cost(gasAll, conservative);
  const leftoverRetry = parseEther('0.05');
  const okbNeedLive = protoOkb + gasOkbLive + slip + leftoverRetry;
  const okbNeedSafe = protoOkb + gasOkbSafe + slip + leftoverRetry;
  const [okbLeft, bemLeft, usdcLeft, testLeft] = await Promise.all([
    provider.getBalance(deployer),
    new Contract(bemAddr, ABIS.erc20, provider).balanceOf(deployer),
    new Contract(X.usdc, ABIS.erc20, provider).balanceOf(deployer),
    new Contract(TEST_TOKEN, ABIS.erc20, provider).balanceOf(deployer),
  ]);
  const report = {
    measuredAt: new Date().toISOString(),
    liveBlock: await live.getBlockNumber(),
    liveGasPriceWei: livePrice.toString(),
    conservativeGasPriceWei: conservative.toString(),
    forkRpc: rpc,
    deployer, verifier,
    gasUsedTotal: gasAll.toString(),
    gasCostOkbAtLivePrice: okb(gasOkbLive),
    gasCostOkbAt10xLive: okb(gasOkbSafe),
    protocolOkb: okb(protoOkb),
    protocolOkbBreakdown: MINIMAL
      ? { testCampaignSetupFee1: okb(setup1), siteTapeout: '0 (skipped)', siteOpen: '0 (skipped)' }
      : { siteTapeout: okb(tapeFee), siteOpen: okb(openerFee), testCampaignSetupFee1: okb(setup1) },
    mode: MINIMAL ? 'minimal' : 'full',
    droppedVsFull: MINIMAL
      ? ['TapeKit/DeWEB site container and upload', 'extra NAND for the site', 'NAND stock 50 → 1 (one 1-slot test campaign)', '2 BEM prebuy → exact deployFee + 1 gate']
      : [],
    bem: {
      token: bemAddr, decimals: 8, deployFee: bemFmt(bemForCpu), stock: `${STOCK} × ${bemFmt(perGate)} = ${bemFmt(bemForStock)}`,
      siteNand: bemFmt(bemForSite), total: bemFmt(bemTotal),
    },
    bemBuy: {
      pool: 'Uniswap V3 BEM/WOKB 1%, 0x2ccf8aa17f5df9fb5d51c9de12135a913ff29f7a',
      router: SWAP_ROUTER, quoter: QUOTER,
      wokbQuoted: okb(quote.amountIn), wokbQuotedPlus5pctSlippage: okb(slip),
      wokbActuallySpent: state.steps['swap-bem']?.wokbSpentTotal || state.steps['swap-bem']?.wokbSpent
        ? okb(BigInt(state.steps['swap-bem'].wokbSpentTotal || state.steps['swap-bem'].wokbSpent))
        : null,
    },
    usdc: { testCampaign: TEST_SYMBOL === 'USDC' ? usdcFmt(TEST_AMOUNT) : '0', recommended: TEST_SYMBOL === 'USDC' ? usdcFmt(TEST_AMOUNT) : '0' },
    testStable: { symbol: TEST_SYMBOL, token: TEST_TOKEN, testCampaign: usdcFmt(TEST_AMOUNT), recommended: usdcFmt(TEST_AMOUNT) },
    recommended: {
      okbAtLiveGas: okb(okbNeedLive),
      okbAt10xGas: okb(okbNeedSafe),
      bem: bemFmt(bemTotal),
      usdc: TEST_SYMBOL === 'USDC' ? usdcFmt(TEST_AMOUNT) : '0',
      testStable: `${usdcFmt(TEST_AMOUNT)} ${TEST_SYMBOL}`,
      note: MINIMAL
        ? 'Minimal launch: HandleRegistry + DealEscrow + one TapeOut processor, 1 NAND, one 1-slot 1 USDC test campaign. No TapeKit/DeWEB site. If Chris sends only OKB + USDC, buy BEM on the Uniswap pool (wrap OKB → WOKB, exactOutput, 5% slippage).'
        : 'If Chris sends only OKB + USDC, buy BEM on that Uniswap pool (wrap OKB → WOKB, exactOutput BEM, 5% slippage). If he already has BEM, skip the swap amount.',
    },
    leftoverOnFork: { okb: okb(okbLeft), bem: bemFmt(bemLeft), usdc: usdcFmt(usdcLeft), [TEST_SYMBOL]: usdcFmt(testLeft) },
    escrow: state.escrow, processor: state.processor, site: state.site, testCampaign: state.testCampaign,
  };
  const reportPath = `${OUT}${MINIMAL ? 'dry-run-minimal-report' : 'dry-run-report'}.json`;
  writeFileSync(reportPath, JSON.stringify(report, null, 2));
  log('\n=== funding recommendation (measured) ===');
  log(JSON.stringify(report.recommended, null, 2));
  log(`BEM total ${report.bem.total}  quoted ${report.bemBuy.wokbQuoted} WOKB  +5% ${report.bemBuy.wokbQuotedPlus5pctSlippage}  actual spent ${report.bemBuy.wokbActuallySpent}`);
  log(`protocol OKB ${report.protocolOkb}  gas at live ${report.gasCostOkbAtLivePrice}  gas at 10x ${report.gasCostOkbAt10xLive}`);
  log(`leftover on fork: ${report.leftoverOnFork.okb} OKB, ${report.leftoverOnFork.bem} BEM, ${report.leftoverOnFork.usdc} USDC`);
  log(`report: ${reportPath}`);
  if (MINIMAL) log('mode: minimal (no TapeKit site, 1 NAND, 1-slot test campaign)');
}

async function ensureBem(state, amount) {
  const factory = new Contract(X.factory, ABIS.factory, provider);
  const bem = new Contract(await factory.bem(), ABIS.erc20, wallet);
  const have = await bem.balanceOf(deployer);
  if (have >= amount) return { already: have };
  const { amountIn } = await quoteBem(amount - have);
  const maxIn = amountIn * 105n / 100n;
  const okbBal = await provider.getBalance(deployer);
  if (okbBal < maxIn) {
    throw new Error(`Insufficient OKB to buy ${bemFmt(amount - have)} BEM: swap needs up to ${okb(maxIn)} OKB, deployer has ${okb(okbBal)}. Stopping. No extra spend.`);
  }
  log(`buying ${bemFmt(amount - have)} BEM on Uniswap V3 (quote ${okb(amountIn)} WOKB, max ${okb(maxIn)})`);
  const r = await swapOkbForBem(state, amount - have, maxIn);
  log(`  swapped, spent ${okb(r.spent)} WOKB, BEM now ${bemFmt(await bem.balanceOf(deployer))}`);
  return r;
}

const ORDER = ['check', 'fund-fork', 'buy-bem', 'create-processor', 'deploy-escrow', 'configure', 'write-config', 'test-campaign', 'site', 'verify', 'report'];

async function main() {
  await assertSafeTarget();
  let state = loadState();
  state.deployer = deployer;
  state.verifier = verifier;
  const run = async (name, fn) => {
    if (STEP !== 'all' && STEP !== name) return;
    log(`\n▶ ${name}`);
    await fn(state);
  };
  await run('check', stepCheck);
  if (STEP === 'all' || ['fund-fork', 'buy-bem', 'create-processor', 'deploy-escrow', 'configure', 'test-campaign', 'site'].includes(STEP)) {
    X.bem = X.bem || (await new Contract(X.factory, ABIS.factory, provider).bem());
  }
  if (!DRY) {
    log('\n▶ live-preflight');
    await stepLivePreflight(state);
  }
  if (DRY && (STEP === 'all' || STEP === 'fund-fork')) await run('fund-fork', stepFundFork);
  if (STEP === 'all' || STEP === 'buy-bem') {
    log('\n▶ buy-bem');
    const factory = new Contract(X.factory, ABIS.factory, provider);
    const deployFee = await factory.deployFee();
    // Stock cost is unknown until the processor exists; buy deployFee first, then top up after createCPU.
    // Full --all prebuys 2 BEM (0.1 fee + 50–100 gates + site). --minimal buys only the createCPU fee, then tops up by exactly STOCK gates (default 1), no site NAND.
    const prebuy = MINIMAL ? deployFee : parseUnits('2', 8);
    await ensureBem(state, prebuy);
  }
  await run('create-processor', stepCreateProcessor);
  if (STEP === 'all' && state.processor) {
    // Top up to exact remaining need if the prebuy was short (should not happen at 2 BEM).
    const t = new Contract(state.processor.transistors, [...ABIS.transistors, 'function mintPrice() view returns (uint256)', 'function protocolFee() view returns (uint256)'], provider);
    const gates = BigInt(STOCK + (MINIMAL ? 0 : 1));
    const need = ((await t.mintPrice()) + (await t.protocolFee())) * gates;
    await ensureBem(state, need);
  }
  await run('deploy-escrow', stepDeployEscrow);
  await run('configure', stepConfigure);
  await run('write-config', stepWriteConfig);
  await run('test-campaign', stepTestCampaign);
  if (MINIMAL) log('\n▶ site skipped (--minimal: no TapeKit / DeWEB site)');
  else await run('site', stepSite);
  await run('verify', stepVerify);
  await run('report', stepReport);
  if (STEP !== 'all' && !ORDER.includes(STEP)) throw new Error(`Unknown step ${STEP}. Steps: ${ORDER.join(', ')}`);
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
