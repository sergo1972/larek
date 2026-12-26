// Справочник: товары, форматы точек, погода. Здесь только числа баланса, логики нет.

export type ProductId =
  | 'water' | 'soda' | 'chips' | 'choco' | 'gum'
  | 'bread' | 'milk' | 'icecream' | 'coffee' | 'sausage'
  | 'cheese' | 'tea' | 'soap' | 'battery'

export type Category = 'Напитки' | 'Снеки' | 'Продукты' | 'Быт'
export type StoreKind = 'kiosk' | 'shop' | 'branch'
export type Stage = 1 | 2 | 3
export type Weather = 'sun' | 'heat' | 'rain'

export interface Product {
  id: ProductId
  name: string
  category: Category
  /** Закупочная цена за штуку при обычной доставке. */
  cost: number
  /** Привычная покупателю цена: от неё считаем, дорого у нас или нет. */
  fairPrice: number
  /** Насколько часто товар просят относительно других. */
  popularity: number
  /** С какого этапа товар доступен. */
  stage: Stage
}

export const PRODUCTS: Product[] = [
  { id: 'water', name: 'Вода', category: 'Напитки', cost: 20, fairPrice: 40, popularity: 10, stage: 1 },
  { id: 'soda', name: 'Газировка', category: 'Напитки', cost: 45, fairPrice: 80, popularity: 7, stage: 1 },
  { id: 'chips', name: 'Чипсы', category: 'Снеки', cost: 48, fairPrice: 90, popularity: 6, stage: 1 },
  { id: 'choco', name: 'Шоколадка', category: 'Снеки', cost: 40, fairPrice: 75, popularity: 8, stage: 1 },
  { id: 'gum', name: 'Жвачка', category: 'Снеки', cost: 15, fairPrice: 35, popularity: 6, stage: 1 },
  { id: 'bread', name: 'Хлеб', category: 'Продукты', cost: 30, fairPrice: 55, popularity: 10, stage: 2 },
  { id: 'milk', name: 'Молоко', category: 'Продукты', cost: 60, fairPrice: 95, popularity: 9, stage: 2 },
  { id: 'icecream', name: 'Мороженое', category: 'Снеки', cost: 42, fairPrice: 85, popularity: 6, stage: 2 },
  { id: 'coffee', name: 'Кофе', category: 'Напитки', cost: 180, fairPrice: 320, popularity: 3, stage: 2 },
  { id: 'sausage', name: 'Колбаса', category: 'Продукты', cost: 190, fairPrice: 300, popularity: 5, stage: 2 },
  { id: 'cheese', name: 'Сыр', category: 'Продукты', cost: 150, fairPrice: 245, popularity: 5, stage: 3 },
  { id: 'tea', name: 'Чай', category: 'Напитки', cost: 85, fairPrice: 150, popularity: 4, stage: 3 },
  { id: 'soap', name: 'Мыло', category: 'Быт', cost: 45, fairPrice: 85, popularity: 4, stage: 3 },
  { id: 'battery', name: 'Батарейки', category: 'Быт', cost: 95, fairPrice: 180, popularity: 3, stage: 3 },
]

const byId = new Map(PRODUCTS.map((p) => [p.id, p]))

export function product(id: ProductId): Product {
  const found = byId.get(id)
  if (!found) throw new Error(`Неизвестный товар: ${id}`)
  return found
}

export const isProductId = (id: unknown): id is ProductId => byId.has(id as ProductId)

export interface StoreFormat {
  title: string
  /** Сколько штук товара помещается всего. */
  capacity: number
  /** Аренда за день. */
  rent: number
  /** Среднее число посетителей в обычный день. */
  visitors: number
}

export const FORMATS: Record<StoreKind, StoreFormat> = {
  kiosk: { title: 'Ларёк', capacity: 200, rent: 400, visitors: 42 },
  shop: { title: 'Магазин', capacity: 700, rent: 1500, visitors: 85 },
  branch: { title: 'Филиал', capacity: 600, rent: 1400, visitors: 75 },
}

export const STAGE_TITLE: Record<Stage, string> = { 1: 'Ларёк', 2: 'Магазин', 3: 'Торговая сеть' }

/** Условия перехода. Выручка показывает спрос, касса нужна на переезд и на закупку после него. */
export const SHOP_GOAL = { revenue: 20_000, price: 8_000, cash: 14_000 }
export const BRANCH_GOAL = { revenue: 150_000, price: 40_000, startCash: 12_000 }
export const MAX_STORES = 4

/** Сколько правил автозаказа разрешено на точку на каждом этапе. */
export const RULE_LIMIT: Record<Stage, number> = { 1: 2, 2: 99, 3: 99 }

export const START_CASH = 5_000
export const OPEN_HOUR = 9
export const CLOSE_HOUR = 21
/** Наценка за срочную доставку: товар приезжает сразу, но дороже. */
export const EXPRESS_MARKUP = 0.2

export const WEATHER: Record<Weather, {
  title: string
  traffic: number
  demand: Partial<Record<ProductId, number>>
  hint: string
}> = {
  sun: { title: 'Ясно', traffic: 1, demand: {}, hint: 'обычный день' },
  heat: {
    title: 'Жара', traffic: 1.05,
    demand: { water: 2.2, soda: 1.8, icecream: 2.5, tea: 0.4, coffee: 0.6 },
    hint: 'чаще просят воду, газировку и мороженое',
  },
  rain: {
    title: 'Дождь', traffic: 0.7,
    demand: { tea: 1.8, coffee: 1.6, water: 0.6, icecream: 0.4 },
    hint: 'людей меньше, чаще берут чай и кофе',
  },
}

/** Мечты владельца: ради чего забирать деньги из кассы. */
export const DREAMS = [
  { sum: 3_000, title: 'Кроссовки' },
  { sum: 15_000, title: 'Велосипед' },
  { sum: 60_000, title: 'Отпуск на море' },
  { sum: 250_000, title: 'Машина' },
  { sum: 1_000_000, title: 'Своя квартира' },
]
