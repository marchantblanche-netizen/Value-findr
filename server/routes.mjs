import { randomUUID } from 'node:crypto';
import { bootstrap } from './bootstrap.mjs';
import { cookie, createUser, currentUser, roles, signIn, signOut } from './auth.mjs';
import { collectEnabled, connectorFactories } from './connectors.mjs';
import { age, buyingMath, conditions, csv, choice, clean, evidenceMethods, fail, listingStates, matchProduct, money, now, parseCsv, provinces, valuation } from './domain.mjs';
import { benchmarkFilters, benchmarkLedger, benchmarkPerformance } from './benchmark.mjs';
import { addProduct, addSale, addStock, audit, captureListing, categories, getData, insert, managesMarket, opportunityStages, sellStock, setOpportunity, withPerformance } from './store.mjs';

export { bootstrap };
const editing = ['admin', 'editor'];
const staff = ['admin'];
const exportNames = ['products', 'listings', 'sales', 'history', 'benchmark', 'benchmark-performance', 'sources', 'valuations', 'opportunities'];
const imports = { products: addProduct, listings: captureListing, sales: addSale };

const formats = {
  product: ['name', 'brand', 'model', 'category', 'condition', 'subcategory', 'model_number', 'ean', 'storage', 'colour', 'specifications', 'image_url', 'description'],
  listing: ['product_id', 'source_id', 'title', 'price', 'province', 'city', 'condition', 'status', 'external_id', 'url', 'suburb', 'image_url', 'observed_at'],
  sale: ['product_id', 'scope', 'actual', 'sale_date', 'province', 'city', 'condition', 'source', 'method', 'evidence', 'listing_id', 'advertised', 'purchase', 'purchase_date', 'costs'],
  stock: ['product_id', 'condition', 'purchase', 'expected', 'purchase_date', 'costs'],
  stockSale: ['actual', 'sale_date', 'method', 'evidence', 'costs'],
  match: ['brand', 'model', 'model_number', 'ean', 'storage'],
  valuation: ['product_id', 'province', 'city', 'condition', 'costs', 'margin', 'save'],
  login: ['email', 'password'],
  import: ['type', 'csv'],
  rule: ['category', 'margin'],
  source: ['enabled'],
  user: ['email', 'password', 'role'],
  opportunity: ['stage'],
  branch: ['name', 'province', 'city']
};
const requiredFields = {
  product: ['name', 'brand', 'model', 'category', 'condition'],
  listing: ['product_id', 'source_id', 'title', 'price', 'province', 'city', 'condition'],
  sale: ['product_id', 'scope', 'actual', 'sale_date', 'province', 'city', 'condition', 'source', 'method', 'evidence'],
  stock: ['product_id', 'condition', 'purchase', 'expected', 'purchase_date'],
  stockSale: ['actual', 'sale_date', 'method', 'evidence'],
  valuation: ['product_id'],
  login: formats.login, source: formats.source, user: formats.user, rule: formats.rule, import: formats.import,
  opportunity: formats.opportunity, branch: formats.branch
};
const numericFields = ['price', 'actual', 'advertised', 'purchase', 'expected', 'costs', 'margin'];
function propertySchema(name) {
  if (['save', 'enabled'].includes(name)) return { type: 'boolean' };
  if (numericFields.includes(name)) return { type: ['number', 'string'] };
  if (name === 'method') return { type: 'string', enum: evidenceMethods };
  if (name === 'stage') return { type: 'string', enum: opportunityStages };
  if (name === 'role') return { type: 'string', enum: roles };
  if (name === 'scope') return { type: 'string', enum: ['market', 'branch'] };
  return { type: 'string', ...(name.endsWith('_date') || name === 'observed_at' ? { format: 'date' } : {}) };
}
const decimal = value => value == null ? '' : Number((value / 100).toFixed(2));
const report = (type, data) => {
  const products = new Map(data.products.map(row => [row.id, row]));
  const names = row => ({ ...row, product_name: products.get(row.product_id)?.name ?? '' });
  const reports = {
    products: () => [data.products, ['id', 'name', 'brand', 'model', 'model_number', 'ean', 'storage', 'category', 'condition', 'demo']],
    listings: () => [data.listings.map(row => ({ ...names(row), asking_zar: decimal(row.price) })),
      ['id', 'product_id', 'product_name', 'source_name', 'title', 'asking_zar', 'province', 'city', 'condition', 'status', 'first_seen', 'last_seen', 'url', 'demo']],
    sales: () => [data.transactions.map(row => ({ ...names(row), scope: row.branch_id ? 'Private branch' : 'Market',
      actual_zar: decimal(row.actual), advertised_zar: decimal(row.advertised), profit_zar: decimal(row.grossProfit) })),
      ['product_id', 'product_name', 'scope', 'source', 'method', 'sale_date', 'province', 'city', 'condition', 'advertised_zar', 'actual_zar', 'profit_zar', 'grossMargin', 'demo']],
    sources: () => [data.sources, ['name', 'kind', 'quality', 'enabled', 'last_attempt', 'last_success', 'last_error']],
    opportunities: () => [data.opportunities.map(row => {
      const listing = data.listings.find(item => item.id === row.listing_id);
      return { ...row, ...names(listing), asking_zar: decimal(listing.price) };
    }), ['listing_id', 'product_name', 'source_name', 'city', 'asking_zar', 'stage', 'updated_at', 'demo']],
    valuations: () => [data.products.map(product => {
      const value = valuation({ listings: data.listings.filter(row => row.product_id === product.id),
        transactions: data.transactions.filter(row => row.product_id === product.id && !row.branch_id), condition: product.condition,
        margin: data.rules.find(rule => rule.category === product.category)?.margin ?? 35 });
      return { name: product.name, estimate_zar: decimal(value.resale), buying_ceiling_zar: decimal(value.ceiling),
        asking_median_zar: decimal(value.asking.median), confirmed_median_zar: decimal(value.confirmed.median),
        score: value.score, confidence: value.confidence, version: value.version, demo: product.demo };
    }), ['name', 'estimate_zar', 'buying_ceiling_zar', 'asking_median_zar', 'confirmed_median_zar', 'score', 'confidence', 'version', 'demo']]
  };
  return csv(...reports[type]());
};

