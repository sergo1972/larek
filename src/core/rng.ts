// Генератор mulberry32. Его состояние лежит в сохранении,
// поэтому одна и та же партия с теми же действиями повторяется один в один.
export interface HasRng { rng: number }

export function random(s: HasRng): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** Случайное число посетителей со средним mean (распределение Пуассона). */
export function poisson(s: HasRng, mean: number): number {
  const limit = Math.exp(-mean)
  let count = 0
  let p = random(s)
  while (p > limit) {
    count++
    p *= random(s)
  }
  return count
}

export function pickWeighted<T>(s: HasRng, items: { item: T; weight: number }[]): T | undefined {
  const total = items.reduce((sum, i) => sum + i.weight, 0)
  let roll = random(s) * total
  for (const i of items) {
    roll -= i.weight
    if (roll < 0) return i.item
  }
  return items.at(-1)?.item
}
