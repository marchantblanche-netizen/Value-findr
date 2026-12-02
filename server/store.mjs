import { randomUUID } from 'node:crypto';
import { age, buyingMath, choice, clean, conditions, date, evidenceMethods, fail, link, listingStates, money, now, provinces, today } from './domain.mjs';

export const sourceDefinitions = [
  ['cash-converters', 'Cash Converters SA', 'second-hand retail', 'High'],
  ['cash-crusaders', 'Cash Crusaders', 'second-hand retail', 'High'],
  ['facebook', 'Facebook Marketplace', 'private marketplace', 'Low'],
  ['gumtree', 'Gumtree', 'private marketplace', 'Low'],
  ['bob-shop', 'Bob Shop', 'marketplace', 'Medium'],
  ['takealot', 'Takealot', 'new retail', 'High'],
  ['makro', 'Makro', 'new retail', 'High'],
  ['manual', 'Manual capture', 'private marketplace', 'Medium']
];
export const categories = ['Mobile Phones', 'Gaming', 'Computers', 'Audio', 'Appliances', 'Furniture', 'Tools', 'Other'];
export const scopes = ['market', 'branch'];
export const opportunityStages = ['saved', 'inspected', 'purchased', 'rejected', 'sold'];
export const managesMarket = user => !user || user.organisation_id === 'cashcon';
const visibleTo = (row, user) => {
  if (row.owner_org && row.owner_org !== user?.organisation_id) fail('Record not found.', 404);
  return row;
};

export const insert = (tx, table, row) => {
  const keys = Object.keys(row);
  return tx.run('INSERT INTO ' + table + ' (' + keys.join(', ') + ') VALUES (' +
    keys.map(() => '?').join(', ') + ')', ...Object.values(row));
};
const requireRecord = async (tx, table, id) => {
  const record = await tx.get('SELECT * FROM ' + table + ' WHERE id = ?', clean(id, 'record ID'));
  if (!record) fail('Record not found.', 404);
  return record;
};
const checkMode = (row, demo) => {
  if (row.demo !== demo) fail('Select a record from the current data mode.');
  return row;
};
export const audit = (tx, user, action, recordId) => insert(tx, 'audit_log', {
  id: randomUUID(), actor_id: user?.id ?? null, branch_id: user?.branch_id ?? null, action, record_id: recordId, created_at: now()
});
const location = input => ({
  province: choice(input.province, provinces, 'province'),
  city: clean(input.city, 'City', { max: 100 })
});
const opt = (value, label, max = 180) => clean(value, label, { required: false, max });
const condition = value => choice(value, conditions, 'condition');

export async function addProduct(tx, data, demo, user) {
  const row = {
    id: randomUUID(), name: clean(data.name, 'Product name'), brand: clean(data.brand, 'Brand'),
    model: clean(data.model, 'Model'), category: choice(data.category, categories, 'category'),
    subcategory: opt(data.subcategory, 'Subcategory'), model_number: opt(data.model_number, 'Model number'),
    ean: opt(data.ean, 'Barcode', 32), storage: opt(data.storage, 'Storage', 32), colour: opt(data.colour, 'Colour', 64),
    specifications: opt(data.specifications, 'Specifications', 1500), image_url: link(data.image_url, 'product image'),
    description: opt(data.description, 'Description', 2000), condition: condition(data.condition),
    demo, owner_org: managesMarket(user) ? null : user.organisation_id, created_at: now(), updated_at: now()
  };
  if (row.ean && !/^\d{8,14}$/.test(row.ean)) fail('Barcode must contain 8–14 digits.');
  await insert(tx, 'products', row);
  await audit(tx, user, 'product.created', row.id);
  return row;
}

