ALTER TABLE products ADD COLUMN owner_org TEXT REFERENCES organisations(id);
ALTER TABLE listings ADD COLUMN owner_org TEXT REFERENCES organisations(id);
CREATE INDEX products_visible ON products(demo, owner_org, name);
CREATE INDEX listings_visible ON listings(demo, owner_org, last_seen);

CREATE TABLE google_identities (
  subject TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id)
);
CREATE TABLE google_attempts (
  state_hash TEXT PRIMARY KEY,
  verifier TEXT NOT NULL,
  nonce TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX google_attempt_expiry ON google_attempts(expires_at);
