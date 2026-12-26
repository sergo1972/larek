// Чтение журнала: таблица операций, отчёт за период и сверка.
import type { AdaptEvent, AutoEvent, GameState, OpItem, Operation, OpSource, OpType } from '../core/types'
import type { ProductId } from '../core/catalog'
import type { Db, Param, Row } from './driver'

export interface OpFilter {
  storeId?: number
  type?: OpType
  source?: OpSource
  productId?: ProductId
  text?: string
  dayFrom?: number
  dayTo?: number
  page?: number
  size?: number
}

export interface OpPage {
  rows: Operation[]
  /** Итоги по всему фильтру, а не по одной странице. */
  total: { count: number; cashIn: number; cashOut: number; owner: number; qtyIn: number; qtyOut: number }
}

const num = (r: Row | undefined, key: string): number => Number(r?.[key] ?? 0)

function where(f: OpFilter): { sql: string; params: Param[] } {
  const parts: string[] = []
  const params: Param[] = []
  const add = (sql: string, value: Param) => { parts.push(sql); params.push(value) }
  if (f.storeId) add('o.store_id = ?', f.storeId)
  if (f.type) add('o.type = ?', f.type)
  if (f.source) add('o.source = ?', f.source)
  if (f.dayFrom) add('o.day >= ?', f.dayFrom)
  if (f.dayTo) add('o.day <= ?', f.dayTo)
  if (f.productId) add('EXISTS (SELECT 1 FROM op_items x WHERE x.op_id = o.id AND x.product_id = ?)', f.productId)
  if (f.text?.trim()) add("o.search LIKE ? ESCAPE '\\'", `%${f.text.trim().toLowerCase().replace(/[\\%_]/g, '\\$&')}%`)
  return { sql: parts.length ? `WHERE ${parts.join(' AND ')}` : '', params }
}

export function listOperations(db: Db, f: OpFilter): OpPage {
  const { sql, params } = where(f)
  const size = Math.min(200, Math.max(1, f.size ?? 50))
  const page = Math.max(1, f.page ?? 1)
  const rows = db.all(`SELECT o.* FROM operations o ${sql} ORDER BY o.id DESC LIMIT ? OFFSET ?`, [...params, size, (page - 1) * size])

  const money = db.all(
    `SELECT COUNT(*) AS count,
            SUM(CASE WHEN o.cash_delta > 0 THEN o.cash_delta ELSE 0 END) AS cash_in,
            SUM(CASE WHEN o.cash_delta < 0 THEN o.cash_delta ELSE 0 END) AS cash_out,
            SUM(o.owner_delta) AS owner
     FROM operations o ${sql}`, params)[0]
  // При фильтре по товару считаем штуки только этого товара, а не всего чека.
  const goods = db.all(
    `SELECT SUM(CASE WHEN i.qty > 0 THEN i.qty ELSE 0 END) AS qty_in,
            SUM(CASE WHEN i.qty < 0 THEN i.qty ELSE 0 END) AS qty_out
     FROM operations o JOIN op_items i ON i.op_id = o.id ${sql}
     ${f.productId ? 'AND i.product_id = ?' : ''}`, f.productId ? [...params, f.productId] : params)[0]

  return {
    rows: withItems(db, rows),
    total: {
      count: num(money, 'count'), cashIn: num(money, 'cash_in'), cashOut: num(money, 'cash_out'), owner: num(money, 'owner'),
      qtyIn: num(goods, 'qty_in'), qtyOut: num(goods, 'qty_out'),
    },
  }
}

