# Put AdPact (X Layer) on adpact.xyz

Today `adpact.xyz` serves the GenLayer AdPact from the Vercel project that deploys `AshThunder/adpact`. These steps move the domain to this repo without deleting the GenLayer app. Do them in the Vercel dashboard while signed in as the owner of the current AdPact project. Nothing here touches Name.com: the nameservers are already `ns1.vercel-dns.com` / `ns2.vercel-dns.com`.

## 1. Create the new project (about 3 minutes)

1. Open https://vercel.com/new and choose the same team that owns the current `adpact` project (so the domain moves inside one team with no extra verification).
2. Import Git Repository: `AshThunder/adpact-xlayer`. Project name: `adpact-xlayer`.
3. Framework preset: Other. Leave build settings empty. `vercel.json` sets them: `cd app && npm ci && VITE_DEMO=1 npm run build`, output `app/dist`.
4. Environment variables (Production and Preview):
   - `GEMINI_API_KEY`: your Gemini key, for the campaign chat. Without it the chat uses the built-in parser.
   - `GEMINI_MODEL` (optional): defaults to `gemini-3.5-flash-lite`.
5. Deploy. Open `https://adpact-xlayer.vercel.app` and check:
   - the AdPact header shows `X Layer · demo`, not a GenLayer network picker;
   - `#/new` drafts a campaign; `#/c/2` shows a claim page; `#/about` loads.

## 2. Move the domain (about 2 minutes, a few seconds of switch-over)

1. Old project `adpact` → Settings → Domains → `adpact.xyz` → Remove. Do the same for `www.adpact.xyz` if it is listed. Keep `adpact.vercel.app`: the GenLayer app stays reachable there.
2. New project `adpact-xlayer` → Settings → Domains → Add `adpact.xyz`. Accept the suggestion to add `www.adpact.xyz` and redirect it to `adpact.xyz` (308).
3. Wait for both to show Valid Configuration. If Vercel asks for a TXT record (only when the domain sits in another team), add it under the account's Domains → `adpact.xyz` → DNS records, since DNS is hosted at Vercel.

## 3. Check

```sh
curl -sI https://adpact.xyz | grep -i -E "^(HTTP|server|x-vercel-id)"
curl -s https://adpact.xyz | grep -o "<title>[^<]*"   # AdPact: pay creators for posts that stay up
curl -sI https://adpact.xyz/og.png | head -1           # 200, the share image
```

Open https://adpact.xyz in a private window. The footer says "Settled on X Layer, one TapeOut container per deal".

## Roll back

Remove `adpact.xyz` from `adpact-xlayer` and add it back to `adpact`. DNS does not change, so it takes effect in seconds.

## Optional after the move

- In the old `adpact` project, nothing else is needed. Its Git connection to `AshThunder/adpact` stays as is.
- `nailpost.vercel.app` can redirect to `https://adpact.xyz` by adding `"redirects": [{ "source": "/(.*)", "destination": "https://adpact.xyz/$1", "permanent": true }]` to the Nailpost repo's `vercel.json`. Ask first; it is a change to that project.
