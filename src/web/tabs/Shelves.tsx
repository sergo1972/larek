import { useState } from 'react'
import { CLOSE_HOUR, EXPRESS_MARKUP, FORMATS, WEATHER, product, type Category, type ProductId } from '../../core/catalog'
import { averageSales, incomingQty } from '../../core/automation'
import { deliverySum } from '../../core/game'
import { totalQty } from '../../core/ledger'
import type { StockLine } from '../../core/types'
import type { TabProps } from '../App'
import { num, plural, rub } from '../format'
import { ProductIcon } from '../icons'
import { Bar, NumberField } from '../ui'

type View = 'all' | 'low' | 'ruled'

export function Shelves({ state, storeId, run }: TabProps) {
  const store = state.stores.find((s) => s.id === storeId)!
  const [text, setText] = useState('')
  const [category, setCategory] = useState<Category | ''>('')
  const [view, setView] = useState<View>('all')
  const [cart, setCart] = useState<Partial<Record<ProductId, number>>>({})

  const capacity = FORMATS[store.kind].capacity
  const incoming = incomingQty(state, storeId)
  const free = Math.max(0, capacity - totalQty(store) - incoming)
  const all = Object.entries(store.stock) as [ProductId, StockLine][]
  const rows = all.filter(([id, l]) => {
    const p = product(id)
    if (text && !p.name.toLowerCase().includes(text.trim().toLowerCase())) return false
    if (category && p.category !== category) return false
    if (view === 'low') return l.qty < Math.max(5, averageSales(state, storeId, id))
    if (view === 'ruled') return state.rules.some((r) => r.storeId === storeId && r.productId === id)
    return true
  })
  const categories = [...new Set(all.map(([id]) => product(id).category))]
  const items = (Object.entries(cart) as [ProductId, number][]).filter(([, qty]) => qty > 0).map(([productId, qty]) => ({ productId, qty }))
  const qty = items.reduce((sum, i) => sum + i.qty, 0)
  const cost = (markup: number) => items.reduce((sum, i) => sum + i.qty * Math.round(product(i.productId).cost * markup), 0)

  const order = async (express: boolean) => {
    const ok = await run({ type: 'order', storeId, items, express }, express ? 'Срочная машина уже у входа' : `Заказ на ${rub(cost(1))} приедет завтра к открытию, оплата при приёмке`)
    if (ok) setCart({})
  }
  /** Заказ на три дня вперёд по средним продажам, в пределах свободного места. */
  const suggest = () => {
    let left = free
    const next: Partial<Record<ProductId, number>> = {}
    for (const [id, l] of all) {
      const target = Math.ceil(Math.max(averageSales(state, storeId, id), 6) * 3)
      const need = Math.min(left, target - l.qty - incomingQty(state, storeId, id))
      if (need > 0) { next[id] = need; left -= need }
    }
    setCart(next)
  }
  const onWay = state.deliveries.filter((d) => d.storeId === storeId && d.arrivesDay > state.day)

  return (
    <>
      <div className="filters">
        <input type="search" placeholder="Найти товар" aria-label="Найти товар" value={text} onChange={(e) => setText(e.target.value)} />
        <select aria-label="Категория" value={category} onChange={(e) => setCategory(e.target.value as Category | '')}>
          <option value="">Все категории</option>{categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select aria-label="Какие товары показать" value={view} onChange={(e) => setView(e.target.value as View)}>
          <option value="all">Все остатки</option><option value="low">Заканчиваются</option><option value="ruled">С автозаказом</option>
        </select>
        <button onClick={suggest}>Подобрать заказ на 3 дня</button>
      </div>
      <p className="hint">
        На полках {num(totalQty(store))} из {capacity} шт., в пути {num(incoming)}. Сегодня {WEATHER[state.weather].hint}, завтра {WEATHER[state.tomorrow].hint}.
      </p>

      <table className="cards">
        <thead><tr><th>Товар</th><th>Остаток</th><th>Продаётся в день</th><th>Закупка</th><th>Моя цена</th><th>Заказать</th></tr></thead>
        <tbody>
          {rows.map(([id, l]) => {
            const p = product(id)
            const coming = incomingQty(state, storeId, id)
            const avg = averageSales(state, storeId, id)
            const ratio = l.price / p.fairPrice
            return (
              <tr key={id}>
                <td className="main"><ProductIcon id={id} /><span><b>{p.name}</b><small>{p.category}</small></span></td>
                <td data-label="Остаток"><span className="stack"><span className={l.qty === 0 ? 'neg' : ''}>{l.qty} шт.{coming > 0 && <small> +{coming} в пути</small>}</span><Bar value={l.qty} max={Math.max(30, avg * 3)} tone={l.qty < Math.max(5, avg) ? 'low' : ''} /></span></td>
                <td data-label="Продаётся в день">{avg ? num(Math.round(avg)) : 'пока неизвестно'}</td>
                <td data-label="Закупка">{p.cost} ₽</td>
                <td data-label="Моя цена">
                  <span className="price">
                    <NumberField label={`Цена: ${p.name}`} value={l.price} min={1} max={10000} onCommit={(price) => run({ type: 'price', storeId, productId: id, price }, `${p.name}: новая цена ${price} ₽`)} />
                    <small className={ratio > 1.15 || l.price <= p.cost ? 'neg' : ''}>{l.price <= p.cost ? 'в убыток' : ratio > 1.15 ? `дорого, привыкли к ${p.fairPrice}` : ratio < 0.9 ? 'дёшево' : `обычно ${p.fairPrice}`}</small>
                  </span>
                </td>
                <td data-label="Заказать">
                  <span className="stepper">
                    <button aria-label={`Меньше: ${p.name}`} disabled={!cart[id]} onClick={() => setCart({ ...cart, [id]: Math.max(0, (cart[id] ?? 0) - 10) })}>−</button>
                    <NumberField live label={`Заказать: ${p.name}`} value={cart[id] ?? 0} max={1000} onCommit={(v) => setCart({ ...cart, [id]: v })} />
                    <button aria-label={`Больше: ${p.name}`} onClick={() => setCart({ ...cart, [id]: Math.min(1000, (cart[id] ?? 0) + 10) })}>+</button>
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {rows.length === 0 && <div className="empty"><p>Под фильтр ничего не подошло.</p><button onClick={() => { setText(''); setCategory(''); setView('all') }}>Показать все товары</button></div>}

      {onWay.length > 0 && <div className="block"><h3>В пути, приедут завтра к открытию</h3><ul className="plain">
        {onWay.map((d) => <li key={d.id}><span>{d.source === 'auto' ? 'Автозаказ' : 'Твой заказ'}: {d.items.map((i) => `${product(i.productId).name.toLowerCase()} ${i.qty}`).join(', ')}</span>
          <span>{rub(deliverySum(d))} <button onClick={() => run({ type: 'reject', deliveryId: d.id }, 'Заказ отменён')}>Отменить</button></span></li>)}
      </ul></div>}

      {qty > 0 && (
        <div className="orderBar">
          <span><b>{num(qty)} шт. на {rub(cost(1))}</b><small>{qty > free ? `не поместится: свободно ${free}` : cost(1) > store.cash ? `в кассе сейчас ${rub(store.cash)}, платить при приёмке` : `свободно ещё ${num(free - qty)} ${plural(free - qty, 'место', 'места', 'мест')}`}</small></span>
          <button className="primary" disabled={qty > free} onClick={() => order(false)}>Привезти завтра</button>
          <button disabled={qty > free || state.hour >= CLOSE_HOUR} onClick={() => order(true)}>Срочно за {rub(cost(1 + EXPRESS_MARKUP))}</button>
        </div>
      )}
    </>
  )
}