function withItems(db: Db, rows: Row[]): Operation[] {
  const items = new Map<number, OpItem[]>()
  if (rows.length > 0) {
    const marks = rows.map(() => '?').join(', ')
    for (const i of db.all(`SELECT * FROM op_items WHERE op_id IN (${marks}) ORDER BY rowid`, rows.map((r) => r.id as number))) {
      const list = items.get(i.op_id as number) ?? []
      list.push({
        productId: i.product_id as ProductId, qty: num(i, 'qty'), unitPrice: num(i, 'unit_price'),
        valueDelta: num(i, 'value_delta'), qtyBefore: num(i, 'qty_before'), qtyAfter: num(i, 'qty_after'),
      })
      items.set(i.op_id as number, list)
    }
  }
  return rows.map((r) => ({
    id: num(r, 'id'), day: num(r, 'day'), hour: num(r, 'hour'), storeId: num(r, 'store_id'),
    type: r.type as OpType, source: r.source as OpSource,
    cashDelta: num(r, 'cash_delta'), cashBefore: num(r, 'cash_before'), cashAfter: num(r, 'cash_after'),
    ownerDelta: num(r, 'owner_delta'), note: String(r.note), items: items.get(num(r, 'id')) ?? [],
  }))
}

export interface Report {
  revenue: number
  /** Себестоимость проданного: сколько стоили именно проданные штуки. */
  cogs: number
  rent: number
  development: number
  /** revenue − cogs − rent − development */
  result: number
  purchases: number
  withdrawn: number
  deposited: number
  /** Старт и переводы между точками. По всей сети переводы дают ноль. */
  otherCash: number
  cashStart: number
  cashEnd: number
  stockStart: number
  stockEnd: number
  days: { day: number; revenue: number; expenses: number }[]
  products: { productId: ProductId; qty: number; revenue: number; cogs: number }[]
}

export interface Period { storeId?: number; dayFrom: number; dayTo: number }

export function report(db: Db, p: Period): Report {
  const store = p.storeId ? 'AND o.store_id = ?' : ''
  const own: Param[] = p.storeId ? [p.storeId] : []
  const range: Param[] = [p.dayFrom, p.dayTo, ...own]

  const byType = new Map(db.all(
    `SELECT o.type, SUM(o.cash_delta) AS cash FROM operations o
     WHERE o.day BETWEEN ? AND ? ${store} GROUP BY o.type`, range).map((r) => [r.type as OpType, num(r, 'cash')]))
  const cash = (t: OpType): number => byType.get(t) ?? 0

  const cogs = -num(db.all(
    `SELECT SUM(i.value_delta) AS v FROM operations o JOIN op_items i ON i.op_id = o.id
     WHERE o.type = 'sale' AND o.day BETWEEN ? AND ? ${store}`, range)[0], 'v')

  const cashUntil = (day: number) => num(db.all(
    `SELECT SUM(o.cash_delta) AS v FROM operations o WHERE o.day <= ? ${store}`, [day, ...own])[0], 'v')
  const stockUntil = (day: number) => num(db.all(
    `SELECT SUM(i.value_delta) AS v FROM operations o JOIN op_items i ON i.op_id = o.id WHERE o.day <= ? ${store}`, [day, ...own])[0], 'v')

  const revenue = cash('sale')
  const rent = -cash('rent')
  const development = -cash('upgrade')

  return {
    revenue, cogs, rent, development, result: revenue - cogs - rent - development,
    purchases: -cash('supply'), withdrawn: -cash('withdraw'), deposited: cash('deposit'),
    otherCash: cash('start') + cash('cash_in') + cash('cash_out'),
    cashStart: cashUntil(p.dayFrom - 1), cashEnd: cashUntil(p.dayTo),
    stockStart: stockUntil(p.dayFrom - 1), stockEnd: stockUntil(p.dayTo),
    days: db.all(
      `SELECT o.day,
              SUM(CASE WHEN o.type = 'sale' THEN o.cash_delta ELSE 0 END) AS revenue,
              -SUM(CASE WHEN o.type IN ('supply', 'rent', 'upgrade') THEN o.cash_delta ELSE 0 END) AS expenses
       FROM operations o WHERE o.day BETWEEN ? AND ? ${store} GROUP BY o.day ORDER BY o.day`, range)
      .map((r) => ({ day: num(r, 'day'), revenue: num(r, 'revenue'), expenses: num(r, 'expenses') })),
    products: db.all(
      `SELECT i.product_id, -SUM(i.qty) AS qty, -SUM(i.qty * i.unit_price) AS revenue, -SUM(i.value_delta) AS cogs
       FROM operations o JOIN op_items i ON i.op_id = o.id
       WHERE o.type = 'sale' AND o.day BETWEEN ? AND ? ${store} GROUP BY i.product_id ORDER BY revenue DESC`, range)
      .map((r) => ({ productId: r.product_id as ProductId, qty: num(r, 'qty'), revenue: num(r, 'revenue'), cogs: num(r, 'cogs') })),
  }
}

