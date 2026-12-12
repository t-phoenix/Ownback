// node render.mjs -> business/play-store/*.png (Play listing) and mobile/assets/*.png (app icons). Uses your installed Chrome.
// Screens come from capture.mjs (run it first if the app's screens changed).
import { chromium } from '/Users/abhinilagarwal/Desktop/Ownback/frontend/node_modules/playwright/index.mjs';
const SRC = new URL('.', import.meta.url).pathname;
const OUT = new URL('../', import.meta.url).pathname;
const APP = new URL('../../../mobile/assets/', import.meta.url).pathname;
const N = 6; // screenshots per device, order in render.html

// [mode, css width, css height, scale, output path, transparent?]
const jobs = [
  ['play-icon', 512, 512, 1, `${OUT}icon-512.png`],
  ['feature', 1024, 500, 1, `${OUT}feature-graphic-1024x500.png`],
  ...Array.from({ length: N }, (_, i) => [`phone:${i}`, 1080, 1920, 1, `${OUT}phone/phone-${i + 1}.png`]),
  ...Array.from({ length: N }, (_, i) => [`tablet:${i}`, 1080, 1920, 1, `${OUT}tablet-7in/tablet7-${i + 1}.png`]),
  ...Array.from({ length: N }, (_, i) => [`tablet:${i}`, 1080, 1920, 4 / 3, `${OUT}tablet-10in/tablet10-${i + 1}.png`]),
  ['app-icon', 1024, 1024, 1, `${APP}icon.png`],
  ['adaptive-fg', 512, 512, 1, `${APP}android-icon-foreground.png`, true],
  ['adaptive-bg', 512, 512, 1, `${APP}android-icon-background.png`],
  ['adaptive-mono', 432, 432, 1, `${APP}android-icon-monochrome.png`, true],
  ['splash', 1024, 1024, 1, `${APP}splash-icon.png`, true],
  ['favicon', 48, 48, 1, `${APP}favicon.png`, true],
];

const only = process.argv[2];
const b = await chromium.launch({ channel: 'chrome' });
for (const [mode, w, h, scale, out, clear] of jobs) {
  if (only && !mode.startsWith(only)) continue;
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  p.on('pageerror', e => console.error(mode, e.message));
  await p.goto(`file://${SRC}render.html#${mode}`);
  await p.waitForFunction('window.DONE', null, { timeout: 60000 });
  await p.screenshot({ path: out, omitBackground: !!clear });
  console.log('ok', out.replace(OUT, 'play-store/').replace(APP, 'mobile/assets/'));
  await p.close();
}
await b.close();
