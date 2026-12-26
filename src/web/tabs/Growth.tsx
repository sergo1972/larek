import { useState, type ReactNode } from 'react'
import { BRANCH_GOAL, FORMATS, MAX_STORES, PRODUCTS, SHOP_GOAL, product, type ProductId, type Stage } from '../../core/catalog'
import type { TabProps } from '../App'
import { rub } from '../format'
import { Bar, Dialog, NumberField } from '../ui'

const names = (stage: Stage) => PRODUCTS.filter((p) => p.stage === stage).map((p) => p.name.toLowerCase()).join(', ')

export function Growth({ state, storeId, run, restart }: TabProps & { restart: () => void }) {
  const [asking, setAsking] = useState(false)
  const store = state.stores.find((s) => s.id === storeId)!
  const need = BRANCH_GOAL.price + BRANCH_GOAL.startCash
  const max = state.stores.length >= MAX_STORES

  const step = (stage: Stage, title: string, gives: string, body?: ReactNode) => (
    <li className={state.stage === stage ? 'now' : state.stage > stage ? 'past' : ''}><h3>{title}</h3><p>{gives}</p>{body}</li>
  )
  const goal = (title: string, value: number, target: number) => (
    <div className="goal"><span>{title}</span><span>{rub(value)} из {rub(target)}</span><Bar value={value} max={target} tone={value >= target ? 'ok' : ''} /></div>
  )

  return (
    <>
      <ol className="path">
        {step(1, 'Ларёк', `${FORMATS.kiosk.capacity} мест на полках, 5 товаров, 2 правила автозаказа. Аренда ${rub(FORMATS.kiosk.rent)} в день.`)}
        {step(2, 'Магазин', `${FORMATS.shop.capacity} мест, вдвое больше покупателей, автозаказ без ограничений и режим «по продажам». Новые товары: ${names(2)}. Аренда ${rub(FORMATS.shop.rent)} в день.`,
          state.stage === 1 && <>
            {goal('Выручка за всё время', state.totalRevenue, SHOP_GOAL.revenue)}
            {goal('Деньги в кассе', store.cash, SHOP_GOAL.cash)}
            <p className="hint">Переезд стоит {rub(SHOP_GOAL.price)}. Остальное останется в кассе на закупку новых товаров.</p>
            <button className="primary" disabled={state.totalRevenue < SHOP_GOAL.revenue || store.cash < SHOP_GOAL.cash} onClick={() => run({ type: 'upgrade' }, 'Теперь у тебя магазин. Закажи новые товары')}>Переехать за {rub(SHOP_GOAL.price)}</button>
          </>)}
        {step(3, 'Торговая сеть', `До ${MAX_STORES} точек, у каждой свои касса, полки и покупатели. Деньги и товар можно перевозить между точками. Новые товары: ${names(3)}.`,
          state.stage >= 2 && (max ? <p className="hint">Все {MAX_STORES} точки открыты.</p> : <>
            {goal('Выручка за всё время', state.totalRevenue, BRANCH_GOAL.revenue)}
            {goal(`Касса «${store.name}»`, store.cash, need)}
            <p className="hint">Открытие стоит {rub(BRANCH_GOAL.price)}, ещё {rub(BRANCH_GOAL.startCash)} уйдут переводом в кассу новой точки. Полки там пустые: сразу закажи товар или заведи правила.</p>
            <button className="primary" disabled={state.totalRevenue < BRANCH_GOAL.revenue || store.cash < need} onClick={() => run({ type: 'branch', fromStoreId: storeId }, 'Филиал открыт. Переключись на него над витриной')}>Открыть филиал за {rub(need)}</button>
          </>))}
      </ol>
      {state.stores.length > 1 && <Transfers state={state} storeId={storeId} run={run} />}
      <div className="row"><button onClick={() => setAsking(true)}>Начать новую партию</button></div>
      {asking && <Dialog title="Начать заново?" close={() => setAsking(false)}>
        <p>Текущая партия, журнал и настройки удалятся. Вернуть их нельзя.</p>
        <button className="danger" onClick={() => { setAsking(false); restart() }}>Удалить и начать новую</button>
      </Dialog>}
    </>
  )
}

function Transfers({ state, storeId, run }: Pick<TabProps, 'state' | 'storeId' | 'run'>) {
  const from = state.stores.find((s) => s.id === storeId)!
  const others = state.stores.filter((s) => s.id !== storeId)
  const [to, setTo] = useState(others[0]!.id)
  const [amount, setAmount] = useState(5000)
  const [productId, setProduct] = useState<ProductId>('water')
  const [qty, setQty] = useState(10)
  const target = others.find((s) => s.id === to)?.name ?? ''
  return (
    <div className="block">
      <h3>Перевезти из «{from.name}»</h3>
      <div className="row add"><label>Куда <select value={to} onChange={(e) => setTo(Number(e.target.value))}>{others.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label></div>
      <div className="row add"><NumberField live label="Сумма перевода" value={amount} onCommit={setAmount} /> ₽
        <button disabled={amount < 1} onClick={() => run({ type: 'move_cash', fromStoreId: storeId, toStoreId: to, amount }, `${rub(amount)} переведены в «${target}»`)}>Перевести деньги</button></div>
      <div className="row add">
        <select aria-label="Товар" value={productId} onChange={(e) => setProduct(e.target.value as ProductId)}>{(Object.keys(from.stock) as ProductId[]).map((id) => <option key={id} value={id}>{product(id).name}, есть {from.stock[id]!.qty}</option>)}</select>
        <NumberField live label="Количество" value={qty} max={1000} onCommit={setQty} /> шт.
        <button disabled={qty < 1} onClick={() => run({ type: 'move_goods', fromStoreId: storeId, toStoreId: to, productId, qty }, `${product(productId).name}, ${qty} шт. уехали в «${target}»`)}>Перевезти товар</button>
      </div>
    </div>
  )
}