export async function captureListing(tx, data, demo, user, { id = '', collector = false } = {}) {
  const product = visibleTo(checkMode(await requireRecord(tx, 'products', data.product_id), demo), user);
  const source = await requireRecord(tx, 'sources', data.source_id);
  const external = opt(data.external_id, 'External listing ID') || null;
  if (external && !managesMarket(user)) fail('Private listings use the original listing link for attribution.');
  const existing = id ? visibleTo(checkMode(await requireRecord(tx, 'listings', id), demo), user) :
    external ? await tx.get('SELECT * FROM listings WHERE source_id = ? AND external_id = ?', source.id, external) : null;
  if (existing && !existing.owner_org && !managesMarket(user)) fail('Shared market listings are read-only in this workspace.', 403);
  if (existing && (existing.demo !== demo || existing.product_id !== product.id || existing.source_id !== source.id || existing.external_id !== external)) {
    fail('The original product, source and external ID must remain consistent.', 409);
  }
  if (!collector && !id && existing) fail('This source listing already exists. Open it to update the record.', 409);
  const observed = collector ? now() : data.observed_at ? date(data.observed_at, 'observation date') : now();
  if (existing && observed.slice(0, 10) < existing.last_seen.slice(0, 10)) fail('Observation predates the latest listing record.');
  const row = {
    id: existing?.id ?? randomUUID(), product_id: product.id, source_id: source.id, external_id: external,
    title: clean(data.title, 'Listing title'), price: money(data.price, 'Asking price'),
    url: link(data.url, 'original listing'), ...location(data), suburb: opt(data.suburb, 'Suburb'),
    condition: condition(data.condition),
    status: existing?.status === 'confirmed sold' ? existing.status : choice(data.status ?? 'active', listingStates, 'listing status'),
    image_url: link(data.image_url, 'listing image'), confidence: collector ? source.quality : 'Medium',
    first_seen: existing?.first_seen ?? observed, last_seen: observed, demo,
    owner_org: managesMarket(user) ? null : user.organisation_id
  };
  if (!existing) await insert(tx, 'listings', row);
  else {
    const fields = ['title', 'price', 'url', 'province', 'city', 'suburb', 'condition', 'status', 'image_url', 'confidence', 'last_seen'];
    await tx.run('UPDATE listings SET ' + fields.map(field => field + ' = ?').join(', ') + ' WHERE id = ?',
      ...fields.map(field => row[field]), row.id);
  }
  if (existing?.price !== row.price) {
    await insert(tx, 'asking_history', { id: randomUUID(), listing_id: row.id, price: row.price,
      observed_at: observed.slice(0, 10) === today() ? now() : observed + 'T00:00:00.000Z' });
    await audit(tx, user, existing ? 'listing.price_changed' : 'listing.created', row.id);
  } else if (!collector) await audit(tx, user, 'listing.updated', row.id);
  return row;
}

export async function addSale(tx, data, demo, user, stock) {
  const product = visibleTo(checkMode(await requireRecord(tx, 'products', stock?.product_id ?? data.product_id), demo), user);
  const scope = stock ? 'branch' : choice(data.scope, scopes, 'sale scope');
  if (scope === 'market' && !managesMarket(user)) fail('Use private branch sales in this workspace.', 403);
  const listing = data.listing_id ? visibleTo(checkMode(await requireRecord(tx, 'listings', data.listing_id), demo), user) : null;
  if (listing && listing.product_id !== product.id) fail('The listing must match the sale product.');
  if (scope === 'market' && listing?.status === 'confirmed sold') fail('This listing already has a verified sale.', 409);
  if (scope === 'branch' && listing && await tx.get('SELECT id FROM transactions WHERE branch_id = ? AND listing_id = ?', user.branch_id, listing.id)) fail('This listing already has a branch sale.', 409);
  const method = choice(data.method, evidenceMethods, 'verification method');
  const saleDate = date(data.sale_date, 'sale date');
  const purchaseDate = stock?.purchase_date ?? (data.purchase_date ? date(data.purchase_date, 'purchase date') : null);
  if (purchaseDate && purchaseDate > saleDate) fail('The purchase date must precede or equal the sale date.');
  const row = {
    id: randomUUID(), product_id: product.id, listing_id: listing?.id ?? null,
    branch_id: scope === 'branch' ? user.branch_id : null,
    advertised: money(data.advertised, 'Original asking price', { optional: true }) ?? listing?.price ?? null,
    actual: money(data.actual, 'Actual selling price'),
    purchase: stock?.purchase ?? money(data.purchase, 'Purchase price', { optional: true, zero: true }),
    costs: (stock?.costs ?? 0) + money(data.costs || '0', 'Additional costs', { zero: true }),
    sale_date: saleDate, purchase_date: purchaseDate, ...location(stock ? user : data),
    condition: condition(stock?.condition ?? data.condition), source: stock ? user.branch_name : clean(data.source, 'Sale source'),
    method, evidence: clean(data.evidence, 'Evidence reference', { max: 500 }), demo
  };
  await insert(tx, 'transactions', row);
  if (listing && scope === 'market') await tx.run('UPDATE listings SET status = ? WHERE id = ?', 'confirmed sold', listing.id);
  if (stock) await tx.run('UPDATE inventory SET transaction_id = ? WHERE id = ?', row.id, stock.id);
  await audit(tx, user, 'transaction.verified', row.id);
  return row;
}