export interface Check { title: string; how: string; shown: number; counted: number; unit: '₽' | 'шт.' }

/** Сверка: слева то, что показывает игра, справа то же число, посчитанное заново по журналу. */
export function reconcile(db: Db, s: GameState): Check[] {
  const checks: Check[] = []
  const cash = new Map(db.all('SELECT store_id, SUM(cash_delta) AS v FROM operations GROUP BY store_id').map((r) => [r.store_id, num(r, 'v')]))
  const goods = new Map(db.all(
    `SELECT o.store_id || ':' || i.product_id AS key, SUM(i.qty) AS qty, SUM(i.value_delta) AS value
     FROM operations o JOIN op_items i ON i.op_id = o.id GROUP BY o.store_id, i.product_id`).map((r) => [r.key, r]))
  const pocket = num(db.all('SELECT SUM(owner_delta) AS v FROM operations')[0], 'v')
  const receipts = num(db.all(
    `SELECT -SUM(i.qty * i.unit_price) AS v FROM operations o JOIN op_items i ON i.op_id = o.id WHERE o.type = 'sale'`)[0], 'v')

  for (const store of s.stores) {
    checks.push({ title: `Касса «${store.name}»`, how: 'сумма всех изменений кассы точки', shown: store.cash, counted: cash.get(store.id) ?? 0, unit: '₽' })
  }
  for (const store of s.stores) {
    let qty = 0, value = 0, countedQty = 0, countedValue = 0, wrong = 0
    for (const [id, l] of Object.entries(store.stock)) {
      const row = goods.get(`${store.id}:${id}`)
      qty += l.qty
      value += l.value
      countedQty += num(row, 'qty')
      countedValue += num(row, 'value')
      if (l.qty !== num(row, 'qty')) wrong++
    }
    checks.push({ title: `Остатки «${store.name}»`, how: `пришло минус ушло по каждому товару, расхождений: ${wrong}`, shown: qty, counted: countedQty, unit: 'шт.' })
    checks.push({ title: `Стоимость запаса «${store.name}»`, how: 'закупки минус себестоимость проданного', shown: value, counted: countedValue, unit: '₽' })
  }
  checks.push({ title: 'Карман владельца', how: 'забрал минус внёс обратно', shown: s.pocket, counted: pocket, unit: '₽' })
  checks.push({ title: 'Выручка', how: 'количество × цена по каждой строке чеков', shown: s.totalRevenue, counted: receipts, unit: '₽' })
  return checks
}

export interface Journals { auto: (AutoEvent & { id: number })[]; adapt: (AdaptEvent & { id: number })[] }

export function journals(db: Db, storeId: number, limit = 60): Journals {
  return {
    auto: db.all('SELECT * FROM auto_log WHERE store_id = ? ORDER BY id DESC LIMIT ?', [storeId, limit]).map((r) => ({
      id: num(r, 'id'), day: num(r, 'day'), hour: num(r, 'hour'), storeId: num(r, 'store_id'), productId: r.product_id as ProductId,
      kind: r.kind as AutoEvent['kind'], text: String(r.text), opId: r.op_id === null ? null : num(r, 'op_id'),
    })),
    adapt: db.all('SELECT * FROM adapt_log WHERE store_id = ? ORDER BY id DESC LIMIT ?', [storeId, limit]).map((r) => ({
      id: num(r, 'id'), day: num(r, 'day'), storeId: num(r, 'store_id'), productId: r.product_id as ProductId,
      sold: num(r, 'sold'), missed: num(r, 'missed'), refused: num(r, 'refused'), before: num(r, 'before'), after: num(r, 'after'),
    })),
  }
}
