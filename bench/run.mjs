import assert from 'node:assert/strict';
import { rm, writeFile } from 'node:fs/promises';
import { platform, release, tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { createApp } from '../server/main.mjs';
import { insert } from '../server/store.mjs';
import { dashboard, chartSeries } from '../web/views.mjs';

const [size = 'medium', roundsText = '5', output] = process.argv.slice(2);
const sizes = { small: [30, 800, 500, 100], medium: [150, 5000, 3200, 480], large: [400, 16000, 12000, 1500] };
const counts = sizes[size];
const rounds = Number(roundsText);
assert.ok(counts && Number.isInteger(rounds) && rounds >= 1 && rounds <= 50, 'Use size small, medium or large, and 1–50 rounds.');
const [products, listings, sales, stock] = counts;
const file = join(process.env.VALUEFINDR_BENCH_TMP || tmpdir(), 'valuefindr-benchmark-' + randomUUID() + '.sqlite');
const dbUrl = process.env.BENCH_DATABASE_URL;
const { server, db } = await createApp({ DATABASE_URL: dbUrl, SQLITE_PATH: file, ADMIN_EMAIL: 'bench@valuefindr.test', ADMIN_PASSWORD: 'valuefindr-load-fixture' });
const results = {};
const now = new Date();
const earlier = days => new Date(+now - days * 864e5).toISOString();
const productId = i => 'bench-product-' + i % products;
const listingId = i => 'bench-listing-' + i;
const id = n => 'bench-sale-' + n;
const areas = [['Gauteng', 'Springs'], ['Gauteng', 'Johannesburg'], ['Western Cape', 'Cape Town'], ['KwaZulu-Natal', 'Durban']];
const condition = 'Used – Good';

async function measure(name, count, run) {
  await run();
  const values = [];
  for (let i = 0; i < count; i++) {
    const start = performance.now();
    await run();
    values.push(Number((performance.now() - start).toFixed(2)));
  }
  results[name] = values;
}

try {
  await db.transaction(async tx => {
    for (let i = 0; i < products; i++) await insert(tx, 'products', {
      id: productId(i), name: 'Bench model ' + i, brand: 'Synthetic', model: 'Model ' + i,
      category: ['Gaming', 'Computers', 'Audio'][i % 3], storage: '128 GB', model_number: 'B-' + i,
      condition, demo: 0, created_at: earlier(40), updated_at: earlier(0), subcategory: '', ean: '', colour: '', specifications: '', image_url: '', description: ''
    });
    for (let i = 0; i < listings; i++) {
      const [province, city] = areas[Math.floor(i / products) % areas.length];
      const price = 120000 + ((i * 7) % 160) * 3500;
      await insert(tx, 'listings', { id: listingId(i), product_id: productId(i), source_id: i % 6 ? 'gumtree' : 'takealot',
        external_id: null, title: 'Synthetic listing ' + i, price, url: '', province, city, suburb: '', condition, confidence: 'Medium',
        status: i % 13 === 0 ? 'removed' : 'active', first_seen: earlier(55), last_seen: earlier(i % 26), image_url: '', demo: 0 });
      for (let k = 0; k < 2; k++) await insert(tx, 'asking_history', {
        id: 'bench-observation-' + i + '-' + k, listing_id: listingId(i), price: price + 17500 * k, observed_at: earlier(i % 26 + k * 20)
      });
    }
    for (let i = 0; i < sales + stock; i++) {
      const [province, city] = areas[Math.floor(i / products) % areas.length];
      const privateStock = i >= sales;
      const sale_date = earlier(i % 42).slice(0, 10);
      await insert(tx, 'transactions', { id: id(i), product_id: productId(i), listing_id: null, branch_id: privateStock ? 'springs-mall' : null,
        advertised: null, actual: 250000 + (i % 170) * 2800, purchase: privateStock ? 170000 : null,
        costs: privateStock ? 10000 : 0, sale_date, purchase_date: privateStock ? earlier(50).slice(0, 10) : null, province, city,
        condition, source: 'Synthetic benchmark', method: 'Receipt', evidence: 'SYN-' + i, demo: 0 });
      if (privateStock) await insert(tx, 'inventory', {
        id: 'bench-inventory-' + i, branch_id: 'springs-mall', product_id: productId(i), condition,
        purchase: 170000, expected: 310000, costs: 10000, purchase_date: earlier(50).slice(0, 10), transaction_id: id(i), demo: 0
      });
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const login = await fetch(origin + '/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ email: 'bench@valuefindr.test', password: 'valuefindr-load-fixture' }) });
  assert.equal(login.status, 200);
  const user = await login.json();
  const headers = { Cookie: login.headers.get('Set-Cookie').split(';')[0], Connection: 'close' };
  const get = async (path, type = 'json') => {
    const response = await fetch(origin + '/api/' + path, { headers });
    assert.equal(response.status, 200);
    return response[type]();
  };
  const data = await get('data');
  assert.equal(data.listings.length, listings);
  assert.equal(data.inventory.length, stock);
  const state = { data, mode: 'live', edit: true, user, filters: { days: '60' } };
  await measure('Dashboard and price chart calculation', rounds, () => {
    assert.ok(dashboard(state).includes('Market dashboard'));
    assert.equal(chartSeries(state).length, 6);
  });
  await measure('Workspace snapshot API including response parsing', rounds, async () => assert.equal((await get('data')).history.length, listings * 2));
  await measure('Asking history CSV download', rounds, async () => assert.match(await get('reports/history', 'text'), /asking_zar/));
  await measure('Branch inventory CSV download', rounds, async () => assert.match(await get('reports/benchmark', 'text'), /profit_zar/));
  const contract = await get('openapi.json');
  if (contract.paths['/api/benchmark']) await measure('Branch performance and stock ageing API', rounds, async () =>
    assert.equal((await get('benchmark')).totals.sold, stock));
  await measure('Valuation API', Math.min(rounds * 3, 30), async () => {
    const response = await fetch(origin + '/api/valuation', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ product_id: productId(0), condition }) });
    assert.equal(response.status, 200);
    assert.ok((await response.json()).confirmed.count > 0);
  });
  const payload = { runtime: process.version, platform: platform() + ' ' + release(), database: dbUrl ? 'PostgreSQL' : 'SQLite file',
    size, counts: { products, listings, sale_records: sales + stock, price_observations: listings * 2, stock }, milliseconds: results };
  if (output) await writeFile(output, JSON.stringify(payload, null, 2) + '\n');
  console.log(JSON.stringify(payload, null, 2));
} finally {
  if (server.listening) await new Promise(resolve => server.close(resolve));
  await db.close();
  if (!dbUrl) await rm(file, { force: true });
}
