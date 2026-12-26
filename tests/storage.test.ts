import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import initSqlJs from 'sql.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../server/app'
import { openSqlite } from '../server/sqlite'
import type { Command } from '../src/core/types'
import { GameService } from '../src/db/service'
import { wrapSqlJs } from '../src/db/sqljs'
import { rule, service } from './helpers'

const month: Command[] = [
  { type: 'accept', deliveryId: 1 },
  { type: 'rule_save', rule: rule() },
  { type: 'rule_save', rule: rule({ productId: 'soda' }) },
  { type: 'price', storeId: 1, productId: 'gum', price: 40 },
  { type: 'withdraw', storeId: 1, amount: 500 },
  { type: 'advance', hours: 12 * 30 },
  { type: 'deposit', storeId: 1, amount: 100 },
]
const runMonth = (g: GameService) => { for (const c of month) g.command(c); return g }

describe('журнал и сверка', () => {
  const g = runMonth(service())

  it('после месяца игры каждая сверка сходится', () => {
    expect(g.operations({}).total.count).toBeGreaterThan(300)
    for (const c of g.reconcile()) expect(c.counted, c.title).toBe(c.shown)
  })

  it('сверка замечает подделку', () => {
    const db = openSqlite(':memory:')
    const broken = runMonth(new GameService(db, 7))
    db.run('UPDATE stores SET cash = cash + 1')
    expect(broken.reconcile().filter((c) => c.shown !== c.counted).map((c) => c.title)).toEqual(['Касса «Во дворе»'])
  })

  it('проведённую операцию нельзя изменить даже запросом в базу', () => {
    const db = openSqlite(':memory:')
    new GameService(db, 7)
    expect(() => db.run('UPDATE operations SET cash_delta = 0, cash_after = cash_before')).toThrow(/менять нельзя/)
  })

  it('отчёт: деньги и результат связаны балансом', () => {
    const r = g.report({ dayFrom: 5, dayTo: 20 })
    expect(r.cashEnd - r.cashStart).toBe(r.revenue - r.purchases - r.rent - r.development - r.withdrawn + r.deposited + r.otherCash)
    expect(r.cashEnd + r.stockEnd - r.cashStart - r.stockStart).toBe(r.result - r.withdrawn + r.deposited + r.otherCash)
    expect(r.days.reduce((sum, d) => sum + d.revenue, 0)).toBe(r.revenue)
    expect(r.products.reduce((sum, p) => sum + p.revenue, 0)).toBe(r.revenue)
  })

  it('фильтры и поиск по-русски работают вместе, итоги считаются по всему фильтру', () => {
    const page = g.operations({ type: 'supply', source: 'auto', productId: 'water', text: 'ВОДА', size: 2 })
    expect(page.rows).toHaveLength(2)
    expect(page.total.count).toBeGreaterThan(2)
    expect(page.rows.every((o) => o.items.some((i) => i.productId === 'water'))).toBe(true)
    expect(g.operations({ text: '100%' }).total.count).toBe(0)
  })

  it('листание не теряет и не повторяет строки', () => {
    const total = g.operations({}).total.count
    const ids = new Set<number>()
    for (let page = 1; page <= Math.ceil(total / 200); page++) for (const o of g.operations({ page, size: 200 }).rows) ids.add(o.id)
    expect(ids.size).toBe(total)
  })
})

describe('сохранение', () => {
  it('партия продолжается после перезапуска сервера', () => {
    const dir = mkdtempSync(join(tmpdir(), 'larek-'))
    const file = join(dir, 'game.db')
    const first = runMonth(service(7, file))
    const second = service(999, file)
    expect(second.state()).toEqual(first.state())
    rmSync(dir, { recursive: true, force: true })
  })

  it('отклонённая команда ничего не записывает', () => {
    const g = service()
    const before = [g.state(), g.operations({}).total]
    expect(() => g.command({ type: 'withdraw', storeId: 1, amount: 1e6 })).toThrow()
    expect([g.state(), g.operations({}).total]).toEqual(before)
  })

  it('браузерная база ведёт ту же партию, что и серверная', async () => {
    const SQL = await initSqlJs()
    const db = wrapSqlJs(new SQL.Database())
    const browser = new GameService(db, 7)
    for (const c of month) { browser.command(c); db.dump() }
    const server = runMonth(service())
    expect(browser.state()).toEqual(server.state())
    const reopened = new GameService(wrapSqlJs(new SQL.Database(db.dump())), 1)
    expect(reopened.report({ dayFrom: 1, dayTo: 30 })).toEqual(server.report({ dayFrom: 1, dayTo: 30 }))
  })
})

describe('HTTP', () => {
  const app = createApp(service(), '/nonexistent')
  let base = ''
  beforeAll(async () => {
    await new Promise<void>((done) => app.listen(0, '127.0.0.1', done))
    base = `http://127.0.0.1:${(app.address() as AddressInfo).port}`
  })
  afterAll(() => { app.close() })
  const command = (body: string) => fetch(`${base}/api/command`, { method: 'POST', body })

  it('выполняет команду и отдаёт журнал', async () => {
    expect((await command(JSON.stringify({ type: 'accept', deliveryId: 1 }))).status).toBe(200)
    const page = await (await fetch(`${base}/api/operations?type=supply`)).json()
    expect(page.total.count).toBe(1)
  })

  it('объясняет отказ и не падает на мусоре', async () => {
    const refused = await command(JSON.stringify({ type: 'withdraw', storeId: 1, amount: 1e6 }))
    expect(refused.status).toBe(422)
    expect((await refused.json()).error).toMatch(/Не хватает денег/)
    expect((await command('{oops')).status).toBe(400)
    expect((await command('null')).status).toBe(422)
    expect((await command('{"type":"rule_save"}')).status).toBe(422)
    expect((await fetch(`${base}/api/operations?page=abc`)).status).toBe(422)
    expect((await fetch(`${base}/..%2f..%2fetc%2fpasswd`)).status).toBe(404)
  })
})
