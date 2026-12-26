// Адаптация спроса: покупатели запоминают, где их обслужили, а где нет.
import type { AdaptEvent, DayCount, GameState, Store } from './types'
import { product, type ProductId } from './catalog'

export const ADAPT = {
  start: 1,
  min: 0.5,
  max: 1.8,
  /** Скорость привыкания за один день. */
  rate: 0.15,
  /** Доля обслуженных, при которой спрос не меняется. */
  neutral: 0.7,
  /** Меньше трёх запросов за день не считаем: это случайность, а не сигнал. */
  minRequests: 3,
}

/** Новый вес спроса по итогам дня. */
export function nextWeight(before: number, c: DayCount): number {
  const requests = c.sold + c.missed + c.refused
  if (requests < ADAPT.minRequests) return before
  const served = c.sold / requests
  const raw = before + ADAPT.rate * (served - ADAPT.neutral)
  return Math.round(Math.min(ADAPT.max, Math.max(ADAPT.min, raw)) * 1000) / 1000
}

/**
 * Насколько людям нравится точка в целом: средний вес, где частые товары важнее редких.
 * На это число умножается поток посетителей.
 */
export function loyalty(store: Store): number {
  let sum = 0
  let total = 0
  for (const [id, l] of Object.entries(store.stock)) {
    const { popularity } = product(id as ProductId)
    sum += l.weight * popularity
    total += popularity
  }
  return total === 0 ? 1 : sum / total
}

/** Закрытие дня: меняем веса на завтра. Проведённые операции не трогаем. */
export function adaptDemand(s: GameState): AdaptEvent[] {
  const events: AdaptEvent[] = []
  for (const store of s.stores) {
    for (const [id, line] of Object.entries(store.stock)) {
      const count = s.today[`${store.id}:${id}`]
      if (!count) continue
      const before = line.weight
      const after = nextWeight(before, count)
      if (after === before) continue
      line.weight = after
      events.push({ day: s.day, storeId: store.id, productId: id as ProductId, ...count, before, after })
    }
  }
  return events
}

export function resetAdaptation(s: GameState): void {
  for (const store of s.stores) {
    for (const line of Object.values(store.stock)) line.weight = ADAPT.start
  }
}
