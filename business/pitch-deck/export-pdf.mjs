#!/usr/bin/env node
/**
 * Build a presentation-ready Ownback deck PDF.
 * Each slide is normalized into header / body / footer bands, screenshotted at
 * 1920×1080, then stitched. Avoids Chrome print-to-PDF crushing absolute footers.
 * shortcut: needs Google Chrome + ImageMagick (`magick`) on PATH
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, unlinkSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = dirname(fileURLToPath(import.meta.url));
const repo = join(root, "../..");
const deck = JSON.parse(readFileSync(join(root, "deck.json"), "utf8"));
const outDir = join(root, "export");
const shotDir = join(outDir, "shots");
const pdfPath = join(root, "Ownback · EthGlobal Spotlight.pdf");

const blobs = {
  "e91d4c0f1e807631f4a34eaebf36398f": "docs/screenshots/03-confirm.png",
  "28f72386e8404f060729869723f2cb75": "docs/screenshots/04-jars.png",
  "d003fa831150dd10d9994e99d95e4697": "docs/screenshots/05-buy-review.png",
  "c4e15d44cb4cc0250e76d3810777ee81": "docs/screenshots/06-buy-done.png",
  "9fba9c6ba6162e5d33758b576b205a44": "frontend/public/creatives/receipt.webp",
  "cc959e436546a5d79b520a34e9005e26": "frontend/public/creatives/jar.webp",
  "3a2ba19f1ed5612e3c9ccce61148d106": "frontend/public/creatives/coin.webp",
};

const chromeCandidates = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "google-chrome",
  "chromium",
];

function rewriteAssets(html) {
  let out = html.replace(/<aside>[\s\S]*?<\/aside>/gi, "");
  for (const [id, rel] of Object.entries(blobs)) {
    out = out.replaceAll(`/_blob/${id}`, `file://${join(repo, rel)}`);
  }
  out = out.replace(
    /<x-icon\b[^>]*><\/x-icon>/gi,
    `<span class="x-icon" aria-hidden="true">✓</span>`,
  );
  out = out.replace(/<x-shape\b([^>]*)><\/x-shape>/gi, (_, attrs) => {
    const kind = /kind="([^"]+)"/.exec(attrs)?.[1] || "ellipse";
    const style = /style="([^"]*)"/.exec(attrs)?.[1] || "";
    if (kind === "ellipse") {
      return `<span class="x-ellipse" style="${style}"></span>`;
    }
    const bg = /background:([^;]+)/.exec(style)?.[1]?.trim() || "#E9B949";
    const glyph = kind === "arrow-left" ? "←" : "→";
    return `<span class="x-arrow" style="color:${bg}" aria-hidden="true">${glyph}</span>`;
  });
  return out;
}

function attr(style, key) {
  const m = new RegExp(`${key}\\s*:\\s*([^;]+)`).exec(style || "");
  return m ? m[1].trim() : "";
}

function normalizeSlide(raw) {
  const rewritten = rewriteAssets(raw);
  const open = rewritten.match(/^<section\b([^>]*)>/i);
  if (!open) throw new Error("slide missing <section>");
  const sectionAttrs = open[1];
  const id = /id="([^"]+)"/.exec(sectionAttrs)?.[1] || "slide";
  const bg = attr(/style="([^"]*)"/.exec(sectionAttrs)?.[1] || "", "background") || "#F3F4EE";
  const color = attr(/style="([^"]*)"/.exec(sectionAttrs)?.[1] || "", "color") || "#0E2A1F";
  let inner = rewritten.replace(/^<section\b[^>]*>/i, "").replace(/<\/section>\s*$/i, "");

  const headers = [];
  const footers = [];
  const decor = [];

  // Full-bleed decorative background SVG
  inner = inner.replace(
    /<svg\b[^>]*style="[^"]*position:\s*absolute[^"]*left:\s*0px[^"]*"[^>]*>[\s\S]*?<\/svg>/gi,
    (tag) => {
      decor.push(tag.replace(/style="/, 'class="decor" style="'));
      return "";
    },
  );

  // Absolute hero images (coin/jar) stay as decor, positioned by original inline style
  inner = inner.replace(
    /<img\b[^>]*style="[^"]*position:\s*absolute[^"]*"[^>]*\/?>/gi,
    (tag) => {
      decor.push(tag.replace(/style="/, 'class="decor-img" style="'));
      return "";
    },
  );

  // Absolute chrome paragraphs (headers top / footers bottom)
  inner = inner.replace(/<p\b([^>]*)>([\s\S]*?)<\/p>/gi, (full, attrs, body) => {
    const style = /style="([^"]*)"/.exec(attrs)?.[1] || "";
    if (!/position:\s*absolute/.test(style)) return full;
    const top = attr(style, "top");
    const bottom = attr(style, "bottom");
    const align = /text-align:\s*right/.test(style) ? "right" : "left";
    const tone = attr(style, "color") || color;
    const item = { align, html: body, color: tone };
    if (top) headers.push(item);
    else if (bottom) footers.push(item);
    else return full;
    return "";
  });

  // If a slide already used in-flow footers (stack/close), leave them in body.
  // Also strip leftover empty wrappers.
  inner = inner.replace(/^\s+|\s+$/g, "");

  const leftH = headers.filter((h) => h.align === "left").map((h) => h.html);
  const rightH = headers.filter((h) => h.align === "right").map((h) => h.html);
  const leftF = footers.filter((f) => f.align === "left").map((f) => f.html);
  const rightF = footers.filter((f) => f.align === "right").map((f) => f.html);
  const chromeColor = headers[0]?.color || footers[0]?.color || color;

  const headerHtml =
    leftH.length || rightH.length
      ? `<header class="chrome" style="color:${chromeColor}"><div class="chrome-left">${leftH.join("<br>")}</div><div class="chrome-right">${rightH.join("")}</div></header>`
      : `<header class="chrome spacer"></header>`;

  const footerHtml =
    leftF.length || rightF.length
      ? `<footer class="chrome" style="color:${chromeColor}"><div class="chrome-left">${leftF.join("")}</div><div class="chrome-right">${rightF.join("")}</div></footer>`
      : "";

  return {
    id,
    html: `<section id="${id}" class="slide" style="background:${bg};color:${color}">
${decor.join("\n")}
${headerHtml}
<div class="body">${inner}</div>
${footerHtml}
</section>`,
  };
}

const shellCss = `
  html, body { margin: 0; padding: 0; background: #0F2A1E; }
  * { box-sizing: border-box; }
  .slide {
    position: relative;
    width: 1920px;
    height: 1080px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    font-family: 'Source Sans 3', Arial, sans-serif;
  }
  .decor, .decor-img {
    position: absolute;
    pointer-events: none;
    z-index: 0;
  }
  .decor { left: 0; top: 0; width: 1920px; height: 1080px; }
  header.chrome {
    position: relative;
    z-index: 2;
    flex: 0 0 100px;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    padding: 40px 128px 0;
    font-family: 'JetBrains Mono', 'Courier New', monospace;
    font-size: 22px;
    font-weight: 500;
    letter-spacing: 2px;
  }
  footer.chrome {
    position: relative;
    z-index: 2;
    flex: 0 0 120px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 128px 28px;
    font-family: 'JetBrains Mono', 'Courier New', monospace;
    font-size: 22px;
    font-weight: 500;
    letter-spacing: 2px;
  }
  header.chrome.spacer { flex-basis: 72px; }
  .chrome-left, .chrome-right { max-width: 72%; }
  .chrome-right { text-align: right; margin-left: auto; }
  .body {
    position: relative;
    z-index: 1;
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden;
    padding: 8px 128px 20px;
    display: flex;
    flex-direction: column;
    gap: 22px;
  }
  /* neutralize old absolute chrome / oversized canvas padding still left on wrappers */
  .body > [style*="position:absolute"] { position: relative !important; left: auto !important; right: auto !important; top: auto !important; bottom: auto !important; }
  .body h1, .body h2 { margin: 0; }
  .body p { margin: 0; }
  .x-icon {
    display: inline-flex; align-items: center; justify-content: center;
    width: 40px; height: 40px; border-radius: 999px; background: #0F7B4F;
    color: #F6F8F5; font-size: 22px; font-weight: 700; flex-shrink: 0;
  }
  .x-arrow {
    display: inline-flex; align-items: center; justify-content: center;
    flex-shrink: 0; font-size: 36px; line-height: 1;
    font-family: 'JetBrains Mono', monospace;
  }
  .x-ellipse { display: inline-block; border-radius: 999px; box-sizing: border-box; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 14px 18px; border-bottom: 1px solid #C9D5CD; vertical-align: top; }
  th {
    font-family: 'JetBrains Mono', monospace; font-size: 20px;
    letter-spacing: 1px; color: #56665D; font-weight: 500; text-align: left;
  }
  /* Dense slides: keep body children from forcing footer collisions */
  #screens .body {
    display: grid !important;
    grid-template-columns: 520px 1fr;
    gap: 48px;
    align-items: center;
  }
  #screens img { height: 500px !important; width: auto !important; }
  #trust .body { display: grid; grid-template-columns: 1fr 320px; gap: 56px; align-items: center; }
  #trust img { height: 600px !important; width: 320px !important; }
  #model .body { gap: 28px; justify-content: flex-start; }
  #model .body > div[style*="flex-direction:row"] { gap: 14px !important; flex: 0 1 auto; }
  #model .body > div[style*="flex-direction:row"] > div { padding: 28px 24px !important; min-height: 280px; }
  #model .body > p:last-of-type { margin-top: auto; padding-top: 8px; }
  #field .body { gap: 24px; justify-content: flex-start; }
  #field table { font-size: 24px; margin-top: 4px; }
  #field th, #field td { padding: 12px 16px; }
  #field .body > p:last-of-type { margin-top: auto; padding-top: 12px; }
  #live .body { gap: 28px; justify-content: flex-start; }
  #live .body > div[style*="flex-direction:row"]:first-of-type { margin-top: 4px; }
  #live .body > div[style*="flex-direction:row"]:last-of-type { margin-top: auto; }
  #next .body { gap: 32px; justify-content: flex-start; }
  #next .body > div:last-of-type { margin-top: auto; }
  #follow .body { gap: 32px; justify-content: flex-start; }
  #inside .body { gap: 28px; justify-content: flex-start; }
  #inside .body > div[style*="flex-direction:row"] { flex: 1 1 auto; }
  #oneway .body { gap: 28px; justify-content: space-between; }
  #cover .body { justify-content: center; gap: 28px; padding-right: 720px; }
  #idea .body { justify-content: center; }
  #close .body { gap: 28px; justify-content: space-between; padding-bottom: 48px; }
  #stack .body { gap: 18px; justify-content: space-between; padding-bottom: 48px; }
  #receipt .body {
    display: grid !important; grid-template-columns: 600px 1fr; gap: 80px; align-items: center;
  }
  #oneway .body > div[style*="flex-direction:row"] { flex-shrink: 0; }
