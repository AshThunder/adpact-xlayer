// Screenshots of the built app (demo mode) for visual review. Usage: BASE=http://localhost:4317 node scripts/shots.mjs
import { chromium } from 'playwright-core';
const BASE = process.env.BASE || 'http://localhost:4317';
const OUT = process.env.SHOTS || '/workspace/adpact-shots';
const TAG = process.env.TAG || 'a';
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const report = [];
async function shot(page, name, full = true) {
  await page.waitForTimeout(700);
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: innerWidth, h1: document.querySelector('h1')?.textContent?.trim().slice(0, 70) }));
  await page.screenshot({ path: `${OUT}/${TAG}-${name}.png`, fullPage: full });
  report.push({ name, ...m, overflow: m.sw > m.vw });
}
for (const [vp, sfx] of [[{ width: 1440, height: 900 }, ''], [{ width: 390, height: 844 }, '-mobile']]) {
  const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: sfx ? 2 : 1 });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const go = async (h) => { await p.goto(`${BASE}/#${h}`, { waitUntil: 'networkidle' }); };
  await go('/'); await shot(p, 'landing' + sfx);
  if (!sfx) await shot(p, 'landing-top', false);
  await go('/about'); await shot(p, 'about' + sfx);
  await go('/deals'); await shot(p, 'market' + sfx);
  await go('/campaign/1'); await shot(p, 'campaign' + sfx);
  await go('/new'); await p.click('button:has-text("Describe it instead")');
  await p.fill('textarea, input[name=campaign], .composer .inp', '$600 for 3 creators over 2 months, paid in stages, must contain #AdPact and web3.okx.com/xlayer');
  await p.keyboard.press('Enter');
  await p.waitForSelector('.prefill', { timeout: 15000 }).catch(() => errs.push('no draft'));
  await shot(p, 'new' + sfx);
  if (!sfx) {
    await go('/creator'); await p.getByRole('button', { name: 'Creator' }).first().click(); await shot(p, 'inbox');
    await go('/c/2'); await shot(p, 'claim');
    await go('/d/1'); await shot(p, 'deal');
    await go('/r/1'); await shot(p, 'receipt');
  } else {
    await go('/'); await p.click('.menu-btn'); await shot(p, 'menu-mobile', false);
  }
  report.push({ vp: vp.width, errors: errs });
  await ctx.close();
}
await b.close();
console.log(JSON.stringify(report, null, 1));
