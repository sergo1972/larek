// Одна подсказка за раз: самое важное, что игрок может сделать прямо сейчас.
import type { ReactNode } from 'react'
import { BRANCH_GOAL, FORMATS, MAX_STORES, SHOP_GOAL, product, type ProductId } from '../core/catalog'
import { incomingQty } from '../core/automation'
import { deliverySum, isBankrupt } from '../core/game'
import { totalQty } from '../core/ledger'
import type { Command, GameState, Store } from '../core/types'
import type { TabId } from './App'
import { num, rub } from './format'
import { ProductIcon } from './icons'

export function Guide({ state, store, run, open, restart }: {
  state: GameState; store: Store; run: (c: Command, done?: string) => Promise<boolean>; open: (t: TabId) => void; restart: () => void
}) {
  const box = (tone: string, title: string, text: ReactNode, actions?: ReactNode) => (
    <section className={`guide ${tone}`} aria-live="polite"><div><h2>{title}</h2><div className="guideText">{text}</div></div>{actions && <div className="row">{actions}</div>}</section>
  )

  if (isBankrupt(state)) {
    return box('alert', 'Деньги и товар кончились', <p>Касса и карман пусты, продавать нечего. Журнал остаётся на месте: по нему видно, куда ушли деньги.</p>,
      <><button className="primary" onClick={restart}>Начать заново</button><button onClick={() => open('finance')}>Посмотреть итоги</button></>)
  }

  const truck = state.deliveries.find((d) => d.storeId === store.id && d.source === 'player' && d.arrivesDay <= state.day)
  if (truck) {
    const sum = deliverySum(truck)
    const short = sum > store.cash
    return box('truckBox', 'Машина у входа', <>
      <p className="load">{truck.items.map((i) => <span key={i.productId}><ProductIcon id={i.productId} size={26} />{i.qty} × {i.unitCost} ₽</span>)}</p>
      <p>{short
        ? `Поставка стоит ${rub(sum)}, а в кассе ${rub(store.cash)}. Машина подождёт: продай остатки, внеси деньги из кармана или откажись.`
        : `Поставка стоит ${rub(sum)}. После приёмки в кассе останется ${rub(store.cash - sum)}.`}</p>
    </>, <>
      <button className="primary" onClick={() => run({ type: 'accept', deliveryId: truck.id }, `Поставка принята: касса ${rub(store.cash)} → ${rub(store.cash - sum)}`)}>Принять за {rub(sum)}</button>
      <button onClick={() => run({ type: 'reject', deliveryId: truck.id }, 'Машина уехала, деньги на месте')}>Отказаться</button>
    </>)
  }

  if (store.cash < 0) {
    return box('alert', 'Касса в минусе', <p>Аренду взяли в долг: {rub(store.cash)}. Пока касса не выйдет в плюс, закупать товар нельзя. Продай остатки или внеси деньги из кармана.</p>)
  }

  const incoming = incomingQty(state, store.id)
  if (totalQty(store) === 0 && incoming === 0) {
    return box('alert', 'Полки пустые', <p>Покупатели приходят, ничего не находят и запоминают это. Закажи товар: обычная машина приедет завтра, срочная сразу.</p>,
      <button className="primary" onClick={() => open('shelves')}>Заказать товар</button>)
  }

  const canShop = state.stage === 1 && state.totalRevenue >= SHOP_GOAL.revenue && store.cash >= SHOP_GOAL.cash
  const canBranch = state.stage >= 2 && state.stores.length < MAX_STORES && state.totalRevenue >= BRANCH_GOAL.revenue
    && state.stores.some((s) => s.cash >= BRANCH_GOAL.price + BRANCH_GOAL.startCash)
  if (canShop || canBranch) {
    return box('go', canShop ? 'Хватает на магазин' : 'Хватает на филиал', <p>{canShop ? 'Больше места, пять новых товаров и автозаказ без ограничений.' : 'Ещё одна точка со своей кассой, полками и покупателями.'}</p>,
      <button className="primary" onClick={() => open('growth')}>Посмотреть условия</button>)
  }

  const rules = state.rules.filter((r) => r.storeId === store.id && r.enabled)
  const low = (Object.entries(store.stock) as [ProductId, { qty: number }][])
    .filter(([id, l]) => l.qty < 5 && incomingQty(state, store.id, id) === 0).map(([id]) => product(id).name.toLowerCase())
  if (low.length > 0) {
    return box('', 'Заканчивается товар', <p>{low.join(', ')}. Без товара покупатель уйдёт ни с чем, а спрос на эту позицию завтра снизится.</p>,
      <><button className="primary" onClick={() => open('shelves')}>Заказать</button><button onClick={() => open('auto')}>Поручить автозаказу</button></>)
  }
  if (rules.length === 0) {
    return box('', 'Поручи закупку правилу', <p>Например: воды меньше 15 штук, значит, заказать до 40. Правило сработает само, даже если промотать месяц.</p>,
      <button className="primary" onClick={() => open('auto')}>Настроить автозаказ</button>)
  }

  const goal = state.stage === 1 ? SHOP_GOAL.revenue : BRANCH_GOAL.revenue
  const next = state.stores.length >= MAX_STORES
    ? `Сеть собрана. Теперь главное, сколько ты забрал себе: ${rub(state.totalWithdrawn)}.`
    : `До ${state.stage === 1 ? 'магазина' : 'следующей точки'} нужна выручка ${rub(goal)}, сейчас ${rub(state.totalRevenue)}.`
  return box('calm', 'Торговля идёт', <p>{next} Занято {num(totalQty(store))} из {FORMATS[store.kind].capacity} мест на полках{incoming > 0 ? `, ещё ${num(incoming)} шт. в пути` : ''}.</p>)
}
