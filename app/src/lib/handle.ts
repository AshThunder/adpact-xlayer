/** Challenge-tweet helpers shared by the connect UI. The code itself comes from the registry or verifier. */
export function normalizeHandle(h: string) {
  return String(h || '').trim().replace(/^@/, '').toLowerCase()
}

export const HANDLE_RE = /^[a-z0-9_]{1,15}$/

export function tweetIntent(code: string) {
  const text = `Verifying my AdPact identity: ${code} #AdPact #XLayer`
  return { text, url: `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}` }
}

export function parseTweetUrl(input: string) {
  const s = String(input || '').trim()
  const m = s.match(/status(?:es)?\/(\d{5,25})/) || s.match(/^(\d{5,25})$/)
  if (!m) throw new Error('Paste the X post link or its numeric id.')
  return m[1]
}
