// Единственное место, где меняются касса, остатки и карман владельца.
// Каждое изменение сразу становится записью журнала, поэтому итоги всегда сходятся.
import type { ProductId } from './catalog'
import type { GameState, Operation, OpItem, OpSource, OpType, StockLine, Store } from './types'
import { GameError } from './types'

export interface Posting {
  store: Store
  type: OpType
  source: OpSource
  cash?: number
  owner?: number
  note?: string
  items?: { productId: ProductId; qty: number; unitPrice: number; value?: number }[]
}

export function post(s: GameState, ops: Operation[], p: Posting): Operation {
  const { store } = p
  const cashDelta = p.cash ?? 0
  const ownerDelta = p.owner ?? 0

  if (p.items) {
    for (const i of p.items) {
      if (line(store, i.productId).qty + i.qty < 0) throw new GameError('Нельзя продать товар, которого нет')
    }
  }
  // В минус кассу уводит только аренда: её берут в любом случае.
  if (cashDelta < 0 && p.type !== 'rent' && store.cash + cashDelta < 0) {
    throw new GameError(`Не хватает денег: нужно ${-cashDelta} ₽, в кассе ${store.cash} ₽`)
  }
  if (s.pocket + ownerDelta < 0) throw new GameError(`В кармане только ${s.pocket} ₽`)

  const items: OpItem[] = (p.items ?? []).map((i) => {
    const l = line(store, i.productId)
    const valueDelta = i.qty >= 0 ? (i.value ?? i.qty * i.unitPrice) : -costOf(l, -i.qty)
    const qtyBefore = l.qty
    l.qty += i.qty
    l.value += valueDelta
    return { productId: i.productId, qty: i.qty, unitPrice: i.unitPrice, valueDelta, qtyBefore, qtyAfter: l.qty }
  })

  const cashBefore = store.cash
  store.cash += cashDelta
  s.pocket += ownerDelta

  const op: Operation = {
    id: s.nextId.op++, day: s.day, hour: s.hour, storeId: store.id, type: p.type, source: p.source,
    cashDelta, cashBefore, cashAfter: store.cash, ownerDelta, note: p.note ?? '', items,
  }
  ops.push(op)
  return op
}

/** Себестоимость qty штук по средней цене остатка. Последняя штука забирает весь хвост. */
export function costOf(l: StockLine, qty: number): number {
  return qty >= l.qty ? l.value : Math.round((l.value * qty) / l.qty)
}

export function line(store: Store, id: ProductId): StockLine {
  const l = store.stock[id]
  if (!l) throw new GameError('Этот товар здесь пока не продаётся')
  return l
}

export const totalQty = (store: Store): number =>
  Object.values(store.stock).reduce((sum, l) => sum + l.qty, 0)
