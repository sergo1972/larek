// Один игровой час: покупатели, продажи, автозаказ; на закрытии аренда и адаптация.
import { CLOSE_HOUR, FORMATS, OPEN_HOUR, WEATHER, product, type ProductId, type Weather } from './catalog'
import { adaptDemand, loyalty } from './adaptation'
import { line, post, totalQty } from './ledger'
import { runRules } from './automation'
import { pickWeighted, poisson, random } from './rng'
import type { DayCount, Delivery, GameState, Outcome, Store } from './types'

/** Доля дневного потока по часам, с 9 до 21: пики в обед и после работы. */
const HOUR_SHARE = [0.06, 0.06, 0.07, 0.1, 0.11, 0.08, 0.06, 0.07, 0.1, 0.12, 0.1, 0.07]

export function rollWeather(s: GameState): Weather {
  const r = random(s)
  return r < 0.55 ? 'sun' : r < 0.8 ? 'heat' : 'rain'
}

export const isWeekend = (day: number): boolean => (day - 1) % 7 >= 5

/** С какой вероятностью покупатель согласится на цену. По привычной цене почти всегда. */
export function acceptChance(price: number, fairPrice: number): number {
  const ratio = price / fairPrice
  return ratio <= 1 ? Math.min(1, 0.92 + (1 - ratio) * 0.3) : Math.max(0, 0.92 - (ratio - 1) * 1.6)
}

export function advanceHour(out: Outcome): void {
  const s = out.state
  if (s.hour >= CLOSE_HOUR) openDay(out)
  for (const store of s.stores) serveHour(out, store)
  runRules(out)
  s.hour++
  if (s.hour >= CLOSE_HOUR) closeDay(out)
}

function serveHour(out: Outcome, store: Store): void {
  const s = out.state
  const weather = WEATHER[s.weather]
  const share = HOUR_SHARE[s.hour - OPEN_HOUR] ?? 0
  const mean = FORMATS[store.kind].visitors * share * weather.traffic * (isWeekend(s.day) ? 1.3 : 1) * loyalty(store)
  const visitors = poisson(s, mean)

  for (let v = 0; v < visitors; v++) {
    const wants = 1 + (random(s) < 0.55 ? 1 : 0) + (random(s) < 0.25 ? 1 : 0)
    const visit = { storeId: store.id, hour: s.hour, bought: [] as ProductId[], missed: [] as ProductId[], refused: [] as ProductId[], sum: 0 }
    const basket = new Map<ProductId, number>()

    for (let w = 0; w < wants; w++) {
      const id = pickWeighted(s, demand(s, store))
      if (!id) break
      const l = line(store, id)
      const count = (s.today[`${store.id}:${id}`] ??= { sold: 0, missed: 0, refused: 0 } satisfies DayCount)
      if (l.qty - (basket.get(id) ?? 0) <= 0) {
        count.missed++
        visit.missed.push(id)
      } else if (random(s) > acceptChance(l.price, product(id).fairPrice)) {
        count.refused++
        visit.refused.push(id)
      } else {
        count.sold++
        visit.bought.push(id)
        basket.set(id, (basket.get(id) ?? 0) + 1)
      }
    }

    if (basket.size > 0) {
      const items = [...basket].map(([productId, qty]) => ({ productId, qty: -qty, unitPrice: line(store, productId).price }))
      visit.sum = items.reduce((sum, i) => sum - i.qty * i.unitPrice, 0)
      post(s, out.ops, { store, type: 'sale', source: 'customer', cash: visit.sum, items })
      s.totalRevenue += visit.sum
    }
    out.visits.push(visit)
  }
}

/** Что просят сегодня: популярность × погода × вес из адаптации. */
export function demand(s: GameState, store: Store): { item: ProductId; weight: number }[] {
  const weather = WEATHER[s.weather].demand
  return Object.entries(store.stock).map(([key, l]) => {
    const id = key as ProductId
    return { item: id, weight: product(id).popularity * (weather[id] ?? 1) * l.weight }
  })
}

function closeDay(out: Outcome): void {
  const s = out.state
  for (const store of s.stores) {
    post(s, out.ops, { store, type: 'rent', source: 'system', cash: -FORMATS[store.kind].rent, note: 'Аренда за день' })
    for (const id of Object.keys(store.stock)) {
      const key = `${store.id}:${id}`
      s.history[key] = [...(s.history[key] ?? []), s.today[key]?.sold ?? 0].slice(-7)
    }
  }
  out.adapt.push(...adaptDemand(s))
}

function openDay(out: Outcome): void {
  const s = out.state
  s.day++
  s.hour = OPEN_HOUR
  s.today = {}
  s.weather = s.tomorrow
  s.tomorrow = rollWeather(s)
  // Автозаказы принимаются сами, заказы игрока ждут его у входа.
  const auto = s.deliveries.filter((d) => d.source === 'auto' && d.arrivesDay <= s.day)
  for (const d of auto) receiveAuto(out, d)
}

/** Автопоставка: берём столько, на сколько хватает кассы и места. */
function receiveAuto(out: Outcome, d: Delivery): void {
  const s = out.state
  const store = s.stores.find((x) => x.id === d.storeId)!
  s.deliveries = s.deliveries.filter((x) => x.id !== d.id)
  for (const i of d.items) {
    const free = FORMATS[store.kind].capacity - totalQty(store)
    const affordable = Math.floor(Math.max(0, store.cash) / i.unitCost)
    const qty = Math.max(0, Math.min(i.qty, affordable, free))
    const base = { day: s.day, hour: s.hour, storeId: store.id, productId: i.productId }
    const name = product(i.productId).name
    if (qty > 0) {
      const op = post(s, out.ops, {
        store, type: 'supply', source: 'auto', cash: -qty * i.unitCost, note: 'Автозаказ',
        items: [{ productId: i.productId, qty, unitPrice: i.unitCost }],
      })
      const it = op.items[0]!
      out.auto.push({
        ...base, kind: 'received', opId: op.id,
        text: `${name}: принято ${qty} шт. Остаток ${it.qtyBefore} → ${it.qtyAfter}, касса ${op.cashBefore} → ${op.cashAfter} ₽`,
      })
    }
    if (qty < i.qty) {
      out.auto.push({
        ...base, kind: 'short', opId: null,
        text: `${name}: поставщик увёз ${i.qty - qty} из ${i.qty} шт., ${affordable < i.qty && affordable <= free ? 'не хватило денег в кассе' : 'не хватило места'}`,
      })
    }
  }
}
