import { age, choice, date, fail, today } from './domain.mjs';
import { categories } from './store.mjs';

export async function benchmarkLedger(tx, demo, user, category) {
  return tx.all('SELECT i.id, i.product_id, p.name AS product_name, p.category, i.condition, i.purchase_date, i.purchase, i.expected, i.costs AS purchase_costs, i.demo, t.sale_date, t.actual, t.costs AS sale_costs ' +
    'FROM inventory i JOIN products p ON p.id = i.product_id LEFT JOIN transactions t ON t.id = i.transaction_id AND t.branch_id = i.branch_id ' +
    'WHERE i.branch_id = ? AND i.demo = ?' + (category ? ' AND p.category = ?' : '') + ' ORDER BY i.purchase_date DESC, i.id',
    user.branch_id, demo, ...(category ? [category] : []));
}

export function benchmarkFilters(query) {
  const from = query.get('from') ? date(query.get('from'), 'start date') : '';
  const to = query.get('to') ? date(query.get('to'), 'end date') : today();
  if (from && from > to) fail('Start date must be on or before the end date.');
  const category = query.get('category') ? choice(query.get('category'), categories, 'category') : '';
  return { from, to, category };
}

export function benchmarkPerformance(rows, { from = '', to = today(), category = '' } = {}) {
  const inPeriod = value => value && (!from || value >= from) && value <= to;
  const average = (numerator, count) => count ? Math.round(numerator / count) : null;
  const percent = (numerator, denominator) => denominator ? Math.round(1000 * numerator / denominator) / 10 : null;
  const totals = { purchased: 0, sold: 0, revenue: 0, profit: 0, holdingDays: 0,
    expectedSold: 0, stockCount: 0, stockCost: 0, expectedStock: 0 };
  const byCategory = new Map();
  const byMonth = new Map();
  const aging = [
    { label: '0–29 days', count: 0, cost: 0 }, { label: '30–59 days', count: 0, cost: 0 },
    { label: '60–89 days', count: 0, cost: 0 }, { label: '90+ days', count: 0, cost: 0 }
  ];
  for (const row of rows) {
    if (category && row.category !== category) continue;
    if (inPeriod(row.purchase_date)) totals.purchased++;
    if (row.purchase_date <= to && (!row.sale_date || row.sale_date > to)) {
      const cost = row.purchase + row.purchase_costs;
      const bucket = aging[Math.min(3, Math.floor(age(row.purchase_date, to) / 30))];
      bucket.count++;
      bucket.cost += cost;
      totals.stockCount++;
      totals.stockCost += cost;
      totals.expectedStock += row.expected;
    }
    if (!inPeriod(row.sale_date)) continue;
    const profit = row.actual - row.purchase - row.sale_costs;
    totals.sold++;
    totals.revenue += row.actual;
    totals.profit += profit;
    totals.expectedSold += row.expected;
    totals.holdingDays += age(row.purchase_date, row.sale_date);
    const addSale = (groups, key) => {
      if (!groups.has(key)) groups.set(key, { label: key, sold: 0, revenue: 0, profit: 0 });
      const group = groups.get(key);
      group.sold++;
      group.revenue += row.actual;
      group.profit += profit;
    };
    addSale(byMonth, row.sale_date.slice(0, 7));
    addSale(byCategory, row.category);
  }
  const format = groups => [...groups.values()].sort((a, b) => a.label.localeCompare(b.label)).map(row => ({
    ...row, margin: percent(row.profit, row.revenue)
  }));
  return { filters: { from, to, category }, totals: { ...totals, margin: percent(totals.profit, totals.revenue),
    priceRealisation: percent(totals.revenue, totals.expectedSold), averageDays: average(totals.holdingDays, totals.sold) },
    byCategory: format(byCategory), byMonth: format(byMonth), aging };
}
