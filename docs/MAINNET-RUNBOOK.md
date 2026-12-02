# AdPact mainnet runbook

Prep only until Chris explicitly says go. This document is not permission to send a transaction, deploy the verifier, upload to TapeKit, or submit a form.

**Chain:** X Layer mainnet, id 196, gas token OKB.  
**RPC:** `https://rpc.xlayer.tech` (or `https://xlayerrpc.okx.com`).  
**Script:** `scripts/launch-mainnet.mjs`. Default is a dry run on a local anvil fork. It refuses a live send unless `CONFIRM_MAINNET=YES`, and even then the current script still stops. Unset that flag until go.

Measured figures below come from a fresh mainnet fork at live block **77,431,535–77,431,678** on 2 December 2026, around 09:40 WAT (Africa/Lagos), gas price **20,000,001 wei (0.02 gwei)**. Full JSON: `docs/MAINNET-DRY-RUN.json`.

## Addresses (public)

| Role | Address |
| --- | --- |
| Deployer EOA (plain, no code on live) | `0x08e6e275803793ddF64e47206e1BcBF4a3995773` |
| Verifier signer (public only; key is not this address) | `0xD5127029161b534A0c177b139238f11959f0baCa` |
| Fee recipient (current default = deployer; change with `FEE_RECIPIENT` before go if you want a different treasury) | `0x08e6e275803793ddF64e47206e1BcBF4a3995773` |

Private keys are only in `~/.adpact/deployer.env`, `~/.adpact/verifier.env`, and `~/.adpact/verifier.key` (directories mode 700, files mode 600). They were never printed or committed. Do not reuse `.fork/verifier.key`.

Known TapeOut system contracts (already live):

- Factory `0x1f09DAeFA827f02CBb40967cc91b259763760761`
- Opener `0x536adD8F30f03b69f6fbF29d425A816A0dC50106`
- SiteRegistry `0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6`
- USDC `0x74b7F16337b8972027F6196A17a631aC6dE26d22`
- BEM `0x60e62Efa9405d6873C5deaBD4E6CC91c25363952` (8 decimals)

## What to fund the deployer with

The earlier sketch of **0.2 OKB + 0.3 BEM + 1 USDC is not enough.** 0.3 BEM only covers the 0.1 deploy fee, 19 NAND gates and the site gate. We stock **50** gates (plus one for the site). Protocol OKB alone is already 0.1739 (site open 0.08 + test campaign setup 0.0926 + tape-outs).

### Recommended send

**0.50 OKB + 1.00 USDC** to `0x08e6e275803793ddF64e47206e1BcBF4a3995773`, then buy **0.61 BEM** on Uniswap from that OKB.

Or, if BEM is already in hand: **0.45 OKB + 0.61 BEM + 1.00 USDC**.

