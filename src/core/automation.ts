// Правила автозаказа. Проверяются каждый час после покупателей.
import { FORMATS, product, type ProductId } from './catalog'
import { line, totalQty } from './ledger'
import type { GameState, Outcome, Rule } from './types'

export const incomingQty = (s: GameState, storeId: number, id?: ProductId): number =>
  s.deliveries
    .filter((d) => d.storeId === storeId)
    .flatMap((d) => d.items)
    .reduce((sum, i) => sum + (id === undefined || i.productId === id ? i.qty : 0), 0)

/** Средние продажи за день по последним семи дням. */
export function averageSales(s: GameState, storeId: number, id: ProductId): number {
  const days = s.history[`${storeId}:${id}`] ?? []
  return days.length === 0 ? 0 : days.reduce((a, b) => a + b, 0) / days.length
}

/** Порог и цель правила в штуках. В режиме «по продажам» они едут за спросом. */
export function ruleLevels(s: GameState, r: Rule): { min: number; target: number } {
  if (r.mode === 'fixed') return { min: r.min, target: r.target }
  const avg = averageSales(s, r.storeId, r.productId)
  // Истории ещё нет: берём числа, которые игрок задал руками.
  if (avg === 0) return { min: r.min, target: r.target }
  // Порог в полтора дня: поставка едет до утра, а спрос скачет.
  return { min: Math.ceil(avg * 1.5), target: Math.ceil(avg * Math.max(r.days, 2)) }
}

export function runRules(out: Outcome): void {
  const s = out.state
  for (const store of s.stores) {
    const items: { productId: ProductId; qty: number; unitCost: number }[] = []
    let free = FORMATS[store.kind].capacity - totalQty(store) - incomingQty(s, store.id)

    for (const r of s.rules) {
      if (!r.enabled || r.storeId !== store.id) continue
      const stock = line(store, r.productId).qty
      const have = stock + incomingQty(s, store.id, r.productId)
      const { min, target } = ruleLevels(s, r)
      if (have >= min) continue
      const qty = Math.min(target - have, free)
      if (qty <= 0) continue
      free -= qty
      items.push({ productId: r.productId, qty, unitCost: product(r.productId).cost })
      out.auto.push({
        day: s.day, hour: s.hour, storeId: store.id, productId: r.productId, kind: 'ordered', opId: null,
        text: `${product(r.productId).name}: осталось ${stock} шт. при пороге ${min}, заказано ${qty} шт. на завтра`,
      })
    }
    if (items.length > 0) {
      s.deliveries.push({ id: s.nextId.delivery++, storeId: store.id, source: 'auto', arrivesDay: s.day + 1, items })
    }
  }
}
