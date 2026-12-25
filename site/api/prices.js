// GET /api/prices → live prices for the tokens on the site. Cached at the edge for a minute; the page keeps its snapshot if this fails.
import { readFileSync } from 'node:fs';
import { fetchPrices } from '../lib/prices.js';

const { assets } = JSON.parse(readFileSync(new URL('../lib/assets.json', import.meta.url)));

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  if (req.method !== 'GET') { res.statusCode = 405; return res.end('{"error":"GET only"}'); }
  try {
    const prices = await fetchPrices(assets);
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    res.end(JSON.stringify({ at: new Date().toISOString(), prices }));
  } catch {
    res.statusCode = 502;
    res.setHeader('Cache-Control', 'no-store');
    res.end('{"error":"prices unavailable"}');
  }
}
