export const conditions = ['New', 'Like new', 'Used – Good', 'Used – Fair', 'For parts'];
export const provinces = ['Eastern Cape', 'Free State', 'Gauteng', 'KwaZulu-Natal', 'Limpopo', 'Mpumalanga', 'Northern Cape', 'North West', 'Western Cape'];
export const evidenceMethods = ['Receipt', 'Point-of-sale record', 'Payment confirmation', 'Completed-order record'];
export const listingStates = ['active', 'removed', 'expired', 'unavailable', 'unknown'];
export const scoreVersion = '1.0';
export const scoringWeights = Object.freeze({ evidence: 35, demand: 25, upside: 25, condition: 15 });
const businessDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' });
export const today = () => businessDate.format(new Date());
export const now = () => new Date().toISOString();
const DAY = 86_400_000;

export function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

export function clean(value, label, { required = true, max = 180 } = {}) {
  if (value == null && !required) return '';
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) {
    fail(label + ' must be ' + (required ? '1–' : 'at most ') + max + ' characters.');
  }
  return value.trim();
}

export function choice(value, options, label) {
  if (!options.includes(value)) fail('Select a valid ' + label + '.');
  return value;
}

export function money(value, label, { optional = false, zero = false } = {}) {
  if ((value == null || value === '') && optional) return null;
  if (!['string', 'number'].includes(typeof value) || !/^\d{1,7}(\.\d{1,2})?$/.test(String(value))) {
    fail(label + ' must be a valid rand amount with up to two decimal places.');
  }
  const cents = Math.round(Number(value) * 100);
  if (!zero && cents === 0) fail(label + ' must be greater than zero.');
  return cents;
}

export function date(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value)) fail('Enter a valid ' + label + '.');
  const parsed = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== value || value > today()) {
    fail('Enter a valid ' + label + ' on or before today.');
  }
  return value;
}

export const age = (value, asOf = today()) => Math.max(0, Math.floor((Date.parse(asOf.slice(0, 10)) - Date.parse(value.slice(0, 10))) / DAY));

