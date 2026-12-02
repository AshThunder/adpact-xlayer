import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Wallet, verifyTypedData } from 'ethers';
import { challengeCode, tweetIntent, normalizeHandle, codeInText } from '../src/challenge.js';
import { checkChallenge } from '../src/x.js';
import { attestHandle } from '../src/attest.js';
import { DOMAIN } from '../src/chain.js';
import { makeServer } from '../src/server.js';

const REG = '0x1613beB3B2C4f22Ee086B2b38C1476A3cE7f78E8';
const WALLET = '0x90F79bf6EB2c4f870365E785982E1f101E93b906';
const POST_ID = '2127681003841810652';
const signer = Wallet.createRandom();
const code = challengeCode(WALLET, 'devbrief', REG, 196);
const TYPES = { HandleAttestation: [
  { name: 'wallet', type: 'address' }, { name: 'handle', type: 'string' }, { name: 'postId', type: 'uint64' }, { name: 'checkedAt', type: 'uint64' },
] };
const domain = { ...DOMAIN, chainId: 196n, verifyingContract: REG };

function ctx() {
  const provider = { getBlock: async () => ({ timestamp: 1_800_000_000 }), getNetwork: async () => ({ chainId: 196n }) };
  const handles = { getAddress: async () => REG, runner: { provider }, ownerOfHandle: async () => '0x' + '0'.repeat(40) };
  return { handles, provider, signer, cfg: { escrow: REG, rpc: 'http://127.0.0.1:8546' } };
}

function xStub({ live = true, author = 'devbrief', text = `Verifying my AdPact identity: ${code} #AdPact #XLayer` } = {}) {
  return async (url) => {
    const ok = (body) => ({ status: 200, ok: true, json: async () => body });
    if (!live) return { status: 404, ok: false, json: async () => ({}) };
    if (String(url).includes('syndication')) return ok({ id_str: POST_ID, user: { screen_name: author }, text, entities: { urls: [], user_mentions: [], hashtags: [{ text: 'AdPact' }] } });
    return ok({ tweet: { id: POST_ID, author: { screen_name: author }, text, raw_text: { facets: [{ type: 'hashtag', original: 'AdPact' }] } } });
  };
}

test('challenge code is ADPACT- plus 8 uppercase hex and is bound to wallet, handle, registry and chain', () => {
  assert.match(code, /^ADPACT-[0-9A-F]{8}$/);
  assert.equal(normalizeHandle('@DevBrief'), 'devbrief');
  assert.notEqual(code, challengeCode(WALLET, 'other', REG, 196));
  assert.notEqual(code, challengeCode('0x1111111111111111111111111111111111111111', 'devbrief', REG, 196));
  assert.notEqual(code, challengeCode(WALLET, 'devbrief', '0x1111111111111111111111111111111111111111', 196));
  assert.notEqual(code, challengeCode(WALLET, 'devbrief', REG, 1));
  assert.equal(challengeCode(WALLET, '@DevBrief', REG, 196), code);
  assert.ok(tweetIntent(code).url.includes(encodeURIComponent(code)));
  assert.ok(codeInText(`hello ${code.toLowerCase()} world`, code));
  assert.ok(!codeInText('no code here', code));
});

test('checkChallenge requires both sources to agree on author and code', async () => {
  assert.equal((await checkChallenge(POST_ID, 'devbrief', code, xStub())).outcome, 'pass');
  assert.equal((await checkChallenge(POST_ID, 'devbrief', code, xStub({ author: 'squatter' }))).outcome, 'fail');
  assert.equal((await checkChallenge(POST_ID, 'devbrief', code, xStub({ text: 'no challenge here' }))).outcome, 'fail');
  assert.equal((await checkChallenge(POST_ID, 'devbrief', code, xStub({ live: false }))).outcome, 'fail');
});

test('attestHandle signs a HandleAttestation when the tweet checks out', async () => {
  const r = await attestHandle(ctx(), { wallet: WALLET, handle: '@DevBrief', post: `https://x.com/devbrief/status/${POST_ID}` }, xStub());
  assert.equal(r.verdict, 'handle-ok');
  assert.equal(r.code, code);
  const rec = verifyTypedData(domain, TYPES, { wallet: WALLET, handle: 'devbrief', postId: BigInt(POST_ID), checkedAt: 1_800_000_000 }, r.signature);
  assert.equal(rec, signer.address);
  const bad = await attestHandle(ctx(), { wallet: WALLET, handle: 'devbrief', post: POST_ID }, xStub({ author: 'someone' }));
  assert.equal(bad.verdict, 'none');
  assert.ok(!bad.signature);
});

test('HTTP /challenge and /attest?kind=handle', async () => {
  const server = makeServer(ctx(), { attestRate: 50, fetchImpl: xStub() });
  await new Promise((r) => server.listen(0, r));
  const { port } = server.address();
  try {
    const ch = await (await fetch(`http://127.0.0.1:${port}/challenge?wallet=${WALLET}&handle=devbrief`)).json();
    assert.equal(ch.code, code);
    assert.ok(ch.tweet.url.includes('twitter.com/intent/tweet'));
    const ok = await (await fetch(`http://127.0.0.1:${port}/attest?kind=handle&wallet=${WALLET}&handle=devbrief&post=${POST_ID}`)).json();
    assert.equal(ok.verdict, 'handle-ok');
    assert.ok(ok.signature);
  } finally { server.close(); }
});