async function exportReport(db, type, c) {
  return db.read(async connection => {
    if (type === 'history') {
      const rows = await connection.all('SELECT h.listing_id, h.observed_at, h.price, l.demo FROM asking_history h JOIN listings l ON h.listing_id = l.id WHERE l.demo = ? AND (l.owner_org IS NULL OR l.owner_org = ?) ORDER BY h.observed_at DESC, h.id',
        c.demo, c.user.organisation_id);
      return csv(rows.map(row => ({ ...row, asking_zar: decimal(row.price) })), ['listing_id', 'observed_at', 'asking_zar', 'demo']);
    }
    if (type === 'benchmark') {
      const rows = await benchmarkLedger(connection, c.demo, c.user);
      return csv(rows.map(row => {
        const math = row.actual == null ? null : buyingMath(row.actual, row.purchase, row.sale_costs, 0);
        return { ...row, purchase_zar: decimal(row.purchase), expected_zar: decimal(row.expected), actual_zar: decimal(row.actual),
          profit_zar: decimal(math?.grossProfit), margin: math?.grossMargin, days_held: row.sale_date ? age(row.purchase_date, row.sale_date) : null };
      }), ['product_name', 'condition', 'purchase_date', 'sale_date', 'purchase_zar', 'expected_zar', 'actual_zar', 'profit_zar', 'margin', 'days_held', 'demo']);
    }
    if (type === 'benchmark-performance') {
      const filters = benchmarkFilters(c.query);
      const rows = await benchmarkLedger(connection, c.demo, c.user, filters.category);
      const figures = benchmarkPerformance(rows, filters);
      const groups = [{ label: 'Total', ...figures.totals }, ...figures.byCategory];
      return csv(groups.map(row => ({ category: row.label, sold: row.sold, revenue_zar: decimal(row.revenue),
        profit_zar: decimal(row.profit), gross_margin_percent: row.margin, from: filters.from, to: filters.to, demo: c.demo })),
      ['category', 'sold', 'revenue_zar', 'profit_zar', 'gross_margin_percent', 'from', 'to', 'demo']);
    }
    return report(type, await getData(connection, c.demo, c.user));
  });
}