0.50 OKB covers protocol fees, the BEM buy, a 200M-gas site upload at **1 gwei** (a ~50× spike over today's 0.02 gwei), and a 0.05 OKB retry buffer. Today's live gas would need only ~0.29 OKB including the BEM buy; 0.50 is the safety margin.

### BEM (measured)

| Item | BEM |
| --- | --- |
| Factory `deployFee()` for `createCPU` | **0.10** (exact, `10000000` at 8 decimals) |
| NAND stock, 50 gates × `protocolFee()` **0.01** (`mintPrice()` is 0) | **0.50** |
| One extra NAND for the TapeKit site container | **0.01** |
| **Total** | **0.61** |

For a 100-gate stock instead: **1.11 BEM**.

### Cheapest way to buy BEM

The tightest liquid path on X Layer is the official **Uniswap V3 BEM/WOKB 1% pool** `0x2ccf8aa17f5df9fb5d51c9de12135a913ff29f7a` (factory `0x4B2ab38DBF28D31D467aA8993f6c2585981D6804`, router `0x4f0c28f5926afda16bf2506d5d9e57ea190f9bca`, WOKB `0xe538905cf8410324e03A5A23C1c177a474D59b2b`). OKX DEX routes to the same pool.

On the fork, `QuoterV2` (`0xd1b797d92d87b688193a2b976efc8d577d204343`) `quoteExactOutputSingle` for **0.61 BEM** returned **0.058540681772528966 WOKB**. With 5% slippage: **0.061467715861155414 OKB**. A real `exactOutputSingle` on the same pool bought 2.0 BEM for 0.19175415950324505 WOKB (used as a pre-buy during the dry run; the 0.61 quote is the one to use). Re-quote at go; BEM moves.

### OKB (measured)

Protocol fees, fixed by the live TapeOut contracts and the escrow constructor (`setupMargin` 0.01, `releaseFee` 0.0013):

| Item | OKB |
| --- | --- |
| Site `TAPEOUT_FEE` | 0.0013 |
| Site opener `FEE` | 0.08 |
| Test campaign `setupFee(1)` (tape-out + open + 0.01 margin + 0.0013 reserved for the later container `execute`) | 0.0926 |
| **Protocol total** | **0.1739** |

Variable gas, **217,995,053** gas all-in (including the 28-file, 907,501-byte site upload at 209,602,851 gas):

| Gas price | Variable OKB |
| --- | --- |
| Live 0.02 gwei (20,000,001 wei, measured) | 0.004359901277995053 |
| 10× live (0.2 gwei) | 0.04359901277995053 |
| 1 gwei (safety cap used in the 0.50 recommendation) | 0.217995053 |
| 20 gwei (Ethereum-like spike; unlikely on X Layer) | 4.35990106 |

Largest single deploys (gas units, from the 2 Dec 2026 re-run after HandleRegistry): DealEscrow **5,520,419**; HandleRegistry **1,047,406**; test `createDeal` **909,764**; `createCPU` **731,301**; `stockNand(50)` **205,578**. Swap + wrapping around **234,000**. DealEscrow runtime bytecode is **24,541 bytes** (35 bytes under the EIP-170 24,576 limit, `optimizer_runs = 1`, `via_ir`). HandleRegistry is 4,287 bytes. Apply and claim are gated on `handles.linked`.

### USDC (measured)

**1.00 USDC** for the live test campaign. On the fork, `createDeal` locked 1.00 USDC in a new container (`setupFee` 0.0926 OKB paid on top). A second timeout-refund demo would need another 1 USDC; not required for the first go.

## Dry-run result (fork only, no mainnet send)

Command: `RPC_URL=http://127.0.0.1:8547 node scripts/launch-mainnet.mjs --dry-run --all`, then `--step site` after building `tapekit-bundle/`. The deployer was funded on the fork (`anvil_setBalance` 5 OKB, storage-deal 2 USDC) and bought BEM on the real Uniswap pool. Transactions were signed with the real deployer key.

- Re-run on 2 Dec 2026 after adding HandleRegistry (same fork, `--step deploy-escrow` onward; the site upload was not repeated — keep the earlier 28-file / 907,501-byte / 209,602,851-gas figure).
- Processor on this re-run: transistors `0xDDa29d321B930cc8Cf278A800E52a862fD496e90`, circuits `0x9B16D890Db307403a432cB5357C57B70A886a6c5`, number **471 on this fork** (live `cpuCount` will have moved by go; do not hard-code it).
- HandleRegistry `0xC61e037cbeED02Df10b6e7037b69fC6209F07C3B` (gas 1,047,406). DealEscrow `0x3831D500B81aCBa047A8F191C0FCfA2e322F8d13` at fork block 77,431,618 (gas 5,520,419). Runtime **24,541 / 24,576 bytes**. `nandStock()` = 50, `setupFee(1)` = 0.0926 OKB, `platformBps` = 250, EIP-712 domain **("AdPact", "1")** on both contracts (`verifyingContract` for handle attestations is the registry).
- Tokens allowed: USDC, USDT, USDT0.
- Test campaign: deal 1, campaign 1, container `0x02558bc85169af41423766a974139aA5907E10c6` held **1.0 USDC**.
- Site container opened on the earlier dry run: `2.2.470.tape` (fork-only name). Upload of 28 files / 907,501 bytes succeeded and each file hashed on read-back. Do not upload a dry-run bundle.
- OKLink / Sourcify verification was skipped (fork address is not on live chain 196). The exact `forge verify-contract` commands for DealEscrow and HandleRegistry, with constructor args encoded, are in `.mainnet/dry-run.json` under `verify` (no keys).
- Leftover on the fork after the re-run (no second site upload): 4.833 OKB, 1.4 BEM, 2.0 USDC.

These fork addresses are **not** live. Do not put them in a TapeKit upload or a production verifier.

## Verifier hosting

**Choice: Fly, on Chris's paid account (org "Michris Jb"), not deployed.** Render free is the wrong host for this service.

The app's attest fetch aborts after **20 seconds** (`AbortSignal.timeout(20000)` in `app/src/lib/chain.ts`). Each source read in the verifier can take up to 12 seconds. A Render free cold start (often 30–60 seconds) would regularly miss that window. The paste-proof tab still works, but the in-app path would look broken. Fly cold starts are shorter, and we can keep a machine warm.

Prepared, not applied:

- `verifier/fly.toml` — app name `adpact-verifier`, `min_machines_running = 1`, `auto_stop_machines = "off"`, health check `/health`. Do not `fly deploy` until go (this will bill the paid account).
- `verifier/render.yaml` stays as a fallback only.
- Secrets to set at go, never in git: `VERIFIER_KEY` from `~/.adpact/verifier.key` (or `VERIFIER_KEY_FILE`), `ESCROW` (live address), `HANDLES` (live HandleRegistry address), `RPC_URL=https://rpc.xlayer.tech`.
- After deploy: `GET /health` must return the verifier address, the escrow, and a chain time, and never a key. `GET /attest` must send CORS for `https://*.tapekit.org` and not for a random origin.

## TapeKit bundle (do not upload)

The upload path is ready; nothing was pushed to TapeKit or SiteRegistry on mainnet.

1. After the live deploy, write public addresses to `.mainnet/deploy.json` (the launch script's `write-config` step does this).
2. Host the verifier and set `VERIFIER_URL`.
3. Build:

```sh
DEPLOY_JSON=.mainnet/deploy.json VERIFIER_URL=https://<fly-app>.fly.dev node scripts/build-tapekit.mjs
```

`VITE_DEMO=0` is required. The Vite alias in `app/vite.config.ts` must list `@/demo/deploy.json` **before** `@`, or the bundle silently ships the demo addresses. A fork build was checked: the live escrow is in the JS, the demo escrow is not.

4. The output is `tapekit-bundle/` (gitignored). A template of the public fields is `scripts/tapekit-deploy.template.json`.
5. On go, from the funded deployer (plain EOA): mint one NAND on the AdPact processor, `tapeout` netlist `0x00000002000002`, `open` the container (0.0813 OKB), then `putFile` / `appendChunk` each file (24,000-byte chunks, sha256 of the full file; skip leftover `.woff`, keep `.woff2`), then `setFallback(container, "/index.html")`, then read each file back. `scripts/launch-mainnet.mjs --step site` is that sequence; only run it live after go.
6. Record `<circuitId>.2.<processor>.tape` and `https://<circuitId>-2-<processor>.tapekit.org`.

Measured upload on the fork: 28 files, 907,501 bytes, **209,602,851 gas** (~0.0042 OKB at today's price, ~0.21 OKB at 1 gwei). A dry-run `tapekit-bundle/` may exist on the box with **fork** addresses — do not upload it.

## Go checklist (in order)

Do not start until the deployer is funded and Chris has said go.

1. Re-check `cast code 0x08e6e275803793ddF64e47206e1BcBF4a3995773 --rpc-url https://rpc.xlayer.tech` is `0x`.
2. Re-check live balances: OKB, BEM, USDC. Re-quote 0.61 BEM. Buy BEM if needed (wrap OKB → WOKB, `exactOutputSingle` on the pool above, 5% slippage).
3. Confirm `FEE_RECIPIENT` (default is the deployer).
4. Start a fresh local fork and run `RPC_URL=http://127.0.0.1:8547 node scripts/launch-mainnet.mjs --dry-run --all` once more if the contract or compiler flags changed.
5. Live launch, one step at a time (`--step`, not `--all`), against `https://rpc.xlayer.tech`, only after the script's live guard is lifted by Chris's go:
   - `buy-bem` (skip if BEM is already there)
   - `create-processor` — record `processorNumber = cpuCount() - 1`, transistors, circuits
   - `deploy-escrow` — deploys HandleRegistry first, then DealEscrow with that address. Record both addresses and the escrow deploy block. Confirm DealEscrow bytecode stays under 24,576 bytes.
   - `configure` — `setToken` USDC/USDT/USDT0, transfer 0.50 BEM, `stockNand(bem, 50)`, confirm `setupFee(1)` is 0.0926 and `nandStock()` is 50
   - `write-config` — public `.mainnet/deploy.json` only (includes `handles`)
6. Verify DealEscrow and HandleRegistry on Sourcify (no API key): the commands are in the state file. If that works, also OKLink (`--verifier oklink --verifier-url https://www.oklink.com/api/v5/explorer/contract/verify-source-code-plugin/XLAYER`) when an OKLink API key is available. Wait about a minute after deploy before verifying.
7. Deploy the verifier on Fly: `cd verifier && fly launch --no-deploy` if the app is not already created, `fly secrets set VERIFIER_KEY=… RPC_URL=https://rpc.xlayer.tech ESCROW=0x… HANDLES=0x…`, then `fly deploy`. Check `/health` and CORS as above. Pipe the key from the file; do not print it.
8. Build the TapeKit bundle (step 3 in the previous section) and upload from the deployer. Confirm `https://<id>-2-<processor>.tapekit.org/` and `/index.html` load, JS/CSS/fonts/favicon 200, `#/new`, `#/deals`, `#/dashboard`, `#/xlayer`.
9. Run the live 1 USDC test campaign below.
10. Only after the test campaign pays out (or refunds) cleanly, consider pointing `adpact.xyz` at a non-demo build. The public site stays a labelled demo until that separate decision.

## Live test-campaign plan (1 USDC)

Use the real deployer as the advertiser and a second plain EOA as the creator. Prefer a short posting window and a near payout date so you are not waiting days (for example: post within 1 day, keep up 2 days, single 100% payout). Do not use the 30/70 split for this first check unless you want a second recheck.

1. From the project wallet, create a 1 USDC campaign (one open slot) on the TapeKit site or via `createDeal`. Confirm the container's USDC balance is 1.00 and the circuit name is `<n>.2.<processor>.tape`.
2. From the creator wallet, verify the X handle first (the app shows an `ADPACT-<hex>` code; the creator posts it publicly, then confirms in AdPact — no X OAuth). Then apply on the campaign page (or use the share link). Approve if you used apply.
3. Creator posts a real public X post that meets the terms, pastes the link, and submits. If the TapeKit gateway blocks the verifier fetch, use "Open verifier" and paste the proof.
4. After the payout date, recheck and claim. Confirm: creator received 0.975 USDC, fee recipient received 0.025 USDC, container is empty, `/receipt.json` is readable at `https://<dealCircuit>-2-<processor>.tapekit.org/receipt.json`.
5. Optional second 1 USDC slot: leave it unclaimed and run `refundTimeout` after the deadline; the 1 USDC should return to the project with no fee.

## Rollback

- **Before anyone is paid:** `pause()` on DealEscrow stops new creates, claims, applies, approvals and submissions. `refundTimeout` and `refundOnFail` still work while paused, so open deals can be unwound.
- **Wrong verifier key in the constructor:** do not try to "fix" it in place. Deploy a new escrow with the right key, leave the old one paused, and point the app and verifier at the new address. Already-funded deals on the old escrow must be refunded or run to completion there.
- **Verifier host down:** the paste-proof path still settles if the operator can reach `/attest?format=html`. Bring Fly back up; do not rotate the signing key (it is baked into the escrow).
- **Bad TapeKit upload:** `putFile` again over the same paths (hashes are checked on read-back). The on-chain files are the source of truth; wait out gateway caches.
- **`createCPU` revert:** it is not payable — pay the 0.1 BEM with `approve`. Mint price argument must stay `0`. `ERC1155InvalidReceiver` means the deployer has contract code; stop and use a plain EOA.
- **Do not** call `withdrawOkb` in a way that drains `reservedOkb`. That reserve pays the container `execute` fee on payout and refund.

## After go, leave running

- The Fly verifier (and its secret).
- The deployer / owner key, offline, still a plain EOA.
- This runbook and `docs/MAINNET-DRY-RUN.json` as the measured baseline.
