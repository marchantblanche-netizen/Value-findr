CREATE TABLE IF NOT EXISTS opportunities (
  branch_id TEXT NOT NULL REFERENCES branches(id),
  listing_id TEXT NOT NULL REFERENCES listings(id),
  stage TEXT NOT NULL CHECK(stage IN ('saved','inspected','purchased','rejected','sold')),
  updated_at TEXT NOT NULL,
  PRIMARY KEY(branch_id, listing_id)
);
