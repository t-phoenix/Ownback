/**
 * Draws frontend/public/brands/<id>.svg for every starred line in src/shared/brands.ts, from the open-licence (CC0) Simple Icons set.
 * The files live in our own app, so opening an invoice never tells another website which shop it is from.
 *   npm pack simple-icons && tar xzf simple-icons-*.tgz && node backend/scripts/brand-logos.mjs ./package
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const from = process.argv[2], root = join(import.meta.dirname, '../..'), out = join(root, 'frontend/public/brands');
if (!from) throw new Error('usage: brand-logos.mjs <unpacked simple-icons folder>');
const OTHER_NAME = { 'swiggy-instamart': 'swiggy', bookingcom: 'bookingdotcom', tripcom: 'tripdotcom', alibaba: 'alibabadotcom', gog: 'gogdotcom' };
const icons = JSON.parse(readFileSync(join(from, 'data/simple-icons.json'), 'utf8'));
const file = (id) => readFileSync(join(from, `icons/${id}.svg`), 'utf8');
const slugOf = (t) => t.toLowerCase().replace(/\+/g, 'plus').replace(/\./g, 'dot').replace(/&/g, 'and').normalize('NFD').replace(/[^a-z0-9]/g, '');
const hex = new Map(icons.map((i) => [i.slug ?? slugOf(i.title), i.hex]));
const light = (h) => { const [r, g, b] = [0, 2, 4].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5; };

mkdirSync(out, { recursive: true });
let n = 0;
for (const [, id] of readFileSync(join(root, 'backend/src/shared/brands.ts'), 'utf8').matchAll(/^\*([\w-]+)\|/gm)) {
  const slug = OTHER_NAME[id] ?? id, bg = hex.get(slug), path = file(slug).match(/<path d="([^"]+)"/)?.[1];
  if (!bg || !path) throw new Error(`no logo for ${id}`);
  writeFileSync(join(out, `${id}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 44"><path fill="#${bg}" d="M0 0h44v44H0z"/><path fill="${light(bg) ? '#111' : '#fff'}" d="${path}" transform="translate(10 10)"/></svg>\n`);
  n++;
}
console.log(`${n} logos`);