`;

function pageHtml(slideHtml) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Ownback slide</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400..800&family=Source+Sans+3:wght@400;600&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>${shellCss}
  html, body { width: 1920px; height: 1080px; overflow: hidden; }
</style>
</head>
<body>
${slideHtml}
</body>
</html>`;
}

mkdirSync(shotDir, { recursive: true });
for (const f of readdirSync(shotDir)) {
  if (f.endsWith(".png") || f.endsWith(".html")) unlinkSync(join(shotDir, f));
}

const slides = deck.order.map((id) => {
  const raw = readFileSync(join(root, "slides", `${id}.html`), "utf8");
  return normalizeSlide(raw);
});

// Full deck preview HTML (for debugging in a browser)
writeFileSync(
  join(outDir, "spotlight-deck.html"),
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${deck.title} · EthGlobal Spotlight</title>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400..800&family=Source+Sans+3:wght@400;600&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>${shellCss}
  body { display: flex; flex-direction: column; gap: 24px; padding: 24px; }
  .slide { box-shadow: 0 12px 40px rgba(0,0,0,.25); }
</style></head><body>
${slides.map((s) => s.html).join("\n")}
</body></html>`,
);

const chrome = chromeCandidates.find((c) => (c.includes("/") ? existsSync(c) : true));
if (!chrome) {
  console.error("Chrome not found");
  process.exit(1);
}

for (let i = 0; i < slides.length; i++) {
  const n = String(i + 1).padStart(2, "0");
  const htmlPath = join(shotDir, `${n}-${slides[i].id}.html`);
  const pngPath = join(shotDir, `${n}.png`);
  writeFileSync(htmlPath, pageHtml(slides[i].html));
  const result = spawnSync(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      "--default-background-color=00000000",
      "--virtual-time-budget=10000",
      "--window-size=1920,1080",
      `--screenshot=${pngPath}`,
      `file://${htmlPath}`,
    ],
    { encoding: "utf8" },
  );
  if (result.status !== 0 || !existsSync(pngPath)) {
    console.error(`Screenshot failed for ${slides[i].id}`);
    console.error(result.stderr || result.stdout);
    process.exit(1);
  }
  console.log(`shot ${n} ${slides[i].id}`);
}

const shots = readdirSync(shotDir)
  .filter((f) => /^\d+\.png$/.test(f))
  .sort()
  .map((f) => join(shotDir, f));

const magick = spawnSync(
  "magick",
  [...shots, "-density", "72", "-units", "PixelsPerInch", pdfPath],
  { encoding: "utf8" },
);
if (magick.status !== 0) {
  console.error(magick.stderr || magick.stdout || "magick failed");
  process.exit(1);
}

console.log(`Wrote ${pdfPath}`);
console.log(`Preview: ${join(outDir, "spotlight-deck.html")}`);
