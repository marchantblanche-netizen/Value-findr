import { insert } from './store.mjs';

const examples = [
  ['iphone14', 'Apple iPhone 14', 'Apple', 'iPhone 14', 'Mobile Phones', '128 GB', 'A2882', 6699, 5900, 'phone'],
  ['ps5', 'Sony PlayStation 5', 'Sony', 'PlayStation 5', 'Gaming', '825 GB', 'CFI-1216A', 7799, 7050, 'gamepad'],
  ['latitude', 'Dell Latitude 5420', 'Dell', 'Latitude 5420', 'Computers', '256 GB', 'P137G', 4599, 3899, 'laptop'],
  ['airpods', 'Apple AirPods Pro 2', 'Apple', 'AirPods Pro 2', 'Audio', '', 'A3048', 2999, 2550, 'headphones'],
  ['galaxy', 'Samsung Galaxy S23', 'Samsung', 'Galaxy S23', 'Mobile Phones', '256 GB', 'SM-S911B', 6299, 5600, 'phone'],
  ['switch', 'Nintendo Switch OLED', 'Nintendo', 'Switch OLED', 'Gaming', '64 GB', 'HEG-001', 4399, 3850, 'gamepad'],
  ['macbook', 'Apple MacBook Air M1', 'Apple', 'MacBook Air M1', 'Computers', '256 GB', 'A2337', 8899, 8150, 'laptop'],
  ['jbl', 'JBL Flip 6', 'JBL', 'Flip 6', 'Audio', '', 'JBLFLIP6', 1599, 1420, 'headphones']
];
const markets = ['facebook', 'cash-crusaders', 'gumtree', 'cash-converters', 'bob-shop'];
const places = [['Gauteng', 'Springs'], ['Gauteng', 'Johannesburg'], ['Western Cape', 'Cape Town'], ['Gauteng', 'Pretoria'], ['KwaZulu-Natal', 'Durban']];
const earlier = days => new Date(Date.now() - days * 864e5).toISOString();

export async function seedDemo(tx, branch) {
  for (const [index, [id, name, brand, model, category, storage, number, asking, sold]] of examples.entries()) {
    const timestamps = { created_at: earlier(70), updated_at: earlier(2) };
    const condition = 'Used – Good';
    await insert(tx, 'products', { id, name, brand, model, category, subcategory: '', model_number: number, ean: '',
      storage, colour: '', specifications: '', image_url: '', description: '', condition, demo: 1, ...timestamps });
    for (let n = 0; n < 13; n++) {
      const [province, city] = places[(index + n) % places.length];
      const source = n === 11 ? 'takealot' : n === 12 ? 'makro' : markets[(n + index) % markets.length];
      const listing = 'listing-' + id + '-' + n;
      const price = Math.round(asking * (n >= 11 ? 1.45 : .54 + n * .071) / 50) * 5000;
      const first_seen = earlier(43 - n * 3 + index % 4);
      const last_seen = earlier(n < 3 ? index % 4 : n - 2);
      await insert(tx, 'listings', { id: listing, product_id: id, source_id: source, external_id: null,
        title: name + (storage ? ' ' + storage : ''), price, url: '', province, city, suburb: '', condition,
        status: n === 10 ? 'removed' : 'active', image_url: '', confidence: n % 3 ? 'Medium' : 'High', first_seen, last_seen, demo: 1 });
      await insert(tx, 'asking_history', { id: listing + '-initial', listing_id: listing, price: price + (n < 3 ? 25000 : 0), observed_at: first_seen });
      if (n < 3) await insert(tx, 'asking_history', { id: listing + '-reduction', listing_id: listing, price, observed_at: last_seen });
    }
    for (let n = 0; n < 8; n++) {
      const [province, city] = places[(index + n) % places.length];
      const actual = Math.round((sold + (n - 4) * 130 + (index % 3) * 45) / 10) * 1000;
      await insert(tx, 'transactions', { id: 'sale-' + id + '-' + n, product_id: id, listing_id: null,
        branch_id: null, advertised: actual + 35000, actual, purchase: null, costs: 0, sale_date: earlier(n * 6 + index % 3).slice(0, 10),
        purchase_date: null, province, city, condition, source: 'Simulated market sale', method: 'Receipt', evidence: 'DEMO-' + id + '-' + n, demo: 1 });
    }
    if (index < 5) {
      const purchase = Math.round(sold * .45 / 10) * 1000;
      const purchaseDate = earlier(25 + index * 5).slice(0, 10);
      const transaction = index < 3 ? 'branch-sale-' + id : null;
      if (transaction) await insert(tx, 'transactions', { id: transaction, product_id: id, listing_id: null,
        branch_id: branch.id, advertised: asking * 100, actual: sold * 100, purchase, costs: 15000,
        sale_date: earlier(5 + index * 3).slice(0, 10), purchase_date: purchaseDate, province: branch.province, city: branch.city, condition,
        source: branch.name, method: 'Point-of-sale record', evidence: 'DEMO-POS-' + id, demo: 1 });
      await insert(tx, 'inventory', { id: 'stock-' + id, branch_id: branch.id, product_id: id, condition, purchase,
        expected: sold * 100, costs: 15000, purchase_date: purchaseDate, transaction_id: transaction, demo: 1 });
    }
  }
}
