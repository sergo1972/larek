// Вход в правила игры: execute(состояние, команда) → новое состояние и записи журнала.
// Чистая функция: ни базы, ни сети, ни часов. Поэтому её легко проверять тестами.
import {
  BRANCH_GOAL, CLOSE_HOUR, EXPRESS_MARKUP, FORMATS, MAX_STORES, OPEN_HOUR, PRODUCTS, RULE_LIMIT, SHOP_GOAL, START_CASH,
  isProductId, product, type ProductId, type Stage,
} from './catalog'
import { ADAPT, resetAdaptation } from './adaptation'
import { incomingQty } from './automation'
import { line, post, totalQty } from './ledger'
import { advanceHour, rollWeather } from './simulation'
import { GameError, type Command, type Delivery, type GameState, type Outcome, type Rule, type Store } from './types'

const BRANCH_NAMES = ['У вокзала', 'На набережной', 'В новом районе']

export function newGame(seed: number): Outcome {
  const store: Store = { id: 1, name: 'Во дворе', kind: 'kiosk', cash: 0, stock: {} }
  const state: GameState = {
    seed, rng: seed | 0, day: 1, hour: OPEN_HOUR, stage: 1, weather: 'sun', tomorrow: 'sun',
    pocket: 0, totalWithdrawn: 0, totalRevenue: 0, stores: [store], rules: [], deliveries: [],
    today: {}, history: {}, nextId: { op: 1, rule: 1, delivery: 1, store: 2 },
  }
  state.tomorrow = rollWeather(state)
  unlockProducts(state, store)
  const out: Outcome = { state, ops: [], auto: [], adapt: [], visits: [] }
  post(state, out.ops, { store, type: 'start', source: 'system', cash: START_CASH, note: 'Стартовый капитал' })
  // Первая машина уже у входа: игра начинается с приёмки.
  state.deliveries.push({
    id: state.nextId.delivery++, storeId: 1, source: 'player', arrivesDay: 1,
    items: (['water', 'soda', 'chips', 'choco', 'gum'] as const).map((id) => ({
      productId: id, qty: id === 'water' ? 25 : 12, unitCost: product(id).cost,
    })),
  })
  return out
}

export function execute(current: GameState, c: Command): Outcome {
  const out: Outcome = { state: structuredClone(current), ops: [], auto: [], adapt: [], visits: [] }
  run(out, c)
  return out
}

