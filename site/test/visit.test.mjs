import test from 'node:test';
import assert from 'node:assert/strict';
process.env.SITE_DEV = '1';
const { validVisit } = await import('../api/visit.js');
const { visit, visits } = await import('../lib/store.js');

test('visit: only our platforms and slug-shaped campaigns count', () => {
  assert.ok(validVisit({ campaign: 'gdp-gap', source: 'youtube' }));
  assert.ok(!validVisit({ campaign: 'gdp-gap', source: 'facebook' }));
  assert.ok(!validVisit({ campaign: '<script>', source: 'x' }));
  assert.ok(!validVisit({}));
});

test('visit: counts add up per video and platform', async () => {
  await visit({ campaign: 'gdp-gap', source: 'x' });
  await visit({ campaign: 'gdp-gap', source: 'x' });
  assert.deepEqual(await visits(), [{ campaign: 'gdp-gap', source: 'x', n: 2 }]);
});