export function createRoutes(db, env, google) {
  const secure = env.SECURE_COOKIES === '1';
  const tx = work => db.transaction(work);
  const configured = (id) => {
    try { return Boolean(connectorFactories.get(id)?.(env)); }
    catch { return false; }
  };
  let collection;
  const readData = c => db.read(async connection => {
    const data = await getData(connection, c.demo, c.user);
    return { ...data, sources: data.sources.map(row => ({ ...row, configured: configured(row.id) })) };
  });
  return [
    ['GET', '/api/health', 'Check service and database health', null, null, async () => {
      await db.read(connection => connection.get('SELECT 1 AS healthy'));
      return { status: 'ok' };
    }],
    ['GET', '/api/session', 'Read the current session and workspace mode', null, null, async c => ({
      user: c.user ?? null, demoEnabled: env.DEMO_DATA === '1', googleEnabled: Boolean(google),
      demoLogin: env.DEMO_DATA === '1' && !env.ADMIN_EMAIL && !env.ADMIN_PASSWORD
    })],
    ['POST', '/api/session', 'Sign in and set the session cookie', null, 'login', async c => {
      const login = await signIn(db, c.body);
      c.res.setHeader('Set-Cookie', cookie(login.value, secure));
      return login.user;
    }],
    ['GET', '/api/auth/google/start', 'Start Google sign-up or sign-in', null, null, c => {
      if (!google) fail('Google sign-up is unavailable on this server.', 404);
      return google.start(c.res);
    }],
    ['GET', '/api/auth/google/callback', 'Complete the Google identity check', null, null, c => {
      if (!google) fail('Google sign-up is unavailable on this server.', 404);
      return google.callback(c.req, c.res, c.query);
    }],
    ['DELETE', '/api/session', 'Revoke the current session', [], null, async c => {
      await signOut(db, c.req);
      c.res.setHeader('Set-Cookie', cookie('', secure));
      return { ok: true };
    }],
    ['GET', '/api/data', 'Read catalog, listings, evidence and branch records', [], null, async c => ({
      ...await readData(c),
      options: { categories, conditions, evidenceMethods, listingStates, opportunityStages, provinces, roles }
    })],
    ['POST', '/api/products', 'Create a product and its exact specifications', editing, 'product', c => tx(connection => addProduct(connection, c.body, c.demo, c.user))],
    ['POST', '/api/products/match', 'Match supplied specifications to one unambiguous variant', [], 'match', c =>
      db.read(async connection => ({ product: matchProduct(await connection.all('SELECT * FROM products WHERE demo = ? AND (owner_org IS NULL OR owner_org = ?)', c.demo, c.user.organisation_id), c.body) }))],
    ['POST', '/api/listings', 'Capture an asking price and first price observation', editing, 'listing', c =>
      tx(connection => captureListing(connection, c.body, c.demo, c.user))],
    ['PUT', '/api/listings/{id}', 'Update a listing without losing price observations', editing, 'listing', c =>
      tx(connection => captureListing(connection, c.body, c.demo, c.user, { id: c.id }))],
    ['PUT', '/api/opportunities/{id}', 'Set the private branch stage for a listing opportunity', editing, 'opportunity',
      c => tx(connection => setOpportunity(connection, c.id, c.body.stage, c.demo, c.user))],
    ['POST', '/api/sales', 'Record an evidence-backed market or private branch sale', editing, 'sale', c =>
      tx(async connection => withPerformance(await addSale(connection, c.body, c.demo, c.user)))],
    ['POST', '/api/inventory', 'Record a benchmark inventory purchase', editing, 'stock', c =>
      tx(connection => addStock(connection, c.body, c.demo, c.user))],
    ['POST', '/api/inventory/{id}/sale', 'Close inventory with an evidence-backed private sale', editing, 'stockSale', c =>
      tx(async connection => withPerformance(await sellStock(connection, c.id, c.body, c.demo, c.user)))],
    ['GET', '/api/benchmark', 'Read private branch performance and stock ageing', [], null, c => {
      const filters = benchmarkFilters(c.query);
      return db.read(async connection => benchmarkPerformance(await benchmarkLedger(connection, c.demo, c.user, filters.category), filters));
    }],
    ['POST', '/api/valuation', 'Calculate a valuation and optionally save a versioned snapshot', [], 'valuation', c => {
      const calculate = async connection => {
        const product = await connection.get('SELECT * FROM products WHERE id = ? AND demo = ? AND (owner_org IS NULL OR owner_org = ?)',
          clean(c.body.product_id, 'Product'), c.demo, c.user.organisation_id);
        if (!product) fail('Product not found.', 404);
        const rules = await connection.get('SELECT margin FROM buying_rules WHERE branch_id = ? AND category = ?', c.user.branch_id, product.category);
        const margin = c.body.margin == null || c.body.margin === '' ? rules?.margin ?? 35 : percent(c.body.margin);
        const province = c.body.province ? choice(c.body.province, provinces, 'province') : '';
        const city = clean(c.body.city, 'City', { required: false });
        const condition = c.body.condition ? choice(c.body.condition, conditions, 'condition') : '';
        const costs = money(c.body.costs || '0', 'Additional costs', { zero: true });
        const listings = await connection.all('SELECT l.*, s.kind FROM listings l JOIN sources s ON l.source_id = s.id WHERE l.product_id = ? AND l.demo = ? AND (l.owner_org IS NULL OR l.owner_org = ?)',
          product.id, c.demo, c.user.organisation_id);
        const transactions = await connection.all('SELECT * FROM transactions WHERE product_id = ? AND demo = ? AND branch_id IS NULL', product.id, c.demo);
        const inputs = { province, city, condition, costs, margin };
        const result = valuation({ listings, transactions, ...inputs });
        if (c.body.save === true) {
          const id = randomUUID();
          await insert(connection, 'valuation_snapshots', { id, branch_id: c.user.branch_id, product_id: product.id,
            version: result.version, inputs: JSON.stringify(inputs), result: JSON.stringify(result), created_at: now() });
          await audit(connection, c.user, 'valuation.saved', id);
          result.snapshot_id = id;
        }
        return { ...result, margin, demo: c.demo };
      };
      if (c.body.save === true && !editing.includes(c.user.role)) fail('Editor access is required to save valuations.', 403);
      return c.body.save === true ? tx(calculate) : db.read(calculate);
    }],
    ['GET', '/api/valuation/snapshots', 'Read valuation history for the signed-in branch', [], null, c => db.read(async connection =>
      (await connection.all('SELECT v.* FROM valuation_snapshots v JOIN products p ON p.id = v.product_id WHERE v.branch_id = ? AND p.demo = ? ORDER BY v.created_at DESC LIMIT 200',
        c.user.branch_id, c.demo)).map(row => ({ ...row, inputs: JSON.parse(row.inputs), result: JSON.parse(row.result) })))],
    ['GET', '/api/reports/{id}', 'Download a CSV report', [], null, async c => {
      const type = choice(c.id, exportNames, 'report');
      c.res.setHeader('Content-Disposition', 'attachment; filename="valuefindr-' + (c.demo ? 'demo-' : '') + type + '.csv"');
      return { csvText: await exportReport(db, type, c) };
    }],
    ['POST', '/api/import', 'Import up to 1,000 products, listings or sales atomically from CSV', editing, 'import', c => {
      const type = choice(c.body.type, Object.keys(imports), 'import type');
      const rows = parseCsv(clean(c.body.csv, 'CSV', { max: 650000 }));
      return tx(async connection => {
        for (const [index, row] of rows.entries()) {
          try { await imports[type](connection, row, c.demo, c.user); }
          catch (error) { if (error.status) fail('CSV data row ' + (index + 1) + '. ' + error.message, error.status); throw error; }
        }
        return { count: rows.length };
      });
    }],
    ['PUT', '/api/sources/{id}', 'Enable or disable an authorised connector', staff, 'source', c => tx(async connection => {
      if (!managesMarket(c.user)) fail('Shared feed settings are managed by the market administrator.', 403);
      const adapter = connectorFactories.get(c.id);
      if (!adapter) fail('Connector not found.', 404);
      if (typeof c.body.enabled !== 'boolean') fail('Enabled must be true or false.');
      if (c.body.enabled) {
        let configured;
        try { configured = adapter(env); } catch (error) { fail(error.message); }
        if (!configured) fail('Configure the authorised source feed URL on the server first.');
      }
      await connection.run('UPDATE sources SET enabled = ?, etag = NULL WHERE id = ?', Number(c.body.enabled), c.id);
      await audit(connection, c.user, c.body.enabled ? 'connector.enabled' : 'connector.disabled', c.id);
      return { ok: true };
    })],
    ['POST', '/api/sources/enable-all', 'Enable all sources that have an authorised feed configured', staff, null, c => tx(async connection => {
      if (!managesMarket(c.user)) fail('Shared feed settings are managed by the market administrator.', 403);
      const enabled = [], missing = [];
      for (const row of await connection.all('SELECT id, name, enabled FROM sources WHERE id <> ? ORDER BY name', 'manual')) {
        if (!configured(row.id)) { missing.push(row.name); continue; }
        enabled.push(row.name);
        if (row.enabled) continue;
        await connection.run('UPDATE sources SET enabled = 1, etag = NULL WHERE id = ?', row.id);
        await audit(connection, c.user, 'connector.enabled', row.id);
      }
      return { enabled, missing };
    })],
    ['POST', '/api/sources/collect', 'Collect all enabled authorised marketplace feeds once', staff, null, async c => {
      if (!managesMarket(c.user)) fail('Shared feed settings are managed by the market administrator.', 403);
      if (c.demo) fail('Switch to the live workspace to collect marketplace feeds.', 400);
      if (collection) fail('A collection is already in progress.', 409);
      collection = collectEnabled(db, env);
      try { return await collection; }
      finally { collection = null; }
    }],
    ['PUT', '/api/branch', 'Update the current workspace location', staff, 'branch', c => tx(async connection => {
      const name = clean(c.body.name, 'Workspace name', { max: 100 });
      const province = choice(c.body.province, provinces, 'province');
      const city = clean(c.body.city, 'City', { max: 100 });
      await connection.run('UPDATE branches SET name = ?, province = ?, city = ? WHERE id = ? AND organisation_id = ?',
        name, province, city, c.user.branch_id, c.user.organisation_id);
      await audit(connection, c.user, 'branch.updated', c.user.branch_id);
      return { name, province, city };
    })],
    ['PUT', '/api/rules', 'Set a category target gross margin for the branch', staff, 'rule', c => tx(async connection => {
      const category = choice(c.body.category, categories, 'category');
      const margin = percent(c.body.margin);
      await connection.run('INSERT INTO buying_rules (branch_id,category,margin) VALUES (?,?,?) ON CONFLICT (branch_id,category) DO UPDATE SET margin = excluded.margin',
        c.user.branch_id, category, margin);
      await audit(connection, c.user, 'buying_rule.updated', category);
      return { category, margin };
    })],
    ['GET', '/api/users', 'List users in the current branch', staff, null, c => db.read(connection =>
      connection.all('SELECT id, email, role FROM users WHERE branch_id = ? ORDER BY email', c.user.branch_id))],
    ['POST', '/api/users', 'Create a user role in the current managed branch', staff, 'user', c => {
      if (!managesMarket(c.user)) fail('Personal workspaces use individual accounts.', 403);
      return tx(connection => createUser(connection, c.body, c.user.branch_id, c.user));
    }],
    ['GET', '/api/audit', 'Read recent audit entries in the current branch', staff, null, c => db.read(connection =>
      connection.all('SELECT action, record_id, created_at FROM audit_log WHERE branch_id = ? ORDER BY created_at DESC LIMIT 200', c.user.branch_id))]
  ];
}

