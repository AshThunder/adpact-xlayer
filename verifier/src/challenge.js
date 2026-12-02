// Deterministic ADPACT-<hex> challenge. Must match HandleRegistry.handleChallenge.
import { AbiCoder, keccak256, toUtf8Bytes } from 'ethers';

export function normalizeHandle(h) {
  return String(h || '').trim().replace(/^@/, '').toLowerCase();
}

export function challengeCode(wallet, handle, registry, chainId) {
  const h = keccak256(toUtf8Bytes(normalizeHandle(handle)));
  const d = keccak256(AbiCoder.defaultAbiCoder().encode(
    ['address', 'bytes32', 'address', 'uint256'],
    [wallet, h, registry, chainId],
  ));
  return 'ADPACT-' + d.slice(2, 10).toUpperCase();
}

export function tweetIntent(code) {
  const text = `Verifying my AdPact identity: ${code} #AdPact #XLayer`;
  return { text, url: `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}` };
}

export function codeInText(text, code) {
  return String(text || '').toUpperCase().includes(String(code).toUpperCase());
}