function run(out: Outcome, c: Command): void {
  const s = out.state
  switch (c.type) {
    case 'advance': {
      const hours = whole(c.hours, 'Часы', 1, 30 * (CLOSE_HOUR - OPEN_HOUR))
      for (let i = 0; i < hours; i++) advanceHour(out)
      return
    }

    case 'order': {
      const store = findStore(s, c.storeId)
      if (!Array.isArray(c.items) || c.items.length === 0) throw new GameError('Заказ пустой: выбери хотя бы один товар')
      const merged = new Map<ProductId, number>()
      for (const i of c.items) {
        line(store, knownProduct(i.productId))
        merged.set(i.productId, (merged.get(i.productId) ?? 0) + whole(i.qty, 'Количество', 1, 1000))
      }
      const items = [...merged].map(([productId, qty]) => ({
        productId, qty, unitCost: Math.round(product(productId).cost * (c.express ? 1 + EXPRESS_MARKUP : 1)),
      }))
      const qty = items.reduce((sum, i) => sum + i.qty, 0)
      const free = FORMATS[store.kind].capacity - totalQty(store) - incomingQty(s, store.id)
      if (qty > free) throw new GameError(`Не поместится: в заказе ${qty} шт., свободно ${Math.max(0, free)}`)
      const delivery: Delivery = { id: s.nextId.delivery++, storeId: store.id, source: 'player', arrivesDay: c.express ? s.day : s.day + 1, items }
      s.deliveries.push(delivery)
      return
    }

    case 'accept': {
      const d = findDelivery(s, c.deliveryId)
      if (d.arrivesDay > s.day) throw new GameError('Машина ещё в пути, приедет завтра к открытию')
      const store = findStore(s, d.storeId)
      const sum = deliverySum(d)
      if (sum > store.cash) {
        throw new GameError(`Поставка стоит ${sum} ₽, а в кассе ${store.cash} ₽. Машина подождёт: продай товар, внеси деньги из кармана или откажись`)
      }
      if (d.items.reduce((q, i) => q + i.qty, 0) + totalQty(store) > FORMATS[store.kind].capacity) {
        throw new GameError('На полках нет места под эту поставку')
      }
      post(s, out.ops, {
        store, type: 'supply', source: 'player', cash: -sum, note: 'Поставка принята',
        items: d.items.map((i) => ({ productId: i.productId, qty: i.qty, unitPrice: i.unitCost })),
      })
      s.deliveries = s.deliveries.filter((x) => x.id !== d.id)
      return
    }

    case 'reject': {
      const d = findDelivery(s, c.deliveryId)
      s.deliveries = s.deliveries.filter((x) => x.id !== d.id)
      return
    }

    case 'price': {
      const store = findStore(s, c.storeId)
      const id = knownProduct(c.productId)
      const l = line(store, id)
      const price = whole(c.price, 'Цена', 1, 10_000)
      if (price === l.price) return
      post(s, out.ops, { store, type: 'price', source: 'player', note: `${product(id).name}: цена ${l.price} → ${price} ₽` })
      l.price = price
      return
    }

    case 'withdraw': {
      const store = findStore(s, c.storeId)
      const amount = whole(c.amount, 'Сумма', 1, 1e9)
      post(s, out.ops, { store, type: 'withdraw', source: 'player', cash: -amount, owner: amount, note: 'Забрал себе' })
      s.totalWithdrawn += amount
      return
    }

    case 'deposit': {
      const store = findStore(s, c.storeId)
      const amount = whole(c.amount, 'Сумма', 1, 1e9)
      post(s, out.ops, { store, type: 'deposit', source: 'player', cash: amount, owner: -amount, note: 'Внёс из кармана' })
      return
    }

    case 'rule_save':
      return saveRule(s, c.rule)

    case 'rule_delete':
      if (!s.rules.some((r) => r.id === c.ruleId)) throw new GameError('Такого правила уже нет')
      s.rules = s.rules.filter((r) => r.id !== c.ruleId)
      return

    case 'upgrade': {
      if (s.stage !== 1) throw new GameError('Ларёк уже превратился в магазин')
      if (s.totalRevenue < SHOP_GOAL.revenue) throw new GameError(`Нужна выручка ${SHOP_GOAL.revenue} ₽ за всё время, сейчас ${s.totalRevenue} ₽`)
      const store = s.stores[0]!
      if (store.cash < SHOP_GOAL.cash) throw new GameError(`Нужно ${SHOP_GOAL.cash} ₽ в кассе, сейчас ${store.cash} ₽: часть уйдёт на переезд, остальное понадобится на закупку`)
      post(s, out.ops, { store, type: 'upgrade', source: 'player', cash: -SHOP_GOAL.price, note: 'Переезд из ларька в магазин' })
      store.kind = 'shop'
      s.stage = 2
      unlockProducts(s, store)
      return
    }

    case 'branch': {
      if (s.stage === 1) throw new GameError('Сначала вырасти из ларька в магазин')
      if (s.stores.length >= MAX_STORES) throw new GameError(`В сети уже ${MAX_STORES} точки, больше пока не открыть`)
      if (s.totalRevenue < BRANCH_GOAL.revenue) throw new GameError(`Нужна выручка ${BRANCH_GOAL.revenue} ₽ за всё время, сейчас ${s.totalRevenue} ₽`)
      const from = findStore(s, c.fromStoreId)
      const need = BRANCH_GOAL.price + BRANCH_GOAL.startCash
      if (from.cash < need) throw new GameError(`Нужно ${need} ₽ в кассе одной точки, сейчас ${from.cash} ₽`)
      const id = s.nextId.store++
      const store: Store = { id, name: BRANCH_NAMES[id - 2] ?? `Точка ${id}`, kind: 'branch', cash: 0, stock: {} }
      s.stores.push(store)
      s.stage = 3
      for (const each of s.stores) unlockProducts(s, each)
      post(s, out.ops, { store: from, type: 'upgrade', source: 'player', cash: -BRANCH_GOAL.price, note: `Открытие филиала «${store.name}»` })
      moveCash(out, from, store, BRANCH_GOAL.startCash)
      return
    }

    case 'move_cash': {
      const [from, to] = pair(s, c.fromStoreId, c.toStoreId)
      moveCash(out, from, to, whole(c.amount, 'Сумма', 1, 1e9))
      return
    }

    case 'move_goods': {
      const [from, to] = pair(s, c.fromStoreId, c.toStoreId)
      const id = knownProduct(c.productId)
      const qty = whole(c.qty, 'Количество', 1, 1000)
      if (line(from, id).qty < qty) throw new GameError(`На точке «${from.name}» только ${line(from, id).qty} шт.`)
      if (totalQty(to) + incomingQty(s, to.id) + qty > FORMATS[to.kind].capacity) throw new GameError(`На точке «${to.name}» нет места`)
      const goodsOut = post(s, out.ops, { store: from, type: 'goods_out', source: 'player', note: `Перемещение в «${to.name}»`, items: [{ productId: id, qty: -qty, unitPrice: 0 }] })
      const value = -goodsOut.items[0]!.valueDelta
      // Товар переезжает по своей закупочной стоимости, прибыль от перемещения не появляется.
      post(s, out.ops, { store: to, type: 'goods_in', source: 'player', note: `Перемещение из «${from.name}»`, items: [{ productId: id, qty, unitPrice: 0, value }] })
      return
    }

    case 'adapt_reset':
      resetAdaptation(s)
      return

    default:
      throw new GameError('Неизвестная команда')
  }
}

