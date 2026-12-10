import test from 'node:test';
import assert from 'node:assert/strict';
import { buyingMath, csv, matchProduct, money, parseCsv, rankSearch, valuation } from '../server/domain.mjs';

test('buying calculation uses cents, required margin, and additional costs', () => {
  assert.deepEqual(buyingMath(300000, 150000, 25000, 35), { grossProfit: 125000, grossMargin: 41.7, ceiling: 170000 });
  assert.equal(buyingMath(100000, 0, 150000, 25).ceiling, 0);
  assert.equal(money('3499.90', 'Price'), 349990);
  assert.throws(() => money('34.001', 'Price'), /valid rand/);
});

test('catalogue search handles reordered fields, punctuation, storage and small typos', () => {
  const products = [
    { id: 'iphone-11-128', name: 'Apple iPhone 11', brand: 'Apple', storage: '128GB', model_number: 'A2221', ean: '111' },
    { id: 'iphone-11-256', name: 'Apple iPhone 11', brand: 'Apple', storage: '256 GB', model_number: 'A2221', ean: '112' },
    { id: 'iphone-12-128', name: 'Apple iPhone 12', brand: 'Apple', storage: '128GB', model_number: 'A2403', ean: '121' }
  ];
  const fields = row => [row.name, row.brand, row.storage, row.model_number, row.ean];
  assert.deepEqual(rankSearch(products, '128 GB iPhone-11', fields).map(row => row.id), ['iphone-11-128']);
  assert.deepEqual(rankSearch(products, 'iphon 11 256gb', fields).map(row => row.id), ['iphone-11-256']);
  assert.equal(rankSearch(products, 'A2403', fields)[0].id, 'iphone-12-128');
  assert.equal(rankSearch(products, 'nothing here', fields).length, 0);
});

test('catalogue matching verifies variants and declines ambiguity or conflicts', () => {
  const variants = [
    { id: '128', brand: 'Apple', model: 'iPhone 14', model_number: 'A2882', storage: '128GB', ean: '1234567890123' },
    { id: '256', brand: 'Apple', model: 'iPhone 14', model_number: 'A2882', storage: '256 GB', ean: '1234567890124' },
    { id: 'pro', brand: 'Apple', model: 'iPhone 14 Pro', model_number: 'A2890', storage: '128GB', ean: '' }
  ];
  assert.equal(matchProduct(variants, { brand: 'Apple', model: 'iPhone 14', storage: '128 G' }).id, '128');
  assert.equal(matchProduct(variants, { ean: '1234567890124' }).id, '256');
  assert.equal(matchProduct(variants, { model_number: 'A2882' }), null);
  assert.equal(matchProduct(variants, { ean: '1234567890123', storage: '256GB' }), null);
  assert.equal(matchProduct(variants, { model: 'iPhone 14 Pro', model_number: 'A2882', storage: '128GB' }), null);
});

test('valuation assigns separate statistics and limits comparables by region, status and age', () => {
  const gauteng = { condition: 'Used – Good', province: 'Gauteng', city: 'Springs' };
  const ask = { ...gauteng, last_seen: '2026-11-29', kind: 'marketplace', status: 'active', confidence: 'Medium' };
  const sale = { ...gauteng, sale_date: '2026-11-28' };
  const result = valuation({
    listings: [{ ...ask, price: 500000 }, { ...ask, price: 550000 }, { ...ask, price: 600000 },
      { ...ask, price: 30000, status: 'removed' }, { ...ask, price: 20000, last_seen: '2026-01-01' },
      { ...ask, price: 740000, kind: 'new retail' }],
    transactions: [{ ...sale, actual: 450000 }, { ...sale, actual: 470000 }, { ...sale, actual: 900000, province: 'Western Cape' }],
    province: 'Gauteng', city: 'Springs', condition: 'Used – Good', asOf: '2026-12-02'
  });
  assert.equal(result.asking.median, 550000);
  assert.equal(result.confirmed.median, 460000);
  assert.equal(result.resale, 460000);
  assert.equal(result.newRetail, 740000);
  assert.equal(result.confidence, 'Medium');
  assert.equal(result.score, result.components.reduce((sum, row) => sum + row.points, 0));
  assert.equal(valuation({ listings: [ask], transactions: [], asOf: '2026-12-02' }).resale, null);
});

test('CSV handles quotes and protects spreadsheet exports', () => {
  assert.deepEqual(parseCsv('name,model\r\n"Apple, Inc.","iPhone ""14"""\r\n'), [{ name: 'Apple, Inc.', model: 'iPhone "14"' }]);
  assert.match(csv([{ text: '=1+1' }], ['text']), /"'=1\+1"/);
  assert.throws(() => parseCsv('a,b\none'), /column counts/);
});