function percent(value) {
  if (!['number', 'string'].includes(typeof value) || !/^\d{1,3}$/.test(String(value)) || Number(value) > 100) fail('Margin must be a whole percentage between 0 and 100.');
  return Number(value);
}

export function openApi(routes) {
  const paths = { '/api/openapi.json': { get: { summary: 'Read this OpenAPI document',
    responses: { 200: { description: 'OpenAPI document', content: { 'application/json': { schema: { type: 'object' } } } } } } } };
  for (const [method, path, summary, permission, schema] of routes) {
    const parameters = path.includes('{id}') ? [{ in: 'path', name: 'id', required: true,
      schema: path === '/api/reports/{id}' ? { type: 'string', enum: exportNames } : { type: 'string' } }] : [];
    if (permission) parameters.push({ in: 'query', name: 'mode', schema: { type: 'string', enum: ['demo', 'live'] }, description: 'Demo and live records are isolated.' });
    if (path === '/api/benchmark' || path === '/api/reports/{id}') {
      for (const name of ['from', 'to', 'category']) parameters.push({ in: 'query', name, schema: name === 'category' ?
        { type: 'string', enum: categories } : { type: 'string', format: 'date' }, description: 'Branch performance filter.' });
    }
    const properties = Object.fromEntries((formats[schema] ?? []).map(name => [name, propertySchema(name)]));
    const isReport = path.startsWith('/api/reports');
    (paths[path] ??= {})[method.toLowerCase()] = {
      summary, 'x-roles': permission?.length ? permission : undefined, parameters,
      security: permission ? [{ session: [] }] : [],
      ...(schema ? { requestBody: { required: true, content: { 'application/json': { schema: {
        type: 'object', properties, ...(requiredFields[schema] ? { required: requiredFields[schema] } : {})
      } } } } } : {}),
      responses: { ...(path.startsWith('/api/auth/google/') ? { 303: { description: 'Redirect to Google or the app' } } : { 200: { description: isReport ? 'CSV file' : 'Successful response',
        content: isReport ? { 'text/csv': { schema: { type: 'string' } } } : { 'application/json': { schema: {} } } } }),
        400: { description: 'Invalid or incomplete request' }, 401: { description: 'Sign-in required' },
        403: { description: 'Insufficient permissions' }, 404: { description: 'Record not found' },
        409: { description: 'Record conflicts with existing evidence' }, 429: { description: 'Rate limit exceeded' } }
    };
  }
  return { openapi: '3.1.0', info: { title: 'ValueFindr API', version: '1.0.0' }, paths,
    components: { securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: 'vf_session' } } } };
}

export { currentUser };
