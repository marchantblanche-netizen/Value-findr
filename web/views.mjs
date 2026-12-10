import { badge, between, button, cell, day, empty, esc, field, header, icon, mean, median, moneyField, nameOf, number, options, panel, productCell, productIcon, rand, shortDay, table } from './ui.mjs';
import { uploadForm } from './uploads.mjs';

export const nav = [
  ['Overview', [['dashboard', 'Dashboard', 'dashboard']]],
  ['Market', [['products', 'Product database', 'boxes'], ['listings', 'Marketplace listings', 'tag'], ['history', 'Price history', 'history'], ['sales', 'Verified sales', 'receipt'], ['valuation', 'Valuation engine', 'calculator'], ['deals', 'Deal finder', 'bolt']]],
  ['Workspace', [['benchmark', 'Springs Mall benchmark', 'store'], ['uploads', 'Data uploads', 'download'], ['reports', 'Reports', 'file'], ['sources', 'Data sources', 'layers'], ['settings', 'Settings', 'settings']]]
];
export const titleOf = page => nav.flatMap(group => group[1]).find(item => item[0] === page)?.[1] ?? 'Dashboard';
const workspaceTitle = (s, page) => page === 'benchmark' && !s.marketAdmin ? 'Workspace benchmark' : titleOf(page);
const conditional = (s, label, action, glyph = 'plus') => s.edit ? button(label, action, glyph) : '';
const headLink = (label, href) => '<a class="text-link" href="#' + href + '">' + esc(label) + icon('arrow', 15) + '</a>';
const productOf = (s, id) => s.data.products.find(row => row.id === id);
const statusBadge = status => badge(status[0].toUpperCase() + status.slice(1), ['active', 'confirmed sold'].includes(status) ? 'mint' : 'slate');
const actionCell = (label, action, id) => '<button type="button" class="table-action" data-action="' + action + '" data-id="' + esc(id) + '">' + esc(label) + icon('next', 14) + '</button>';
const optional = (enabled, action) => enabled ? action : '';
const search = (s, page, label) => '<div class="list-tools"><label class="search">' + icon('search', 17) +
  '<input type="search" data-search="' + page + '" aria-label="' + esc(label) + '" placeholder="' + esc(label) + '" value="' + esc(s.search[page] ?? '') +
  '" autocomplete="off" enterkeyhint="search" spellcheck="false"></label></div>';