export function link(value, label) {
  const text = clean(value, label, { required: false, max: 1500 });
  if (!text) return '';
  const parsed = URL.parse(text);
  if (!parsed || !['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) fail('Enter a valid web address for ' + label + '.');
  return parsed.href;
}

const fold = value => String(value ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
const searchWords = value => String(value ?? '').normalize('NFKD').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
const oneEditApart = (a, b) => {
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
};
export function rankSearch(rows, query, lookup) {
  const tokens = searchWords(query);
  if (!tokens.length) return rows;
  return rows.map((row, index) => {
    const fields = lookup(row).map(searchWords).filter(words => words.length);
    const words = fields.flat();
    const compactFields = fields.map(value => value.join(''));
    const combined = fields.map(value => value.join(' ')).join(' ');
    const compactCombined = compactFields.join('');
    let score = 0;
    const matches = tokens.every(token => {
      if (words.includes(token)) { score += 6; return true; }
      if (fields.some(value => value.join(' ').includes(token)) || compactFields.some(value => value.includes(token))) {
        score += 4;
        return true;
      }
      if (token.length >= 5 && /[a-z]/.test(token) && words.some(word => oneEditApart(token, word))) {
        score += 1;
        return true;
      }
      return false;
    });
    if (matches && (combined.includes(tokens.join(' ')) || compactCombined.includes(tokens.join('')))) score += 8;
    return { row, index, score, matches };
  }).filter(result => result.matches)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(result => result.row);
}
const storage = value => fold(value).replace(/^(\d+)g$/, '$1gb').replace(/^(\d+)t$/, '$1tb');

export function matchProduct(products, identity) {
  const ean = fold(identity.ean);
  const number = fold(identity.model_number);
  const brand = fold(identity.brand);
  const model = fold(identity.model);
  const capacity = storage(identity.storage);
  const matches = products.filter(product => {
    if (ean && product.ean && fold(product.ean) !== ean) return false;
    if (number && product.model_number && fold(product.model_number) !== number) return false;
    if (brand && fold(product.brand) !== brand) return false;
    if (model && fold(product.model) !== model) return false;
    if (capacity && storage(product.storage) !== capacity) return false;
    if (ean && fold(product.ean) === ean) return true;
    if (number && fold(product.model_number) === number) return !product.storage || Boolean(capacity);
    return Boolean(brand && model && capacity);
  });
  return matches.length === 1 ? matches[0] : null;
}

export function buyingMath(resale, purchase, costs, margin) {
  const grossProfit = resale - purchase - costs;
  return { grossProfit, grossMargin: resale ? Math.round(grossProfit / resale * 1000) / 10 : null,
    ceiling: Math.max(0, Math.floor(resale * (100 - margin) / 100 - costs)) };
}

export function stats(values) {
  if (!values.length) return { count: 0, low: null, mean: null, median: null, high: null };
  const sorted = [...values].sort((a, b) => a - b);
  const midpoint = Math.floor(sorted.length / 2);
  return { count: sorted.length, low: sorted[0], high: sorted.at(-1),
    mean: Math.round(sorted.reduce((sum, price) => sum + price, 0) / sorted.length),
    median: sorted.length % 2 ? sorted[midpoint] : Math.round((sorted[midpoint - 1] + sorted[midpoint]) / 2) };
}

export function valuation({ listings, transactions, province = '', city = '', condition = '', costs = 0, margin = 35, asOf = today() }) {
  const comparable = row => (!condition || row.condition === condition) &&
    (!province || row.province === province) && (!city || row.city.toLowerCase() === city.toLowerCase());
  const asks = listings.filter(row => row.kind !== 'new retail' && row.status === 'active' && comparable(row) && age(row.last_seen, asOf) <= 90);
  const sales = transactions.filter(row => comparable(row) && age(row.sale_date, asOf) <= 180);
  const retail = listings.filter(row => row.kind === 'new retail' && row.status === 'active' &&
    (!province || row.province === province) && (!city || row.city.toLowerCase() === city.toLowerCase()) && age(row.last_seen, asOf) <= 90);
  const asking = stats(asks.map(row => row.price));
  const confirmed = stats(sales.map(row => row.actual));
  const dampedAverage = sales.reduce((result, row) => {
    const weight = 181 - age(row.sale_date, asOf);
    return { total: result.total + row.actual * weight, weight: result.weight + weight };
  }, { total: 0, weight: 0 });
  const basis = sales.length >= 2 ? 'Recency-weighted confirmed sales' :
    sales.length === 1 && asks.length >= 3 ? 'One confirmed sale blended with discounted asking prices' :
    asks.length >= 3 ? 'Median asking price less a 12% negotiation allowance' : 'Insufficient comparable evidence';
  const estimate = sales.length >= 2 ? dampedAverage.total / dampedAverage.weight :
    sales.length === 1 && asks.length >= 3 ? (confirmed.median * .7 + asking.median * .88 * .3) :
    asks.length >= 3 ? asking.median * .88 : null;
  const resale = estimate === null ? null : Math.round(estimate / 1000) * 1000;
  const ceiling = resale === null ? null : buyingMath(resale, 0, costs, margin).ceiling;
  const reliableAsks = asks.reduce((sum, row) => sum + ({ High: 1, Medium: .65, Low: .25 }[row.confidence] ?? .25), 0);
  const recentSales = sales.filter(row => age(row.sale_date, asOf) <= 90).length;
  const confidence = resale === null ? 'Insufficient' : recentSales >= 5 ? 'High' : (recentSales >= 2 || (recentSales >= 1 && reliableAsks >= 2)) ? 'Medium' : 'Low';
  const component = (label, weight, share) => ({ label,
    points: Math.round(scoringWeights[weight] * Math.min(1, Math.max(0, share))), max: scoringWeights[weight] });
  const components = [
    component('Evidence quality', 'evidence', (recentSales * 6 + (sales.length - recentSales) * 2 + reliableAsks) / 35),
    component('Observed sales activity', 'demand', recentSales / Math.max(1, asks.length)),
    component('Margin at the lowest asking price', 'upside', resale && asking.low ? 2 * (resale - asking.low - costs) / resale : 0),
    component('Selected condition', 'condition', ({ New: 15, 'Like new': 14, 'Used – Good': 12, 'Used – Fair': 7, 'For parts': 2 }[condition] ?? 8) / 15)
  ];
  return { asking, confirmed, newRetail: stats(retail.map(row => row.price)).median, resale, ceiling, basis,
    grossProfit: resale === null ? null : buyingMath(resale, ceiling, costs, margin).grossProfit,
    grossMargin: resale === null ? null : buyingMath(resale, ceiling, costs, margin).grossMargin,
    confidence, demand: recentSales >= 5 && recentSales >= asks.length / 2 ? 'High' : recentSales >= 2 ? 'Moderate' : 'Limited evidence',
    score: resale === null ? null : components.reduce((sum, part) => sum + part.points, 0), components, version: scoreVersion };
}

export function csv(rows, columns) {
  const escape = value => {
    if (value == null) return '';
    let text = String(value);
    if (typeof value === 'string' && /^[\u0000-\u0020]*[=+\-@]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  return [columns.join(','), ...rows.map(row => columns.map(column => escape(row[column])).join(','))].join('\r\n') + '\r\n';
}

export function parseCsv(input) {
  const rows = [];
  let row = [], field = '', quoted = false, closed = false;
  const value = input.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  for (let index = 0; index < value.length; index++) {
    const char = value[index];
    if (quoted) {
      if (char === '"' && value[index + 1] === '"') { field += '"'; index++; }
      else if (char === '"') { quoted = false; closed = true; }
      else field += char;
    } else if (char === ',' || char === '\n') {
      row.push(field); field = ''; closed = false;
      if (char === '\n') { if (row.some(Boolean)) rows.push(row); row = []; }
    } else if (char === '"' && !field && !closed) quoted = true;
    else if (closed || char === '"') fail('Invalid CSV quoting.');
    else field += char;
  }
  if (quoted) fail('A quoted CSV field was left open.');
  if (field || row.length || closed) rows.push([...row, field]);
  const headers = rows.shift()?.map(header => header.trim());
  if (!headers?.length || new Set(headers).size !== headers.length || rows.some(item => item.length !== headers.length)) fail('CSV headers and column counts must be consistent.');
  if (!rows.length || rows.length > 1000) fail('CSV imports must contain 1–1,000 data rows.');
  return rows.map(item => Object.fromEntries(headers.map((header, index) => [header, item[index]])));
}
