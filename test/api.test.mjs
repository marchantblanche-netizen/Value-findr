import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createApp } from '../server/main.mjs';
import { collectEnabled } from '../server/connectors.mjs';
import { today } from '../server/domain.mjs';
import { createUser } from '../server/auth.mjs';
import { insert } from '../server/store.mjs';

const liveProduct = { name: 'Test iPhone', brand: 'Apple', model: 'iPhone 14', storage: '128GB', model_number: 'A2882',
  category: 'Mobile Phones', condition: 'Used – Good' };
const location = { province: 'Gauteng', city: 'Springs', condition: 'Used – Good' };

test('V1 transactions, data modes, branch boundaries, reports and connector ingestion', async t => {
  const dbUrl = process.env.TEST_DATABASE_URL;
  const env = { DATABASE_URL: dbUrl, SQLITE_PATH: ':memory:', DEMO_DATA: '1',
    FEED_GUMTREE_URL: 'https://feed.example.test/listings' };
  const { server, db } = await createApp(env);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await db.close();
  });
  const base = 'http://127.0.0.1:' + server.address().port;
  const request = (path, { method = 'GET', session, mode = 'live', body, headers } = {}) => fetch(base + '/api/' + path + (path.includes('?') ? '&' : '?') + 'mode=' + mode, {
    method, headers: { ...(session ? { Cookie: session } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const payload = async (path, config, expected = 200) => {
    const response = await request(path, config);
    const data = await response.json();
    assert.equal(response.status, expected, JSON.stringify(data));
    return data;
  };
  async function session(email, password) {
    const response = await request('session', { method: 'POST', body: { email, password } });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
    return response.headers.get('set-cookie').split(';')[0];
  }
  await payload('data', {}, 401);
  await payload('health', {});
  await payload('session', { method: 'POST', body: {}, headers: { Origin: 'https://unrelated.test' } }, 403);
  const admin = await session('demo@valuefindr.test', 'ValueFindr-Demo-1422');
  const write = (path, body, method = 'POST') => payload(path, { body, method, session: admin });
  const data = () => payload('data', { session: admin });
  const demo = await payload('data', { session: admin, mode: 'demo' });
  assert.ok(demo.products.length > 0 && demo.transactions.every(row => row.demo === 1));
  assert.equal((await data()).products.length, 0);

  const product = await write('products', liveProduct);
  const listingForm = { ...location, title: 'iPhone 14 for sale', product_id: product.id, source_id: 'manual', status: 'active', price: '7000' };
  const listing = await write('listings', listingForm);
  await write('listings/' + listing.id, { ...listingForm, status: 'removed', price: '6500' }, 'PUT');
  assert.equal((await write('opportunities/' + listing.id, { stage: 'sold' }, 'PUT')).stage, 'sold');
  assert.equal((await data()).transactions.length, 0);
  assert.deepEqual((await data()).history.filter(row => row.listing_id === listing.id).map(row => row.price).sort(), [650000, 700000]);
  const saleForm = { ...location, scope: 'market', product_id: product.id, listing_id: listing.id, actual: '6000', advertised: '7000',
    sale_date: today(), source: 'Store receipt', method: 'Receipt', evidence: 'R-001' };
  await payload('sales', { method: 'POST', session: admin, body: { ...saleForm, method: 'Seller claim' } }, 400);
  await payload('sales', { method: 'POST', session: admin, body: { ...saleForm, evidence: '' } }, 400);
  const sale = await write('sales', saleForm);
  assert.equal(sale.actual, 600000);
  assert.equal((await data()).listings.find(row => row.id === listing.id).status, 'confirmed sold');
  await payload('sales', { method: 'POST', session: admin, body: saleForm }, 409);
  await write('sales', { ...saleForm, listing_id: '', actual: '5800', evidence: 'R-002' });

  const branch = { id: randomUUID(), organisation_id: 'cashcon', name: 'Other branch', reference: 'Test', province: 'Gauteng', city: 'Springs' };
  const unique = randomUUID();
  const viewerEmail = unique + '@other.test';
  await db.transaction(async tx => {
    await insert(tx, 'branches', branch);
    await createUser(tx, { email: viewerEmail, password: 'test-viewer-password', role: 'viewer' }, branch.id);
  });
  const stock = await write('inventory', { product_id: product.id, condition: location.condition, purchase: '1800', expected: '5900', costs: '200', purchase_date: today() });
  const stockSale = { actual: '5700', sale_date: today(), method: 'Point-of-sale record', evidence: 'POS-004', costs: '50' };
  const privateSale = await write('inventory/' + stock.id + '/sale', stockSale);
  assert.equal(privateSale.grossProfit, 365000);
  const branchPerformance = await payload('benchmark?category=Mobile%20Phones', { session: admin });
  assert.equal(branchPerformance.totals.profit, 365000);
  assert.equal(branchPerformance.totals.sold, 1);
  assert.equal(branchPerformance.totals.stockCount, 0);
  const viewer = await session(viewerEmail, 'test-viewer-password');
  const viewerData = await payload('data', { session: viewer });
  assert.ok(viewerData.transactions.every(row => row.branch_id === null));
  assert.equal(viewerData.inventory.length, 0);
  assert.equal(viewerData.opportunities.length, 0);
  await payload('products', { method: 'POST', session: viewer, body: liveProduct }, 403);
  await payload('valuation', { method: 'POST', session: viewer, body: { product_id: product.id, save: true } }, 403);
  const value = await write('valuation', { product_id: product.id, save: true });
  assert.equal(value.resale, 590000);
  assert.equal(value.confirmed.count, 2);
  assert.ok(value.snapshot_id);
  assert.equal((await payload('valuation/snapshots', { session: viewer })).length, 0);

  const report = await request('reports/sales', { session: viewer });
  assert.match(report.headers.get('content-type'), /text\/csv/);
  assert.match(await report.text(), /actual_zar/);
  await payload('import', { method: 'POST', session: admin, body: { type: 'products',
    csv: 'name,brand,model,category,condition\nValid,Example,Valid,Other,Used – Good\nInvalid,Example,Invalid,Bad,Used – Good' } }, 400);
  assert.equal((await data()).products.length, 1);
  assert.equal((await write('import', { type: 'products', csv: 'name,brand,model,category,condition\nExample,Example,Example,Other,Used – Good' })).count, 1);

  await payload('sources/facebook', { method: 'PUT', session: admin, body: { enabled: true } }, 400);
  const feeds = await payload('sources/enable-all', { method: 'POST', session: admin });
  assert.deepEqual(feeds.enabled, ['Gumtree']);
  assert.equal(feeds.missing.length, 6);
  const feedRow = { ...location, ...liveProduct, external_id: 'gum-test', title: 'Authorised feed example', price: 5100, status: 'active' };
  const fixture = response => () => Promise.resolve(response);
  const first = await collectEnabled(db, env, fixture(Response.json({ listings: [feedRow] }, { headers: { ETag: 'sample-v1' } })));
  assert.equal(first[0].count, 1);
  const feedListing = (await data()).listings.find(row => row.external_id === 'gum-test');
  assert.equal(feedListing.price, 510000);
  const second = await collectEnabled(db, env, (url, config) => {
    assert.equal(config.headers['If-None-Match'], 'sample-v1');
    return Promise.resolve(new Response(null, { status: 304 }));
  });
  assert.equal(second[0].status, 'unchanged');
  assert.equal((await data()).history.filter(row => row.listing_id === feedListing.id).length, 1);
  const missing = await collectEnabled(db, env, fixture(Response.json({ listings: [] })));
  assert.equal(missing[0].status, 'collected');
  assert.equal((await data()).listings.find(row => row.id === feedListing.id).status, 'active');
  assert.equal((await payload('openapi.json', {})).openapi, '3.1.0');
  await payload('session', { method: 'DELETE', session: admin });
  await payload('data', { session: admin }, 401);
});
