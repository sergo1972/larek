import { describe, expect, it } from 'vitest'
import { FORMATS, SHOP_GOAL, START_CASH, product } from '../src/core/catalog'
import { execute, isBankrupt } from '../src/core/game'
import { acceptChance } from '../src/core/simulation'
import type { GameState } from '../src/core/types'
import { fresh, kiosk, play } from './helpers'

const accept = { type: 'accept', deliveryId: 1 } as const

describe('поставка', () => {
  it('увеличивает запас и уменьшает деньги ровно на сумму накладной', () => {
    const { state, ops } = play(fresh(), accept)
    const sum = 25 * 20 + 12 * (45 + 48 + 40 + 15)
    expect(kiosk(state).cash).toBe(START_CASH - sum)
    expect(kiosk(state).stock.water!.qty).toBe(25)
    expect(ops[0]).toMatchObject({ type: 'supply', cashDelta: -sum, cashBefore: START_CASH })
    expect(ops[0]!.items[0]).toMatchObject({ qty: 25, qtyBefore: 0, qtyAfter: 25 })
  })

  it('без денег не принимается, машина остаётся ждать', () => {
    const s = play(fresh(), { type: 'withdraw', storeId: 1, amount: 4000 }).state
    expect(() => execute(s, accept)).toThrow(/в кассе 1000 ₽/)
    expect(s.deliveries).toHaveLength(1)
  })

  it('обычный заказ едет до завтра, срочный приезжает сразу и дороже', () => {
    const items = [{ productId: 'water' as const, qty: 10 }]
    const normal = play(fresh(), { type: 'order', storeId: 1, items, express: false }).state.deliveries[1]!
    const express = play(fresh(), { type: 'order', storeId: 1, items, express: true }).state.deliveries[1]!
    expect([normal.arrivesDay, normal.items[0]!.unitCost]).toEqual([2, 20])
    expect([express.arrivesDay, express.items[0]!.unitCost]).toEqual([1, 24])
    const s = play(fresh(), { type: 'order', storeId: 1, items, express: false }).state
    expect(() => execute(s, { type: 'accept', deliveryId: 2 })).toThrow(/в пути/)
  })

  it('не принимает заказ больше, чем помещается', () => {
    expect(() => execute(fresh(), { type: 'order', storeId: 1, items: [{ productId: 'water', qty: 500 }], express: false })).toThrow(/Не поместится/)
  })
})

describe('продажи', () => {
  it('уменьшают запас и увеличивают деньги, запас не уходит в минус', () => {
    const { state, ops } = play(fresh(), accept, { type: 'advance', hours: 60 })
    const sales = ops.filter((o) => o.type === 'sale')
    expect(sales.length).toBeGreaterThan(20)
    for (const op of sales) {
      expect(op.cashDelta).toBe(op.items.reduce((sum, i) => sum - i.qty * i.unitPrice, 0))
      for (const i of op.items) expect(i.qtyAfter).toBeGreaterThanOrEqual(0)
    }
    for (const l of Object.values(kiosk(state).stock)) expect(l.qty).toBeGreaterThanOrEqual(0)
  })

  it('с пустыми полками продаж нет, а спрос записан как упущенный', () => {
    const { ops, visits } = play(fresh(), { type: 'advance', hours: 12 })
    expect(ops.some((o) => o.type === 'sale')).toBe(false)
    expect(visits.flatMap((v) => v.missed).length).toBeGreaterThan(10)
  })

  it('чем дороже, тем реже покупают', () => {
    expect(acceptChance(40, 40)).toBeGreaterThan(acceptChance(55, 40))
    expect(acceptChance(80, 40)).toBe(0)
  })

  it('распродажа остатка списывает всю его стоимость без копеечных хвостов', () => {
    const { state } = play(fresh(), accept, { type: 'advance', hours: 360 })
    for (const l of Object.values(kiosk(state).stock)) if (l.qty === 0) expect(l.value).toBe(0)
  })
})

