// Сохранение и загрузка состояния, запись журналов.
import { product, type ProductId } from '../core/catalog'
import type { GameState, Operation, Outcome, StockLine, Store } from '../core/types'
import { OP_TITLE } from '../core/titles'
import type { Db } from './driver'
import { TABLES } from './schema'

export function loadState(db: Db): GameState | null {
  const row = db.all('SELECT state FROM game WHERE id = 1')[0]
  if (!row) return null
  const stores = db.all('SELECT id, name, kind, cash FROM stores ORDER BY id').map((r) => ({ ...r, stock: {} }) as unknown as Store)
  for (const r of db.all('SELECT * FROM stock ORDER BY rowid')) {
    const store = stores.find((s) => s.id === r.store_id)
    if (store) store.stock[r.product_id as ProductId] = { qty: r.qty, value: r.value, price: r.price, weight: r.weight } as StockLine
  }
  return { ...(JSON.parse(String(row.state)) as Omit<GameState, 'stores'>), stores }
}

export function saveState(db: Db, state: GameState): void {
  const { stores, ...rest } = state
  db.run('INSERT INTO game (id, state) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET state = excluded.state', [JSON.stringify(rest)])
  for (const s of stores) {
    db.run(
      `INSERT INTO stores (id, name, kind, cash) VALUES (?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET name = excluded.name, kind = excluded.kind, cash = excluded.cash`,
      [s.id, s.name, s.kind, s.cash],
    )
    for (const [id, l] of Object.entries(s.stock)) {
      db.run(
        `INSERT INTO stock (store_id, product_id, qty, value, price, weight) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (store_id, product_id) DO UPDATE
         SET qty = excluded.qty, value = excluded.value, price = excluded.price, weight = excluded.weight`,
        [s.id, id, l.qty, l.value, l.price, l.weight],
      )
    }
  }
}

export function appendJournals(db: Db, out: Outcome): void {
  for (const op of out.ops) {
    db.run(
      `INSERT INTO operations (id, day, hour, store_id, type, source, cash_delta, cash_before, cash_after, owner_delta, note, search)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [op.id, op.day, op.hour, op.storeId, op.type, op.source, op.cashDelta, op.cashBefore, op.cashAfter, op.ownerDelta, op.note, searchText(op)],
    )
    for (const i of op.items) {
      db.run(
        `INSERT INTO op_items (op_id, product_id, qty, unit_price, value_delta, qty_before, qty_after) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [op.id, i.productId, i.qty, i.unitPrice, i.valueDelta, i.qtyBefore, i.qtyAfter],
      )
    }
  }
  for (const e of out.auto) {
    db.run('INSERT INTO auto_log (day, hour, store_id, product_id, kind, text, op_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [e.day, e.hour, e.storeId, e.productId, e.kind, e.text, e.opId])
  }
  for (const e of out.adapt) {
    db.run('INSERT INTO adapt_log (day, store_id, product_id, sold, missed, refused, before, after) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [e.day, e.storeId, e.productId, e.sold, e.missed, e.refused, e.before, e.after])
  }
}

export function wipe(db: Db): void {
  for (const table of TABLES) db.run(`DELETE FROM ${table}`)
}

/** LIKE в SQLite не понимает регистр кириллицы, поэтому строка поиска сразу хранится в нижнем регистре. */
function searchText(op: Operation): string {
  const names = op.items.map((i) => product(i.productId).name)
  return [`№${op.id}`, OP_TITLE[op.type], op.note, ...names].join(' ').toLowerCase()
}
