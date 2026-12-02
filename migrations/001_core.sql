CREATE TABLE IF NOT EXISTS organisations (
  id TEXT PRIMARY KEY, name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS branches (
  id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL REFERENCES organisations(id),
  name TEXT NOT NULL, reference TEXT NOT NULL, province TEXT NOT NULL, city TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','editor','viewer')),
  branch_id TEXT NOT NULL REFERENCES branches(id)
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, brand TEXT NOT NULL, model TEXT NOT NULL,
  category TEXT NOT NULL, subcategory TEXT NOT NULL, model_number TEXT NOT NULL,
  ean TEXT NOT NULL, storage TEXT NOT NULL, colour TEXT NOT NULL,
  specifications TEXT NOT NULL, image_url TEXT NOT NULL, description TEXT NOT NULL,
  condition TEXT NOT NULL, demo INTEGER NOT NULL CHECK(demo IN (0,1)),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS products_model ON products(brand,model,storage);
CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, quality TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0, last_attempt TEXT, last_success TEXT, last_error TEXT,
  etag TEXT
);
CREATE TABLE IF NOT EXISTS listings (
  id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES products(id),
  source_id TEXT NOT NULL REFERENCES sources(id), external_id TEXT,
  title TEXT NOT NULL, price INTEGER NOT NULL CHECK(price > 0), url TEXT NOT NULL,
  province TEXT NOT NULL, city TEXT NOT NULL, suburb TEXT NOT NULL,
  condition TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('active','removed','expired','unavailable','unknown','confirmed sold')),
  image_url TEXT NOT NULL, confidence TEXT NOT NULL, first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL, demo INTEGER NOT NULL CHECK(demo IN (0,1)),
  UNIQUE(source_id, external_id)
);
CREATE INDEX IF NOT EXISTS listings_product ON listings(product_id, last_seen);
CREATE TABLE IF NOT EXISTS asking_history (
  id TEXT PRIMARY KEY, listing_id TEXT NOT NULL REFERENCES listings(id),
  price INTEGER NOT NULL CHECK(price > 0), observed_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS history_listing ON asking_history(listing_id,observed_at);
CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES products(id),
  listing_id TEXT REFERENCES listings(id), branch_id TEXT REFERENCES branches(id),
  advertised INTEGER, actual INTEGER NOT NULL CHECK(actual > 0),
  purchase INTEGER, costs INTEGER NOT NULL CHECK(costs >= 0),
  sale_date TEXT NOT NULL, purchase_date TEXT,
  province TEXT NOT NULL, city TEXT NOT NULL, condition TEXT NOT NULL,
  source TEXT NOT NULL, method TEXT NOT NULL, evidence TEXT NOT NULL,
  demo INTEGER NOT NULL CHECK(demo IN (0,1))
);
CREATE UNIQUE INDEX IF NOT EXISTS transaction_market_listing ON transactions(listing_id) WHERE listing_id IS NOT NULL AND branch_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS transaction_branch_listing ON transactions(branch_id,listing_id) WHERE listing_id IS NOT NULL AND branch_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS transactions_product ON transactions(product_id, sale_date);
CREATE INDEX IF NOT EXISTS transactions_branch ON transactions(branch_id, sale_date);
CREATE TABLE IF NOT EXISTS inventory (
  id TEXT PRIMARY KEY, branch_id TEXT NOT NULL REFERENCES branches(id),
  product_id TEXT NOT NULL REFERENCES products(id), condition TEXT NOT NULL,
  purchase INTEGER NOT NULL CHECK(purchase >= 0), expected INTEGER NOT NULL CHECK(expected > 0),
  costs INTEGER NOT NULL CHECK(costs >= 0), purchase_date TEXT NOT NULL,
  transaction_id TEXT UNIQUE REFERENCES transactions(id), demo INTEGER NOT NULL CHECK(demo IN (0,1))
);
CREATE TABLE IF NOT EXISTS buying_rules (
  branch_id TEXT NOT NULL REFERENCES branches(id), category TEXT NOT NULL,
  margin INTEGER NOT NULL CHECK(margin BETWEEN 0 AND 100),
  PRIMARY KEY(branch_id,category)
);
CREATE TABLE IF NOT EXISTS valuation_snapshots (
  id TEXT PRIMARY KEY, branch_id TEXT NOT NULL REFERENCES branches(id),
  product_id TEXT NOT NULL REFERENCES products(id), version TEXT NOT NULL,
  inputs TEXT NOT NULL, result TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY, actor_id TEXT REFERENCES users(id), branch_id TEXT REFERENCES branches(id),
  action TEXT NOT NULL, record_id TEXT NOT NULL, created_at TEXT NOT NULL
);
