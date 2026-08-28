CREATE TABLE IF NOT EXISTS categories (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transactions (
  id UUID PRIMARY KEY,
  item_name TEXT NOT NULL,
  type TEXT NOT NULL,
  quantity BIGINT NOT NULL,
  unit_price DOUBLE PRECISION NOT NULL,
  total_price BIGINT NOT NULL,
  timestamp BIGINT NOT NULL,
  source TEXT NOT NULL,
  counterparty TEXT,
  note TEXT
);

CREATE TABLE IF NOT EXISTS income (
  id UUID PRIMARY KEY,
  amount BIGINT NOT NULL,
  category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
  source TEXT NOT NULL,
  note TEXT,
  timestamp BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS transactions_timestamp_idx ON transactions (timestamp DESC);
CREATE INDEX IF NOT EXISTS transactions_item_name_idx ON transactions (item_name);
CREATE INDEX IF NOT EXISTS transactions_type_idx ON transactions (type);
CREATE INDEX IF NOT EXISTS income_timestamp_idx ON income (timestamp DESC);
CREATE INDEX IF NOT EXISTS income_category_id_idx ON income (category_id);
