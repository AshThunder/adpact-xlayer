// WCAG contrast audit of rendered text (computed colours vs nearest opaque background). Usage: BASE=... node scripts/contrast.mjs
import { chromium } from 'playwright-core';
const BASE = process.env.BASE || 'http://localhost:4317';
const routes = ['/', '/about', '/deals', '/new', '/campaign/2', '/c/2', '/d/4', '/r/1', '/creator', '/dashboard', '/xlayer'];
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
let fails = 0, checked = 0, min = 99;
for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  const p = await b.newPage({ viewport: vp });
  for (const r of routes) {
    await p.goto(`${BASE}/#${r}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(400);
    if (r === '/new') { await p.click('button:has-text("Describe it instead")'); await p.fill('#say', '$600 for 3 creators over 2 months, paid in stages, must contain #AdPact'); await p.keyboard.press('Enter'); await p.waitForSelector('.prefill'); }
    const res = await p.evaluate(() => {
      const parse = (c) => { const m = c.match(/[\d.]+/g); return m ? m.map(Number) : [0, 0, 0, 0]; };
      const lum = ([r, g, b]) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if ((c[3] ?? 1) > 0.9) return c; } return [255, 255, 255, 1]; };
      const out = []; let n = 0, mn = 99;
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const seen = new Set();
      while (walker.nextNode()) {
        const t = walker.currentNode; if (!t.textContent.trim()) continue;
        const el = t.parentElement; if (seen.has(el)) continue; seen.add(el);
        const cs = getComputedStyle(el); const rect = el.getBoundingClientRect();
        if (cs.visibility === 'hidden' || cs.display === 'none' || rect.width === 0 || el.closest('.sr,[aria-hidden=true]') || el.closest('[hidden]')) continue;
        const fg = parse(cs.color); let op = 1; for (let e = el; e; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
        if (op < 0.6) continue; // disabled controls
        const bg = bgOf(el); const a = lum(fg), c = lum(bg);
        const ratio = (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05);
        const size = parseFloat(cs.fontSize), bold = Number(cs.fontWeight) >= 700;
        const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5; n++; mn = Math.min(mn, ratio);
        if (ratio < need) out.push(`${ratio.toFixed(2)}<${need} "${t.textContent.trim().slice(0, 40)}" ${cs.color} on rgb(${bg.slice(0, 3)})`);
      }
      return { n, mn, out };
    });
    checked += res.n; min = Math.min(min, res.mn); fails += res.out.length;
    if (res.out.length) console.log(vp.width, r, res.out);
  }
  await p.close();
}
await b.close();
console.log(JSON.stringify({ checked, fails, min: Number(min.toFixed(2)) }));
