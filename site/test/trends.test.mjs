import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, relevant } from '../pages/trends.mjs';

test('trends: parses the RSS and keeps only on-topic items', () => {
  const xml = `<rss><channel><item><title>apple stock</title><ht:approx_traffic>2000+</ht:approx_traffic></item>
<item><title>bigg boss vote</title><ht:news_item_title>Day 90 eviction</ht:news_item_title></item>
<item><title>gold rate today</title></item></channel></rss>`;
  const items = parse(xml);
  assert.equal(items.length, 3);
  assert.equal(items[0].traffic, '2000+');
  assert.deepEqual(items.filter(relevant).map((t) => t.title), ['apple stock', 'gold rate today']);
});
