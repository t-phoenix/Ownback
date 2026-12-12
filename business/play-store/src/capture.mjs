// node capture.mjs -> screens/<name>.png: the real app screens from app.ownback.tech/shots (demo data), frame removed.
// Phone: 390x844 @3x. Tablet: same screens laid out at 800x1280 @2x (the native app stretches to the tablet width).
import { chromium } from '/Users/abhinilagarwal/Desktop/Ownback/frontend/node_modules/playwright/index.mjs';
const DIR = new URL('./screens/', import.meta.url).pathname;
const BASE = process.env.SHOTS_URL || 'https://app.ownback.tech';
const screens = (process.argv[2] || 'signin,home,type-it,confirm,jars,buy-review,buy-done,holdings,receipts').split(',');
const sizes = [['phone', 390, 844, 3], ['tablet', 800, 1280, 2]];
const b = await chromium.launch({ channel: 'chrome' });
for (const [kind, w, h, dsf] of sizes) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, colorScheme: 'light' });
  for (const s of screens) {
    await p.goto(`${BASE}/shots/${s}`, { waitUntil: 'networkidle' });
    await p.waitForSelector('[data-shot-ready="1"]', { timeout: 60000 });
    await p.addStyleTag({ content: `.shots-stage{padding:0!important;background:none!important} .shots-caption,.shots-notch{display:none!important}
      .shots-phone{width:${w}px!important;height:${h}px!important;border:0!important;border-radius:0!important;box-shadow:none!important}` });
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(800);
    await p.locator(`[data-shot="${s}"]`).screenshot({ path: `${DIR}${kind}-${s}.png` });
    console.log('ok', kind, s);
  }
  await p.close();
}
await b.close();
