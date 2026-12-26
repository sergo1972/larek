import { useState } from 'react'
import { RULE_LIMIT, product, type ProductId } from '../../core/catalog'
import { ruleLevels } from '../../core/automation'
import type { Rule } from '../../core/types'
import type { TabProps } from '../App'
import { clock } from '../format'
import { useQuery } from '../hooks'
import { ProductIcon } from '../icons'
import { Loaded, NumberField } from '../ui'

const KIND = { ordered: 'заказ', received: 'приёмка', short: 'не хватило' }

export function Automation({ api, state, storeId, version, run }: TabProps) {
  const store = state.stores.find((s) => s.id === storeId)!
  const rules = state.rules.filter((r) => r.storeId === storeId)
  const free = (Object.keys(store.stock) as ProductId[]).filter((id) => !rules.some((r) => r.productId === id))
  const [pick, setPick] = useState<ProductId | ''>('')
  const productId = pick && free.includes(pick) ? pick : free[0]
  const log = useQuery(() => api.journals(storeId), `${storeId}:${version}`)
  const smart = state.stage > 1
  const full = rules.length >= RULE_LIMIT[state.stage]

  const save = (rule: Rule | Omit<Rule, 'id'>, done?: string) => run({ type: 'rule_save', rule }, done)
  const make = (id: ProductId): Omit<Rule, 'id'> => ({ storeId, productId: id, enabled: true, mode: smart ? 'sales' : 'fixed', min: 15, target: 40, days: 3 })
  const addAll = async () => { for (const id of free) if (!(await save(make(id)))) return }

  return (
    <>
      <p className="lead">Правило проверяет остаток каждый игровой час. Мало товара: заказывает машину на утро, сама её принимает и платит из кассы. Если денег не хватает, берёт столько штук, сколько может оплатить.</p>
      {rules.length > 0 && (
        <ul className="rules">
          {rules.map((r) => {
            const p = product(r.productId)
            const levels = ruleLevels(state, r)
            return (
              <li key={r.id} className={r.enabled ? '' : 'off'}>
                <span className="main"><ProductIcon id={r.productId} /><span><b>{p.name}</b><small>сейчас {store.stock[r.productId]!.qty} шт.</small></span></span>
                {smart && <select aria-label={`Режим: ${p.name}`} value={r.mode} onChange={(e) => save({ ...r, mode: e.target.value as Rule['mode'] })}><option value="fixed">по остатку</option><option value="sales">по продажам</option></select>}
                {r.mode === 'fixed'
                  ? <span className="sentence">Меньше <NumberField label={`Порог: ${p.name}`} value={r.min} min={1} max={999} onCommit={(min) => save({ ...r, min, target: Math.max(r.target, min + 1) })} /> шт. → заказать до <NumberField label={`Пополнять до: ${p.name}`} value={r.target} min={2} max={1000} onCommit={(target) => save({ ...r, target })} /></span>
                  : <span className="sentence">Запас на <NumberField label={`Дней запаса: ${p.name}`} value={r.days} min={2} max={14} onCommit={(days) => save({ ...r, days })} /> дн. <small>сейчас это: меньше {levels.min} → до {levels.target} шт.</small></span>}
                <span className="row">
                  <button onClick={() => save({ ...r, enabled: !r.enabled })}>{r.enabled ? 'Выключить' : 'Включить'}</button>
                  <button onClick={() => run({ type: 'rule_delete', ruleId: r.id }, 'Правило удалено')}>Удалить</button>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {full ? <p className="hint">В ларьке помещается {RULE_LIMIT[1]} правила. В магазине их можно завести на каждый товар.</p> : productId && (
        <div className="row add">
          <select aria-label="Товар для правила" value={productId} onChange={(e) => setPick(e.target.value as ProductId)}>{free.map((id) => <option key={id} value={id}>{product(id).name}</option>)}</select>
          <button className="primary" onClick={() => save(make(productId), `Правило для товара «${product(productId).name}» включено`)}>Добавить правило</button>
          {smart && free.length > 1 && <button onClick={addAll}>На все товары сразу</button>}
        </div>
      )}
      {smart && <p className="hint">Режим «по продажам» берёт среднее за последние 7 дней: порог равен полутора дням продаж, цель равна выбранному числу дней.</p>}

      <div className="block">
        <h3>Что сделала автоматизация</h3>
        <Loaded query={log}>{({ auto }) => auto.length === 0
          ? <div className="empty"><p>Пока ничего. Добавь правило и промотай день: здесь появятся заказ и приёмка.</p></div>
          : <ul className="log">{auto.map((e) => <li key={e.id}><time>день {e.day}, {clock(e.hour)}</time><span className={`kind ${e.kind}`}>{KIND[e.kind]}</span><span>{e.text}{e.opId && <small> операция №{e.opId}</small>}</span></li>)}</ul>}</Loaded>
      </div>
    </>
  )
}