export const withPerformance = row => ({
  ...row, ...(row.purchase === null ? { grossProfit: null, grossMargin: null } : buyingMath(row.actual, row.purchase, row.costs, 0)),
  daysHeld: row.purchase_date ? age(row.purchase_date, row.sale_date) : null
});

export async function addStock(tx, data, demo, user) {
  const product = visibleTo(checkMode(await requireRecord(tx, 'products', data.product_id), demo), user);
  const row = {
    id: randomUUID(), branch_id: user.branch_id, product_id: product.id,
    condition: condition(data.condition), purchase: money(data.purchase, 'Purchase price', { zero: true }),
    expected: money(data.expected, 'Expected resale'), costs: money(data.costs || '0', 'Additional costs', { zero: true }),
    purchase_date: date(data.purchase_date, 'purchase date'), transaction_id: null, demo
  };
  await insert(tx, 'inventory', row);
  await audit(tx, user, 'inventory.purchased', row.id);
  return row;
}

export async function sellStock(tx, id, data, demo, user) {
  const stock = await tx.get('SELECT * FROM inventory WHERE id = ? AND branch_id = ? AND demo = ?', id, user.branch_id, demo);
  if (!stock) fail('Stock record not found.', 404);
  if (stock.transaction_id) fail('This stock item already has a verified sale.', 409);
  return addSale(tx, data, demo, user, stock);
}

export async function getData(tx, demo, user) {
  const products = await tx.all('SELECT * FROM products WHERE demo = ? AND (owner_org IS NULL OR owner_org = ?) ORDER BY name', demo, user.organisation_id);
  const listings = await tx.all('SELECT l.*, s.name AS source_name, s.kind FROM listings l JOIN sources s ON l.source_id = s.id WHERE l.demo = ? AND (l.owner_org IS NULL OR l.owner_org = ?) ORDER BY l.last_seen DESC, l.title', demo, user.organisation_id);
  const transactions = await tx.all('SELECT * FROM transactions WHERE demo = ? AND (branch_id IS NULL OR branch_id = ?) ORDER BY sale_date DESC, id', demo, user.branch_id);
  const history = await tx.all('SELECT h.* FROM asking_history h JOIN listings l ON h.listing_id = l.id WHERE l.demo = ? AND (l.owner_org IS NULL OR l.owner_org = ?) ORDER BY observed_at DESC, h.id', demo, user.organisation_id);
  const inventory = await tx.all('SELECT * FROM inventory WHERE branch_id = ? AND demo = ? ORDER BY purchase_date DESC, id', user.branch_id, demo);
  const sources = await tx.all('SELECT id, name, kind, quality, enabled, last_attempt, last_success, last_error FROM sources ORDER BY name');
  const rules = await tx.all('SELECT category, margin FROM buying_rules WHERE branch_id = ? ORDER BY category', user.branch_id);
  const opportunities = await tx.all('SELECT o.listing_id, o.stage, o.updated_at FROM opportunities o JOIN listings l ON l.id = o.listing_id WHERE o.branch_id = ? AND l.demo = ? ORDER BY o.updated_at DESC',
    user.branch_id, demo);
  return { products, listings, transactions: transactions.map(withPerformance), history, inventory, sources, rules, opportunities, today: today() };
}

export async function setOpportunity(tx, id, stage, demo, user) {
  const listing = visibleTo(checkMode(await requireRecord(tx, 'listings', id), demo), user);
  const value = choice(stage, opportunityStages, 'opportunity stage');
  const updated = now();
  await tx.run('INSERT INTO opportunities (branch_id,listing_id,stage,updated_at) VALUES (?,?,?,?) ON CONFLICT (branch_id,listing_id) DO UPDATE SET stage = excluded.stage, updated_at = excluded.updated_at',
    user.branch_id, listing.id, value, updated);
  await audit(tx, user, 'opportunity.' + value, id);
  return { listing_id: listing.id, stage: value, updated_at: updated };
}