function saveRule(s: GameState, input: Omit<Rule, 'id'> & { id?: number }): void {
  const store = findStore(s, input?.storeId)
  const productId = knownProduct(input.productId)
  line(store, productId)
  if (input.mode !== 'fixed' && input.mode !== 'sales') throw new GameError('Неизвестный режим правила')
  if (input.mode === 'sales' && s.stage === 1) throw new GameError('Режим «по продажам» открывается вместе с магазином')
  const min = whole(input.min, 'Порог', 1, 1000)
  const target = whole(input.target, 'Пополнять до', 1, 1000)
  if (target <= min) throw new GameError('«Пополнять до» должно быть больше порога')
  const rule: Rule = {
    id: input.id ?? s.nextId.rule, storeId: store.id, productId, enabled: Boolean(input.enabled), mode: input.mode,
    min, target, days: whole(input.days, 'Дни запаса', 2, 14),
  }
  const twin = s.rules.find((r) => r.storeId === store.id && r.productId === productId && r.id !== rule.id)
  if (twin) throw new GameError(`Для товара «${product(productId).name}» правило уже есть, измени его`)

  const index = s.rules.findIndex((r) => r.id === input.id)
  if (index >= 0) {
    s.rules[index] = rule
    return
  }
  if (input.id !== undefined) throw new GameError('Такого правила уже нет')
  if (s.rules.filter((r) => r.storeId === store.id).length >= RULE_LIMIT[s.stage]) {
    throw new GameError(`В ларьке можно настроить ${RULE_LIMIT[1]} правила, в магазине ограничения нет`)
  }
  s.nextId.rule++
  s.rules.push(rule)
}

function moveCash(out: Outcome, from: Store, to: Store, amount: number): void {
  post(out.state, out.ops, { store: from, type: 'cash_out', source: 'player', cash: -amount, note: `Перевод в «${to.name}»` })
  post(out.state, out.ops, { store: to, type: 'cash_in', source: 'player', cash: amount, note: `Перевод из «${from.name}»` })
}

/** Добавляет на полки товары, открытые на текущем этапе. */
function unlockProducts(s: GameState, store: Store): void {
  for (const p of PRODUCTS) {
    if (p.stage <= s.stage) store.stock[p.id] ??= { qty: 0, value: 0, price: p.fairPrice, weight: ADAPT.start }
  }
}

export const deliverySum = (d: Delivery): number => d.items.reduce((sum, i) => sum + i.qty * i.unitCost, 0)

/** Денег нет, товара нет, в кармане пусто: продолжать нечем. */
export function isBankrupt(s: GameState): boolean {
  const cheapest = Math.min(...PRODUCTS.map((p) => p.cost))
  return s.pocket < cheapest && s.stores.every((x) => x.cash < cheapest && totalQty(x) === 0)
}

export const nextStage = (s: GameState): Stage | null => (s.stage === 1 ? 2 : s.stores.length < MAX_STORES ? 3 : null)

function findStore(s: GameState, id: number): Store {
  const store = s.stores.find((x) => x.id === id)
  if (!store) throw new GameError('Такой точки нет')
  return store
}

function pair(s: GameState, fromId: number, toId: number): [Store, Store] {
  if (fromId === toId) throw new GameError('Выбери две разные точки')
  return [findStore(s, fromId), findStore(s, toId)]
}

function findDelivery(s: GameState, id: number): Delivery {
  const d = s.deliveries.find((x) => x.id === id)
  if (!d) throw new GameError('Этой поставки уже нет')
  return d
}

function knownProduct(id: unknown): ProductId {
  if (!isProductId(id)) throw new GameError('Неизвестный товар')
  return id
}

function whole(value: unknown, label: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new GameError(`${label}: нужно целое число от ${min} до ${max}`)
  }
  return value
}
