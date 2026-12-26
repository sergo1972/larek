import { describe, expect, it } from 'vitest'
import { ADAPT, loyalty, nextWeight } from '../src/core/adaptation'
import { ruleLevels } from '../src/core/automation'
import { execute } from '../src/core/game'
import { demand } from '../src/core/simulation'
import { fresh, kiosk, play, rule } from './helpers'

const accept = { type: 'accept', deliveryId: 1 } as const

describe('автозаказ', () => {
  it('заказывает при низком остатке, утром принимает и пишет, что изменилось', () => {
    const { state, ops, auto } = play(fresh(), accept, { type: 'rule_save', rule: rule() }, { type: 'advance', hours: 13 })
    expect(auto[0]).toMatchObject({ kind: 'ordered', productId: 'water' })
    const received = auto.find((e) => e.kind === 'received')!
    const op = ops.find((o) => o.id === received.opId)!
    expect(op).toMatchObject({ type: 'supply', source: 'auto', day: 2 })
    expect(received.text).toContain(`${op.cashBefore} → ${op.cashAfter}`)
    expect(state.deliveries.filter((d) => d.source === 'auto' && d.arrivesDay <= state.day)).toHaveLength(0)
  })

  it('не заказывает второй раз, пока товар в пути', () => {
    const { state } = play(fresh(), { type: 'reject', deliveryId: 1 }, { type: 'rule_save', rule: rule() }, { type: 'advance', hours: 5 })
    expect(state.deliveries.filter((d) => d.source === 'auto')).toHaveLength(1)
  })

  it('при нехватке денег берёт столько, на сколько хватает', () => {
    const { state, auto, ops } = play(
      fresh(), { type: 'reject', deliveryId: 1 }, { type: 'withdraw', storeId: 1, amount: 4400 },
      { type: 'rule_save', rule: rule() }, { type: 'advance', hours: 13 },
    )
    // 600 − 400 аренды = 200 ₽, это 10 бутылок по 20 ₽ вместо 40.
    expect(ops.find((o) => o.type === 'supply')!.items[0]!.qty).toBe(10)
    expect(auto.find((e) => e.kind === 'short')!.text).toContain('не хватило денег')
    expect(kiosk(state).cash).toBeGreaterThanOrEqual(0)
  })

  it('выключенное правило молчит', () => {
    expect(play(fresh(), { type: 'rule_save', rule: rule({ enabled: false }) }, { type: 'advance', hours: 12 }).auto).toHaveLength(0)
  })

  it('в ларьке не больше двух правил и нет режима «по продажам»', () => {
    const s = play(fresh(), { type: 'rule_save', rule: rule() }, { type: 'rule_save', rule: rule({ productId: 'gum' }) }).state
    expect(() => execute(s, { type: 'rule_save', rule: rule({ productId: 'soda' }) })).toThrow(/2 правила/)
    expect(() => execute(fresh(), { type: 'rule_save', rule: rule({ mode: 'sales' }) })).toThrow(/вместе с магазином/)
    expect(() => execute(s, { type: 'rule_save', rule: rule() })).toThrow(/уже есть/)
  })

  it('режим «по продажам» считает порог по средним продажам', () => {
    const s = { ...fresh(), history: { '1:water': [10, 20, 30] } }
    expect(ruleLevels(s, { ...rule({ mode: 'sales' }), id: 1 })).toEqual({ min: 30, target: 60 })
  })
})

describe('адаптация спроса', () => {
  it('растёт, когда товар есть, и падает, когда полка пустая', () => {
    expect(nextWeight(1, { sold: 10, missed: 0, refused: 0 })).toBe(1.045)
    expect(nextWeight(1, { sold: 0, missed: 10, refused: 0 })).toBe(0.895)
    expect(nextWeight(1, { sold: 7, missed: 2, refused: 1 })).toBe(1)
  })

  it('не выходит за границы и не верит паре случайных покупателей', () => {
    expect(nextWeight(ADAPT.max, { sold: 50, missed: 0, refused: 0 })).toBe(ADAPT.max)
    expect(nextWeight(ADAPT.min, { sold: 0, missed: 50, refused: 0 })).toBe(ADAPT.min)
    expect(nextWeight(1, { sold: 0, missed: 2, refused: 0 })).toBe(1)
  })

  it('меняет будущий спрос, сброс возвращает исходные веса и не трогает журнал', () => {
    const day = play(fresh(), { type: 'advance', hours: 12 })
    expect(day.adapt.length).toBeGreaterThan(0)
    expect(loyalty(kiosk(day.state))).toBeLessThan(1)
    const reset = execute(day.state, { type: 'adapt_reset' })
    expect(loyalty(kiosk(reset.state))).toBe(1)
    expect(reset.ops).toHaveLength(0)
    const water = (s: typeof day.state) => demand(s, kiosk(s)).find((d) => d.item === 'water')!.weight
    expect(water(day.state)).toBeLessThan(water(reset.state))
  })
})