const foldSearch = value => String(value ?? '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '')
  .toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
function oneEditApart(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return edits + Number(i < a.length || j < b.length) <= 1;
}
const filtered = (s, page, rows, lookup) => {
  const tokens = foldSearch(s.search[page] ?? '').split(/\\s+/).filter(Boolean);
  if (!tokens.length) return rows;
  return rows.map((row, index) => {
    const fields = lookup(row).map(foldSearch).filter(Boolean);
    const words = fields.flatMap(value => value.split(/\\s+/));
    let score = 0;
    const matches = tokens.every(token => {
      const exactWord = words.includes(token);
      const exactPhrase = fields.some(value => value.includes(token));
      if (exactWord) score += 6;
      else if (exactPhrase) score += 4;
      else if (token.length >= 5 && /[a-z]/.test(token) && words.some(word => oneEditApart(token, word))) score += 1;
      else return false;
      return true;
    });
    if (matches && fields.some(value => value.includes(tokens.join(' ')))) score += 8;
    return { row, index, score, matches };
  }).filter(result => result.matches)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(result => result.row);
};
function paged(s, key, rows, headings, cells, noRows) {
  const pageSize = 40;
  const last = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(s.pageNumbers?.[key] ?? 1, last);
  const offset = (current - 1) * pageSize;
  if (!rows.length) return table(headings, [], noRows);
  const page = table(headings, rows.slice(offset, offset + pageSize).map(cells));
  if (last === 1) return page;
  const navigate = (direction, target, enabled) => '<button type="button" class="btn secondary" data-action="list-page" data-id="' + esc(key) +
    '" data-page="' + target + '"' + (enabled ? '' : ' disabled') + '>' + direction + '</button>';
  return page + '<div class="pagination"><span>' + number(offset + 1) + '–' + number(Math.min(offset + pageSize, rows.length)) +
    ' of ' + number(rows.length) + '</span><div>' + navigate('Previous', current - 1, current > 1) + navigate('Next', current + 1, current < last) + '</div></div>';
}
const metric = (label, value, annotation, glyph, tone, detail = '') => '<div class="metric"><div class="metric-top"><span>' + esc(label) +
  '</span><span class="metric-icon ' + tone + '">' + icon(glyph, 18) + '</span></div><strong>' + esc(value) + '</strong><div class="metric-note">' + detail + esc(annotation) + '</div></div>';

export function login(session, error = '') {
  return '<div class="login-shell"><section class="login-brand"><div class="login-mark"><img src="/favicon.svg" alt=""><span>ValueFindr</span></div>' +
    '<div class="login-message"><span>South African resale intelligence</span><h1>Know what<br>it’s worth.</h1><p>Compare asking prices, track verified sales and make better resale decisions.</p></div><div class="login-region">' + icon('pin') + 'South Africa · ZAR</div></section>' +
    '<section class="login-main"><div class="login-card"><h2>Sign in to ValueFindr</h2><p>Access your market and branch workspace.</p>' +
    '<form id="login-form">' + field('email', 'Email address', { type: 'email', required: true, placeholder: 'you@business.co.za' }) +
    field('password', 'Password', { type: 'password', required: true, placeholder: 'Enter your password' }) +
    '<p class="form-error" role="alert">' + esc(error) + '</p><button type="submit" class="btn primary login-submit">Sign in ' + icon('arrow') +
    '</button></form><div class="google-signup">' + (session.googleEnabled ?
      '<a class="btn secondary" href="/api/auth/google/start">Continue with Google</a>' :
      '<p class="setup-status">Google sign-up is available after server setup.</p>') + '</div>' +
    (session.demoLogin ? '<div class="demo-login"><p>Explore with a sample South African dataset.</p>' + button('Open demo workspace', 'demo-login', 'eye', 'secondary') + '</div>' : '') + '</div></section></div>';
}

export function shell(s, content) {
  const initials = s.user.email.split('@')[0].split(/[.\-_]/).map(part => part[0]).join('').slice(0, 2).toUpperCase();
  return '<div class="shell"><aside id="sidebar" class="sidebar"><a class="brand" href="#dashboard"><img src="/favicon.svg" alt=""><span>ValueFindr<small>RESALE INTELLIGENCE</small></span></a>' +
    '<div class="navigation">' + nav.map(([group, links]) => '<div class="nav-group"><div class="nav-label">' + group + '</div>' +
    links.filter(([id]) => (id !== 'settings' || s.user.role === 'admin') && (id !== 'uploads' || s.edit)).map(([id, label, glyph]) =>
      '<a href="#' + id + '" class="nav-link' + (s.page === id ? ' current' : '') + '"' + (s.page === id ? ' aria-current="page"' : '') + '>' + icon(glyph, 17) + '<span>' + esc(workspaceTitle(s, id)) + '</span></a>').join('') + '</div>').join('') + '</div>' +
    '<div class="sidebar-footer"><span class="workspace-icon">' + icon('store', 17) + '</span><div><strong>' +
    esc(s.user.branch_name === 'Cash Converters Springs Mall' ? 'Springs Mall' : s.user.branch_name) + '</strong><small>' +
    esc([s.user.reference, s.user.province].filter(Boolean).join(' · ')) + '</small></div></div></aside>' +
    '<div class="main"><header class="topbar"><div class="breadcrumb"><button type="button" class="icon-button mobile-menu" data-action="menu" aria-label="Toggle navigation" aria-expanded="false" aria-controls="sidebar">' + icon('menu', 21) + '</button><span class="workspace-label">' + icon('pin', 15) + 'South Africa <i></i> ZAR</span><strong class="mobile-title">' + esc(workspaceTitle(s, s.page)) +
    '</strong></div><div class="top-actions">' +
    (s.demoEnabled ? '<button class="mode ' + (s.mode === 'demo' ? 'sample' : 'live') + '" type="button" data-action="mode">' + (s.mode === 'demo' ? 'Demo mode' : 'Live workspace') + icon('chevron', 12) + '</button>' : '') +
    '<button type="button" class="avatar" data-action="account" aria-label="Account for ' + esc(s.user.email) + '">' + esc(initials) + '</button></div></header>' +
    '<main id="content">' + content + '</main></div></div>';
}

const dashboardFilters = s => {
  const f = s.filters;
  const dropdown = (name, label, values, all, value) => field(name, label, { items: options(values, all), value });
  return '<form id="dashboard-filters" class="filter-bar">' + icon('calendar', 17) +
    field('days', 'Date range', { items: [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['60', 'Last 60 days'], ['90', 'Last 90 days'], ['all', 'All dates']], value: f.days }) +
    dropdown('province', 'Province', s.data.options.provinces, 'All provinces', f.province) +
    dropdown('city', 'City', [...new Set([...s.data.listings, ...s.data.transactions.filter(row => !row.branch_id)].filter(row => !f.province || f.province === row.province).map(row => row.city))].sort(), 'All cities', f.city) +
    dropdown('source', 'Marketplace', s.data.sources.map(row => [row.id, row.name]), 'All marketplaces', f.source) +
    (f.advanced ? dropdown('category', 'Category', s.data.options.categories, 'All categories', f.category) +
      dropdown('brand', 'Brand', [...new Set(s.data.products.map(row => row.brand))].sort(), 'All brands', f.brand) +
      dropdown('condition', 'Condition', s.data.options.conditions, 'All conditions', f.condition) : '') +
    button(f.advanced ? 'Fewer filters' : 'More filters', 'filters', 'filter', 'secondary') + '</form>';
};

export function dashboardData(s) {
  const f = s.filters;
  const { data } = s;
  const within = (value, age = f.days) => age === 'all' || between(value, data.today) < Number(age);
  const products = data.products.filter(row => (!f.category || row.category === f.category) && (!f.brand || row.brand === f.brand));
  const ids = new Set(products.map(row => row.id));
  const physical = row => ids.has(row.product_id) && (!f.province || row.province === f.province) &&
    (!f.city || row.city === f.city) && (!f.condition || row.condition === f.condition);
  const listings = data.listings.filter(row => physical(row) && (!f.source || row.source_id === f.source));
  const listingIds = new Set(listings.map(row => row.id));
  const usedIds = new Set(listings.filter(row => row.kind !== 'new retail').map(row => row.id));
  const sales = data.transactions.filter(row => !row.branch_id && physical(row) && (!f.source || listingIds.has(row.listing_id)));
  return { products, listings: listings.filter(row => within(row.last_seen)), sales: sales.filter(row => within(row.sale_date)), allSales: sales,
    history: data.history.filter(row => usedIds.has(row.listing_id)) };
}

function dealRows(s, listings, sales) {
  const group = row => JSON.stringify([row.product_id, row.condition, row.province]);
  const groupedPrices = new Map();
  for (const sale of sales) {
    if (between(sale.sale_date, s.data.today) > 180) continue;
    const key = group(sale);
    if (!groupedPrices.has(key)) groupedPrices.set(key, []);
    groupedPrices.get(key).push(sale.actual);
  }
  const estimates = new Map();
  for (const [key, prices] of groupedPrices) {
    if (prices.length >= 2) estimates.set(key, { estimate: Math.round(median(prices) / 1000) * 1000, matches: prices.length });
  }
  const products = new Map(s.data.products.map(row => [row.id, row]));
  const candidates = [];
  for (const row of listings) {
    if (row.status !== 'active' || row.kind === 'new retail') continue;
    const value = estimates.get(group(row));
    if (!value || value.estimate <= row.price) continue;
    candidates.push({ listing: row, ...value, gross: value.estimate - row.price, product: products.get(row.product_id) });
  }
  return candidates.sort((a, b) => b.gross - a.gross);
}

const dealTable = candidates => table(['Product', 'Marketplace', 'Asking price', 'Estimated resale', 'Gross spread', ''], candidates.map(({ listing, estimate, gross, matches, product }) => [
  productCell(product), cell(listing.source_name, listing.city), '<strong>' + rand(listing.price) + '</strong>',
  cell(rand(estimate), matches + ' provincial sale samples'), '<strong class="positive">+' + rand(gross) + '</strong>',
  actionCell('Value', 'value-product', listing.product_id)
]), 'No opportunities match these filters');

export function dashboard(s) {
  const { data, mode } = s;
  const view = dashboardData(s);
  const active = view.listings.filter(row => row.status === 'active');
  const used = active.filter(row => row.kind !== 'new retail');
  const counts = new Map();
  const productLookup = new Map(data.products.map(row => [row.id, row]));
  const listingLookup = new Map(view.listings.map(row => [row.id, row]));
  for (const sale of view.sales) counts.set(sale.product_id, (counts.get(sale.product_id) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || productLookup.get(a[0]).name.localeCompare(productLookup.get(b[0]).name)).slice(0, 4);
  const opportunities = dealRows(s, used, view.allSales).slice(0, 4);
  const regions = [...new Set([...used, ...view.sales].map(row => row.province))].sort();
  const configured = data.sources.filter(source => source.id !== 'manual' && source.enabled);
  const byCategory = new Map();
  for (const [id, count] of counts) {
    const category = productLookup.get(id)?.category;
    byCategory.set(category, (byCategory.get(category) ?? 0) + count);
  }
  const latest = new Map();
  const reductions = [];
  for (const item of view.history) {
    const newer = latest.get(item.listing_id);
    if (newer === undefined) latest.set(item.listing_id, item);
    else if (newer && between(newer.observed_at, data.today) < Number(s.filters.days === 'all' ? Infinity : s.filters.days)) {
      if (newer.price < item.price) reductions.push({ ...newer, previous: item.price });
      latest.set(item.listing_id, null);
    }
  }
  return header('Market dashboard', 'A clear view of South Africa’s second-hand market.', conditional(s, 'Capture listing', 'new-listing')) +
    (mode === 'demo' ? '<div class="sample-strip">' + icon('eye', 17) + '<strong>Demo workspace</strong><span>Illustrative South African prices and simulated sales</span></div>' : '') +
    dashboardFilters(s) +
    '<div class="metrics">' +
    metric('Products tracked', number(view.products.length), 'Catalogued variants', 'boxes', 'purple') +
    metric('Active listings', number(active.length), number(view.listings.length) + ' listings in this view', 'tag', 'blue') +
    metric(mode === 'demo' ? 'Simulated sales' : 'Confirmed sales', number(view.sales.length), mode === 'demo' ? 'Illustrative transaction records' : 'Evidence-backed market transactions', 'shield', 'mint') +
    metric('Avg. asking price', rand(mean(used.map(row => row.price))), (mode === 'demo' ? 'Avg. demo sale ' : 'Avg. confirmed sale ') + rand(mean(view.sales.map(row => row.actual))), 'chart', 'peach') +
    '</div><div class="dashboard-grid">' +
    panel('Market price activity', 'Median second-hand asking and sale prices by period', '<div class="legend"><span><i class="key asking"></i>Asking price</span><span><i class="key sold"></i>' +
      (mode === 'demo' ? 'Simulated sale' : 'Confirmed sale') + '</span></div><div class="chart-area"><canvas id="price-chart" role="img" aria-label="Median asking prices and ' +
      (mode === 'demo' ? 'simulated' : 'confirmed') + ' sale prices over time"></canvas><div id="chart-detail" class="chart-detail" hidden></div></div>', badge(mode === 'demo' ? 'Demo data' : 'Market data', 'purple')) +
    panel('Most sold products', 'Ranked by ' + (mode === 'demo' ? 'simulated' : 'confirmed') + ' sales', top.length ? '<div class="demand-list">' + top.map(([id, count]) => {
      const product = productOf(s, id);
      return '<div class="demand-row">' + productCell(product) + badge(count + ' sales', 'mint') + '</div>';
    }).join('') + '</div>' : empty('No sales in this view'), headLink('View sales', 'sales')) +
    '</div><div class="section-gap">' +
    panel('Buying opportunities', 'Gross spread based on provincial sales · before costs', dealTable(opportunities), headLink('View all', 'deals')) +
    '</div><div class="dashboard-grid section-gap">' +
    panel('Regional comparison', 'Median prices by province', table(['Province', 'Active used listings', 'Median asking', 'Median sale'], regions.map(region => {
      const regionAsks = used.filter(row => row.province === region);
      return [esc(region), number(regionAsks.length), rand(median(regionAsks.map(row => row.price))), rand(median(view.sales.filter(row => row.province === region).map(row => row.actual)))];
    }), 'No provincial records in this view')) +
    panel('Source health', 'Authorised feed status', '<div class="demand-list"><div class="demand-row">' + cell('Marketplace feeds', data.sources.filter(source => source.id !== 'manual').length + ' sources registered') +
      badge(configured.length + ' enabled', configured.length ? 'mint' : 'slate') + '</div><div class="demand-row">' +
      cell('Last successful collection', day(configured.map(source => source.last_success ?? '').sort().at(-1))) +
      badge(configured.some(source => source.last_error) ? 'Review needed' : configured.length ? 'Monitoring' : 'Feeds disabled', configured.some(source => source.last_error) ? 'peach' : 'slate') +
      '</div></div>', headLink('View sources', 'sources')) + '</div><div class="dashboard-grid section-gap">' +
    panel('Latest price reductions', 'Most recent observed decrease per listing', table(['Product', 'Previous ask', 'Latest ask', 'Observed'], reductions.slice(0, 5).map(row => {
      const listing = listingLookup.get(row.listing_id) ?? data.listings.find(item => item.id === row.listing_id);
      return [cell(listing.title, listing.source_name), rand(row.previous), '<strong>' + rand(row.price) + '</strong>', day(row.observed_at)];
    }), 'No recent price reductions'), headLink('View history', 'history')) +
    panel('Sales by category', mode === 'demo' ? 'Simulated transactions by category' : 'Confirmed transactions by category',
      table(['Category', 'Sales'], [...byCategory.entries()].sort((a, b) => b[1] - a[1]).map(([category, count]) => [esc(category), number(count)]), 'No category sales in this view')) + '</div>';
}

export function chartSeries(s) {
  const view = dashboardData(s);
  const history = view.history.map(row => [between(row.observed_at, s.data.today), row.price]);
  const sales = view.sales.map(row => [between(row.sale_date, s.data.today), row.actual]);
  const days = s.filters.days === 'all' ?
    [history, sales].reduce((longest, rows) => rows.reduce((max, [elapsed]) => Math.max(max, elapsed + 1), longest), 30) : Number(s.filters.days);
  const span = Math.ceil(days / 6);
  const bins = rows => {
    const buckets = Array.from({ length: 6 }, () => []);
    for (const [elapsed, price] of rows) {
      if (elapsed >= 0 && elapsed < days) buckets[5 - Math.floor(elapsed / span)].push(price);
    }
    return buckets;
  };
  const ask = bins(history), sold = bins(sales);
  const today = Date.parse(s.data.today);
  return ask.map((prices, index) => {
    const date = new Date(today - (5 - index) * span * 86400000).toISOString();
    return { label: shortDay(date), ask: median(prices), sold: median(sold[index]) };
  });
}

export function products(s) {
  const rows = filtered(s, 'products', s.data.products, p => [p.name, p.brand, p.storage, p.category, p.model_number, p.ean]);
  const query = (s.search.products ?? '').trim();
  const summary = query ? number(rows.length) + (rows.length === 1 ? ' product match' : ' product matches') + ' for “' + esc(query) + '”' :
    number(rows.length) + (rows.length === 1 ? ' product in catalogue' : ' products in catalogue');
  return header('Product database', 'Catalogue exact variants, specifications and conditions.', button('Match product', 'match', 'search', 'secondary') + conditional(s, 'Add product', 'new-product')) +
    '<section class="panel">' + search(s, 'products', 'Try “iPhone 11 128 GB”, a brand, model or barcode') +
    '<p class="search-summary" role="status">' + summary + ' · searches across product name, brand, storage, category, model and barcode</p>' +
    paged(s, 'products', rows, ['Product', 'Category', 'Model number', 'Barcode', 'Condition', ''], row => [
      productCell(row), esc(row.category), esc(row.model_number || '—'), esc(row.ean || '—'), badge(row.condition), actionCell('Details', 'view-product', row.id)
    ], 'No products found') + '</section>';
}

export function listings(s) {
  const rows = filtered(s, 'listings', s.data.listings, row => [row.title, row.source_name, row.city, row.status, row.condition]);
  return header('Marketplace listings', 'Track asking prices, listing status and source provenance.', conditional(s, 'Capture listing', 'new-listing')) +
    '<section class="panel">' + search(s, 'listings', 'Search listings, marketplaces or cities') + paged(s, 'listings', rows, ['Listing', 'Marketplace', 'Location', 'Asking price', 'Status', 'Last observed', ''], row => [
      cell(row.title, row.condition), esc(row.source_name), cell(row.city, row.province), '<strong>' + rand(row.price) + '</strong>',
      statusBadge(row.status), day(row.last_seen), actionCell(s.edit && (s.marketAdmin || row.owner_org) ? 'Open' : 'View', 'view-listing', row.id)
    ], 'No listings found') + '</section>';
}

export function history(s) {
  const map = new Map(s.data.listings.map(row => [row.id, row]));
  const rows = filtered(s, 'history', s.data.history, row => [map.get(row.listing_id)?.title, map.get(row.listing_id)?.source_name, row.listing_id]);
  return header('Price history', 'An append-only record of observed asking-price changes.') +
    '<section class="panel">' + search(s, 'history', 'Search by listing or marketplace') + paged(s, 'history', rows, ['Listing', 'Marketplace', 'Observation date', 'Asking price', ''], row => {
      const listing = map.get(row.listing_id);
      return [cell(listing?.title), esc(listing?.source_name), day(row.observed_at), '<strong>' + rand(row.price) + '</strong>', actionCell('View listing', 'view-listing', row.listing_id)];
    }, 'No asking-price observations found') + '</section>';
}

export function sales(s) {
  const rows = filtered(s, 'sales', s.data.transactions, row => [nameOf(s.data, row.product_id), row.city, row.source, row.method, row.branch_id ? 'private' : 'market']);
  return header('Verified sales', s.mode === 'demo' ? 'Simulated evidence records for the demo workspace.' : 'Completed transactions supported by recorded evidence.', conditional(s, 'Record sale', 'new-sale')) +
    '<section class="panel">' + search(s, 'sales', 'Search sales, city or evidence method') + paged(s, 'sales', rows, ['Product', 'Scope', 'Verification', 'Sale date', 'Original ask', 'Actual sale', ''], row => [
      productCell(productOf(s, row.product_id), row.city), badge(row.branch_id ? 'Private branch' : 'Market', row.branch_id ? 'purple' : 'slate'),
      cell(row.method, row.source), day(row.sale_date), rand(row.advertised), '<strong>' + rand(row.actual) + '</strong>', actionCell('Details', 'view-sale', row.id)
    ], 'No sale records found') + '</section>';
}

export function valuePage(s) {
  const v = s.value;
  const vals = s.valueInputs;
  const result = v ? '<div class="metrics value-metrics">' +
    metric('Estimated resale', rand(v.resale), v.basis, 'chart', 'purple') +
    metric('Buying ceiling', rand(v.ceiling), v.margin + '% target gross margin', 'tag', 'blue') +
    metric('Profit at the ceiling', rand(v.grossProfit), v.grossMargin == null ? 'Insufficient evidence' : v.grossMargin + '% gross margin', 'activity', 'mint') +
    metric('Real Value Score', v.score == null ? '—' : v.score + ' / 100', v.confidence + ' confidence · v' + v.version, 'shield', 'peach') + '</div>' +
    '<div class="dashboard-grid">' + panel('Comparable evidence', s.mode === 'demo' ? 'Simulated evidence only' : 'Asking and confirmed sales tracked separately',
      '<dl class="facts">' + [['New retail median', rand(v.newRetail)], ['Asking prices: low / median / high', [v.asking.low, v.asking.median, v.asking.high].map(a => rand(a)).join(' / ')],
        ['Average asking price', rand(v.asking.mean)], ['Comparable asking prices', v.asking.count], [s.mode === 'demo' ? 'Simulated sales' : 'Confirmed sales', v.confirmed.count],
        [s.mode === 'demo' ? 'Simulated sale median' : 'Confirmed median', rand(v.confirmed.median)],
        [s.mode === 'demo' ? 'Simulated sale average' : 'Confirmed average', rand(v.confirmed.mean)], ['Observed demand', v.demand]].map(([title, value]) =>
        '<div><dt>' + esc(title) + '</dt><dd>' + esc(value) + '</dd></div>').join('') + '</dl>') +
      panel('Score breakdown', 'Points awarded for each component', '<div class="demand-list">' + v.components.map(row =>
        '<div class="demand-row">' + cell(row.label) + badge(v.score == null ? '—' : row.points + ' / ' + row.max, 'purple') + '</div>').join('') + '</div>') + '</div>' :
    panel('Valuation result', '', empty('Select a product to calculate its value', 'Compare recent evidence by condition and location.'));
  const valueForm = '<form id="value-form"><div class="form-grid">' +
    field('product_id', 'Product', { items: options(s.data.products.map(product => [product.id, product.name + (product.storage ? ' · ' + product.storage : '')])), value: vals.product_id, required: true }) +
    field('province', 'Province', { items: options(s.data.options.provinces, 'Nationwide'), value: vals.province }) +
    field('city', 'City', { value: vals.city, placeholder: 'All cities' }) +
    field('condition', 'Condition', { items: options(s.data.options.conditions, 'All conditions'), value: vals.condition }) +
    moneyField('costs', 'Total additional costs (ZAR)', { value: vals.costs }) +
    field('margin', 'Target gross margin (%)', { type: 'number', min: 0, max: 100, value: vals.margin, placeholder: 'Use buying rule' }) +
    '</div><p class="form-error" role="alert"></p><div class="form-actions"><button class="btn primary" type="submit" value="calculate">' + icon('calculator', 16) +
    'Calculate value</button>' + (s.edit ? '<button class="btn secondary" type="submit" value="save">Calculate and save</button>' : '') + '</div></form>';
  return header('Valuation engine', 'Find a resale estimate, buying ceiling and explainable Real Value Score.', button('Saved valuations', 'snapshots', 'history', 'secondary')) +
    panel('Product and market', 'Choose the comparables and buying assumptions.', '<div class="panel-form">' + valueForm + '</div>') + '<div class="section-gap">' + result + '</div>' +
    '<div class="section-gap">' + panel('Buying calculator', 'Model a purchase with your own price and costs.', '<form id="calculator" class="panel-form"><div class="form-grid">' +
      moneyField('resale', 'Intended resale (ZAR)', { required: true, min: '.01' }) + moneyField('purchase', 'Purchase price (ZAR)', { required: true }) +
      moneyField('repair', 'Repair (ZAR)') + moneyField('cleaning', 'Cleaning (ZAR)') + moneyField('transport', 'Transport (ZAR)') +
      moneyField('other', 'Other expenses (ZAR)') + field('margin', 'Target gross margin (%)', { type: 'number', min: 0, max: 100, value: 35, required: true }) +
      '</div><div class="form-actions"><button type="submit" class="btn secondary">' + icon('calculator', 16) + 'Calculate profit</button></div><div id="profit-result"></div></form>') + '</div>';
}

export function deals(s) {
  const rows = dealRows(s, s.data.listings.filter(row => between(row.last_seen, s.data.today) <= 90), s.data.transactions.filter(row => !row.branch_id));
  const stages = new Map(s.data.opportunities.map(row => [row.listing_id, row.stage]));
  const stageCell = id => {
    const stage = stages.get(id);
    return stage ? badge(stage[0].toUpperCase() + stage.slice(1), 'purple') : '—';
  };
  const open = id => actionCell('Review', 'review-deal', id);
  return header('Deal finder', 'Find active listings below the estimated provincial resale price.') +
    panel('Comparable opportunities', 'Requires at least two recent provincial sale records in the same condition. Gross spread is before costs.',
      paged(s, 'deals', rows, ['Product', 'Marketplace', 'Asking price', 'Estimated resale', 'Gross spread', 'Stage', ''], row => [
        productCell(row.product), cell(row.listing.source_name, row.listing.city), rand(row.listing.price), rand(row.estimate),
        '<strong class="positive">+' + rand(row.gross) + '</strong>', stageCell(row.listing.id), open(row.listing.id)
      ], 'No comparable opportunities')) +
    '<div class="section-gap">' + panel('Tracked opportunities', 'Private branch workflow', paged(s, 'tracked', s.data.opportunities, ['Listing', 'Asking price', 'Stage', 'Last updated', ''],
      row => {
        const listing = s.data.listings.find(item => item.id === row.listing_id);
        return [cell(listing.title, listing.source_name), rand(listing.price), stageCell(listing.id), day(row.updated_at), open(listing.id)];
      }, 'No tracked opportunities')) + '</div>';
}

export function benchmark(s) {
  const byStock = new Map(s.data.transactions.map(row => [row.id, row]));
  const report = s.benchmark;
  const filters = report?.filters ?? { from: '', to: s.data.today, category: '' };
  const download = new URLSearchParams({ ...filters, mode: s.mode });
  const downloadLink = '<a class="btn secondary" href="/api/reports/benchmark-performance?' + esc(download.toString()) + '">' + icon('download', 16) + 'Export performance</a>';
  const before = value => value && value <= filters.to;
  const period = value => before(value) && (!filters.from || value >= filters.from);
  const productLookup = new Map(s.data.products.map(row => [row.id, row]));
  const inventory = s.data.inventory.filter(row => {
    if (!before(row.purchase_date) || (filters.category && productLookup.get(row.product_id)?.category !== filters.category)) return false;
    const sale = byStock.get(row.transaction_id);
    return !before(sale?.sale_date) || period(row.purchase_date) || period(sale?.sale_date);
  });
  const rows = (list, emptyText) => table(['', 'Sold', 'Revenue', 'Gross profit', 'Margin'], list.map(row =>
    [esc(row.label), number(row.sold), rand(row.revenue), rand(row.profit), row.margin == null ? '—' : esc(row.margin + '%')]), emptyText);
  const gross = report?.totals;
  return header(workspaceTitle(s, 'benchmark'), [s.user.reference, s.user.city, s.user.province].filter(Boolean).join(' · '),
    downloadLink + conditional(s, 'Record purchase', 'new-stock')) +
    '<div class="private-strip">' + icon('shield', 17) + 'Private branch records' + (s.mode === 'demo' ? ' · Demo data' : '') + '</div>' +
    (!s.user.province && s.user.role === 'admin' ? '<div class="sample-strip">Set your workspace location before recording stock sales. ' + headLink('Open settings', 'settings') + '</div>' : '') +
    '<form id="benchmark-filters" class="filter-bar">' + field('from', 'Start date', { type: 'date', value: filters.from, max: s.data.today }) +
    field('to', 'End date', { type: 'date', value: filters.to, max: s.data.today, required: true }) +
    field('category', 'Category', { items: options(s.data.options.categories, 'All categories'), value: filters.category }) +
    '<button type="submit" class="btn primary">Apply filters</button><p class="form-error" role="alert"></p></form>' +
    '<div class="metrics">' + metric('Stock on hand', gross?.stockCount ?? '—', 'Stock cost ' + rand(gross?.stockCost), 'boxes', 'blue') +
    metric('Sold items', gross?.sold ?? '—', 'Revenue ' + rand(gross?.revenue), 'receipt', 'purple') +
    metric('Gross profit', rand(gross?.profit), gross?.margin == null ? 'After additional costs' : gross.margin + '% gross margin', 'chart', 'mint') +
    metric('Average days held', gross?.averageDays ?? '—', gross?.priceRealisation == null ? 'On sold inventory' : gross.priceRealisation + '% of expected sale value', 'history', 'peach') + '</div>' +
    '<div class="dashboard-grid">' + panel('Monthly performance', 'Sales recorded within the selected dates', rows(report?.byMonth ?? [], 'No monthly sales')) +
    panel('Stock ageing', 'Stock on hand as of the end date', table(['Age', 'Items', 'Cost including expenses'], (report?.aging ?? []).map(row =>
      [esc(row.label), number(row.count), rand(row.cost)]), 'No ageing data')) + '</div><div class="section-gap">' +
    panel('Category performance', 'Gross margin weighted by sales revenue', rows(report?.byCategory ?? [], 'No category sales')) + '</div><div class="section-gap">' +
    panel('Purchase and sales ledger', 'Open stock at the end date and purchases or sales within the period',
      paged(s, 'benchmark', inventory, ['Product', 'Purchased', 'Purchase price', 'Expected resale', 'Actual sale', 'Gross profit', 'Margin', 'Days held', ''], row => {
      const transaction = byStock.get(row.transaction_id);
      const sale = before(transaction?.sale_date) ? transaction : null;
      return [productCell(productLookup.get(row.product_id), row.condition), day(row.purchase_date), rand(row.purchase), rand(row.expected),
        rand(sale?.actual), rand(sale?.grossProfit), sale ? esc(sale.grossMargin + '%') : '—', sale?.daysHeld ?? '—',
        sale ? badge('Sold', 'mint') : transaction ? badge('Sold after period') : s.edit ? actionCell('Record sale', 'sell-stock', row.id) : badge('In stock')];
    }, 'No branch inventory in this period')) + '</div>';
}

export function sources(s) {
  const controls = s.marketAdmin && s.user.role === 'admin' ? button('Enable configured feeds', 'enable-sources', 'check', 'secondary') +
    optional(s.mode === 'live' && s.data.sources.some(row => row.enabled && row.configured), button('Collect now', 'collect-sources', 'activity')) : '';
  const available = s.data.sources.filter(row => row.id !== 'manual' && row.configured).length;
  return header('Data sources', 'Monitor collection, data quality and last successful updates.') +
    panel('Marketplace connectors', available + ' of ' + (s.data.sources.length - 1) + ' marketplace feeds configured.', table(['Source', 'Type', 'Quality', 'Status', 'Last attempt', 'Last success', 'Notes', ''], s.data.sources.map(row => [
      cell(row.name), esc(row.kind), badge(row.quality, row.quality === 'High' ? 'mint' : 'slate'),
      row.id === 'manual' ? badge('Available', 'mint') : !row.configured ? badge('Awaiting feed', 'peach') : badge(row.enabled ? 'Enabled' : 'Disabled', row.enabled ? 'mint' : 'slate'),
      day(row.last_attempt), day(row.last_success), esc(row.last_error ?? '—'),
      row.id !== 'manual' && (row.configured || row.enabled) && s.marketAdmin && s.user.role === 'admin' ? actionCell(row.enabled ? 'Disable' : 'Enable', 'toggle-source', row.id) : ''
    ])), '<div class="head-actions">' + controls + '</div>');
}

export function reports(s) {
  const exports = [['products', 'Product catalogue', 'Model variants, storage and condition', 'boxes'], ['listings', 'Marketplace listings', 'Asking prices and source attribution', 'tag'],
    ['history', 'Asking-price history', 'Observed price changes for each listing', 'history'], ['sales', 'Verified sales', 'Actual sale prices and verification methods', 'receipt'],
    ['valuations', 'Product valuations', 'Estimates, buying ceilings and confidence', 'calculator'], ['benchmark', 'Branch benchmark', 'Purchases, sale prices, holding time and margins', 'store'],
    ['sources', 'Source collection', 'Connector status and quality ratings', 'layers'], ['opportunities', 'Tracked opportunities', 'Branch opportunity stages and asking prices', 'bolt']];
  return header('Reports', 'Download your market and branch reports.', optional(s.edit, '<a class="btn primary" href="#uploads">' + icon('download', 16) + 'Upload data</a>')) +
    '<div class="report-grid">' + exports.map(([id, name, description, glyph]) => '<article class="panel report"><span class="metric-icon purple">' +
      icon(glyph, 19) + '</span><h2>' + esc(name) + '</h2><p>' + esc(description) + '</p><a class="btn secondary" href="/api/reports/' + id +
      '?mode=' + s.mode + '">' + icon('download', 16) + 'Download CSV</a></article>').join('') + '</div>';
}

export function uploads(s) {
  return header('Data uploads', 'Bring products, listings and verified sales into your workspace.') + uploadForm(s);
}

export function settings(s) {
  return header('Settings', 'Manage your branch access, category margins and audit history.') +
    panel('Workspace details', [s.user.branch_name, s.user.city, s.user.province].filter(Boolean).join(' · '),
      '<div class="panel-form">' + badge(s.user.reference, 'purple') + '</div>', button('Edit location', 'branch', 'pin', 'secondary')) +
    '<div class="dashboard-grid section-gap">' +
    panel('Buying rules', 'The default target gross margin is 35%.', table(['Category', 'Target margin'], s.data.rules.map(row => [esc(row.category), esc(row.margin + '%')]), 'No category overrides'), button('Set margin', 'rule', 'plus', 'secondary')) +
    panel('Branch access', s.user.branch_name, table(['Email', 'Role'], (s.admin?.users ?? []).map(row => [esc(row.email), badge(row.role)])),
      optional(s.marketAdmin, button('Add user', 'new-user', 'plus', 'secondary'))) + '</div><div class="section-gap">' +
    panel('Audit log', 'Recent branch activity', table(['Action', 'Record', 'Date'], (s.admin?.audit ?? []).map(row => [esc(row.action), esc(row.record_id), day(row.created_at)]), 'No recent activity')) +
    '</div><div class="section-gap">' + panel('JSE Signal', 'Experimental module', '<div class="panel-form">' + badge('Disabled') + '</div>') + '</div>';
}
