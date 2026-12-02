// Screenshots of the form, apply/approve, dashboard and X Layer screens (demo mode), desktop and mobile.
// Usage: BASE=https://adpact.xyz TAG=live node scripts/shots-new.mjs
import { chromium } from 'playwright-core';
const BASE = process.env.BASE || 'http://localhost:4317';
const OUT = process.env.SHOTS || '/workspace/adpact-shots';
const TAG = process.env.TAG || 'n';
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const report = [];
for (const [vp, sfx] of [[{ width: 1440, height: 900 }, ''], [{ width: 390, height: 844 }, '-mobile']]) {
  const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: sfx ? 2 : 1 });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const go = async (h) => { await p.goto(`${BASE}/#${h}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(500); };
  const shot = async (name, full = true) => {
    await p.waitForTimeout(600);
    const m = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: innerWidth, h1: document.querySelector('h1')?.textContent?.trim().slice(0, 60) }));
    await p.screenshot({ path: `${OUT}/${TAG}-${name}${sfx}.png`, fullPage: full });
    report.push({ name: name + sfx, ...m, overflow: m.sw > m.vw });
  };
  const role = async (r) => { await p.click(`.demo .rb:has-text("${r}")`); await p.waitForTimeout(300); };
  await go('/'); await p.click('.demo .rb:has-text("Reset demo")'); await p.waitForTimeout(500);
  await go('/'); await shot('landing');
  await go('/new'); await shot('form-step1', false);
  await p.click('button:has-text("Next: Budget")'); await shot('form-step2', false);
  await p.click('button:has-text("Next: Timing")'); await p.click('.toggle'); await shot('form-step3', false);
  await p.click('button:has-text("Next: Post rules")'); await p.click('button:has-text("Next: Review")'); await shot('form-rules-error', false);
  await p.fill('#tag', '#AdPact'); await p.click('button:has-text("Next: Review")'); await shot('form-review');
  await go('/new'); await p.click('button:has-text("Describe it instead")'); await shot('describe', false);
  await p.fill('#say', '$600 for 3 creators over 2 months, paid in stages, must contain #AdPact and web3.okx.com/xlayer');
  await p.click('button:has-text("Fill the form")'); await p.waitForSelector('.prefill', { timeout: 15000 }).catch(() => errs.push('no prefill'));
  report.push({ name: 'describe-source' + sfx, src: await p.locator('.prefill .src').textContent().catch(() => '?') });
  await shot('describe-prefilled');
  await go('/deals'); await shot('market');
  await go('/campaign/2'); await shot('campaign-project');
  await role('Creator'); await go('/campaign/2/apply'); await shot('apply', false);
  await p.fill('#ah', 'devbrief'); await p.fill('#ap', 'Weekly X Layer build notes for 9k developers.');
  await p.click('button:has-text("Apply for a slot")'); await p.waitForTimeout(600); await shot('applied', false);
  await go('/dashboard'); await shot('dash-creator');
  await role('Project'); await go('/campaign/2');
  await p.locator('.app:has-text("@devbrief") button:has-text("Approve")').click(); await p.waitForTimeout(600);
  await shot('approved');
  await p.locator('.app:has-text("@zk_tomi") button:has-text("Decline")').click(); await p.waitForTimeout(600);
  await go('/dashboard'); await shot('dash-advertiser');
  await role('Creator'); await go('/dashboard'); await shot('dash-creator-approved');
  await go('/xlayer'); await shot('xlayer');
  report.push({ errs: errs.slice(0, 6), vp: sfx || 'desktop' });
  await ctx.close();
}
await b.close();
console.log(JSON.stringify(report, null, 1));