describe('деньги владельца', () => {
  it('хранятся отдельно от кассы и возвращаются обратно', () => {
    const s = play(fresh(), { type: 'withdraw', storeId: 1, amount: 700 }, { type: 'deposit', storeId: 1, amount: 200 }).state
    expect([kiosk(s).cash, s.pocket, s.totalWithdrawn]).toEqual([START_CASH - 500, 500, 700])
  })

  it('нельзя забрать больше, чем есть в кассе, и внести больше, чем в кармане', () => {
    expect(() => execute(fresh(), { type: 'withdraw', storeId: 1, amount: START_CASH + 1 })).toThrow(/Не хватает денег/)
    expect(() => execute(fresh(), { type: 'deposit', storeId: 1, amount: 1 })).toThrow(/В кармане/)
  })

  it('аренда берётся в любом случае, но покупать в минус нельзя', () => {
    const s = play(fresh(), { type: 'withdraw', storeId: 1, amount: START_CASH }, { type: 'advance', hours: 12 }).state
    expect(kiosk(s).cash).toBe(-FORMATS.kiosk.rent)
    expect(() => execute(s, accept)).toThrow()
    expect(isBankrupt(s)).toBe(false)
    expect(isBankrupt({ ...s, pocket: 0 })).toBe(true)
  })
})

describe('развитие', () => {
  const rich = (over: Partial<GameState>, cash: number): GameState => {
    const s = { ...fresh(), ...over }
    s.stores[0]!.cash = cash
    return s
  }

  it('ларёк становится магазином только при выручке и деньгах', () => {
    expect(() => execute(rich({}, 50_000), { type: 'upgrade' })).toThrow(/Нужна выручка/)
    expect(() => execute(rich({ totalRevenue: SHOP_GOAL.revenue }, SHOP_GOAL.cash - 1), { type: 'upgrade' })).toThrow(/в кассе/)
    const s = execute(rich({ totalRevenue: SHOP_GOAL.revenue }, SHOP_GOAL.cash), { type: 'upgrade' }).state
    expect([s.stage, kiosk(s).kind, kiosk(s).cash]).toEqual([2, 'shop', SHOP_GOAL.cash - SHOP_GOAL.price])
    expect(kiosk(s).stock.bread).toBeDefined()
  })

  it('филиал получает стартовую кассу переводом, деньги сети не появляются из воздуха', () => {
    const before = rich({ totalRevenue: 200_000, stage: 2 }, 60_000)
    const out = execute(before, { type: 'branch', fromStoreId: 1 })
    expect(out.state.stores.map((x) => x.cash)).toEqual([8_000, 12_000])
    expect(out.ops.map((o) => o.type)).toEqual(['upgrade', 'cash_out', 'cash_in'])
  })

  it('перемещение товара не меняет его общую стоимость', () => {
    let s = rich({ totalRevenue: 200_000, stage: 2 }, 60_000)
    s = play(s, accept, { type: 'branch', fromStoreId: 1 }, { type: 'move_goods', fromStoreId: 1, toStoreId: 2, productId: 'water', qty: 10 }).state
    const [a, b] = s.stores.map((x) => x.stock.water!)
    expect([a!.qty, b!.qty, a!.value + b!.value]).toEqual([15, 10, 25 * product('water').cost])
  })
})

describe('надёжность команд', () => {
  it('отказ не меняет исходное состояние', () => {
    const s = fresh()
    const copy = structuredClone(s)
    expect(() => execute(s, { type: 'withdraw', storeId: 1, amount: 1e6 })).toThrow()
    expect(s).toEqual(copy)
  })

  it.each([
    { type: 'order', storeId: 1, items: [{ productId: 'water', qty: -5 }], express: false },
    { type: 'order', storeId: 1, items: [{ productId: 'water', qty: 1.5 }], express: false },
    { type: 'order', storeId: 1, items: [{ productId: 'bread', qty: 5 }], express: false },
    { type: 'order', storeId: 1, items: [{ productId: 'constructor', qty: 5 }], express: false },
    { type: 'withdraw', storeId: 1, amount: -100 },
    { type: 'price', storeId: 1, productId: 'water', price: 0 },
    { type: 'advance', hours: 100_000 },
    { type: 'accept', deliveryId: 99 },
    { type: 'hack' },
  ])('не принимает плохую команду %j', (c) => {
    expect(() => execute(fresh(), c as never)).toThrow()
  })

  it('одинаковое зерно и действия дают одинаковую партию', () => {
    const run = () => play(fresh(42), accept, { type: 'advance', hours: 48 }).ops
    expect(run()).toEqual(run())
  })
})
