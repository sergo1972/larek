export const SCHEMA = `
-- Общее состояние партии: день, погода, правила, поставки в пути, счётчики.
CREATE TABLE IF NOT EXISTS game (
  id    INTEGER PRIMARY KEY CHECK (id = 1),
  state TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stores (
  id   INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  cash INTEGER NOT NULL
);

-- Остаток, цена и вес спроса (weight и есть параметр адаптации).
CREATE TABLE IF NOT EXISTS stock (
  store_id   INTEGER NOT NULL REFERENCES stores(id),
  product_id TEXT    NOT NULL,
  qty        INTEGER NOT NULL CHECK (qty >= 0),
  value      INTEGER NOT NULL,
  price      INTEGER NOT NULL,
  weight     REAL    NOT NULL,
  PRIMARY KEY (store_id, product_id)
);

-- Журнал операций: только добавление, UPDATE запрещён триггером ниже.
CREATE TABLE IF NOT EXISTS operations (
  id          INTEGER PRIMARY KEY,
  day         INTEGER NOT NULL,
  hour        INTEGER NOT NULL,
  store_id    INTEGER NOT NULL,
  type        TEXT    NOT NULL,
  source      TEXT    NOT NULL,
  cash_delta  INTEGER NOT NULL,
  cash_before INTEGER NOT NULL,
  cash_after  INTEGER NOT NULL,
  owner_delta INTEGER NOT NULL,
  note        TEXT    NOT NULL,
  search      TEXT    NOT NULL,
  CHECK (cash_after = cash_before + cash_delta)
);
CREATE INDEX IF NOT EXISTS operations_store_day ON operations (store_id, day);

CREATE TABLE IF NOT EXISTS op_items (
  op_id       INTEGER NOT NULL REFERENCES operations(id),
  product_id  TEXT    NOT NULL,
  qty         INTEGER NOT NULL,
  unit_price  INTEGER NOT NULL,
  value_delta INTEGER NOT NULL,
  qty_before  INTEGER NOT NULL,
  qty_after   INTEGER NOT NULL,
  CHECK (qty_after = qty_before + qty),
  PRIMARY KEY (op_id, product_id)
);

CREATE TRIGGER IF NOT EXISTS operations_readonly BEFORE UPDATE ON operations
BEGIN SELECT RAISE(ABORT, 'Проведённую операцию менять нельзя'); END;
CREATE TRIGGER IF NOT EXISTS op_items_readonly BEFORE UPDATE ON op_items
BEGIN SELECT RAISE(ABORT, 'Проведённую операцию менять нельзя'); END;

CREATE TABLE IF NOT EXISTS auto_log (
  id         INTEGER PRIMARY KEY,
  day        INTEGER NOT NULL,
  hour       INTEGER NOT NULL,
  store_id   INTEGER NOT NULL,
  product_id TEXT    NOT NULL,
  kind       TEXT    NOT NULL,
  text       TEXT    NOT NULL,
  op_id      INTEGER
);

CREATE TABLE IF NOT EXISTS adapt_log (
  id         INTEGER PRIMARY KEY,
  day        INTEGER NOT NULL,
  store_id   INTEGER NOT NULL,
  product_id TEXT    NOT NULL,
  sold       INTEGER NOT NULL,
  missed     INTEGER NOT NULL,
  refused    INTEGER NOT NULL,
  before     REAL    NOT NULL,
  after      REAL    NOT NULL
);
`

export const TABLES = ['op_items', 'operations', 'auto_log', 'adapt_log', 'stock', 'stores', 'game']
