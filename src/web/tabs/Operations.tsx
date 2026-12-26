import { useEffect, useState } from 'react'
import { PRODUCTS, product, type ProductId } from '../../core/catalog'
import { OP_TITLE, SOURCE_TITLE } from '../../core/titles'
import type { Operation, OpSource, OpType } from '../../core/types'
import type { OpFilter } from '../../db/queries'
import type { TabProps } from '../App'
import { clock, num, plural, rub, signed } from '../format'
import { useQuery } from '../hooks'
import { Dialog, Loaded, NumberField } from '../ui'

const SIZE = 25

export function Operations({ api, state, storeId, version }: TabProps) {
  const [f, setF] = useState<OpFilter>({ storeId })
  const [text, setText] = useState('')
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState<Operation | null>(null)
  const change = (part: OpFilter) => { setF({ ...f, ...part }); setPage(1) }

  // Поиск ждёт паузу в наборе, чтобы не дёргать базу на каждую букву.
  useEffect(() => {
    const t = setTimeout(() => { setF((old) => ({ ...old, text })); setPage(1) }, 250)
    return () => clearTimeout(t)
  }, [text])

  const filter = { ...f, page, size: SIZE }
  const query = useQuery(() => api.operations(filter), JSON.stringify(filter) + version)
  const storeName = (id: number) => state.stores.find((s) => s.id === id)?.name ?? ''

  return (
    <>
      <div className="filters">
        <input type="search" placeholder="Товар, номер или примечание" aria-label="Поиск по операциям" value={text} onChange={(e) => setText(e.target.value)} />
        <select aria-label="Точка" value={f.storeId ?? ''} onChange={(e) => change({ storeId: Number(e.target.value) || undefined })}>
          <option value="">Вся сеть</option>{state.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select aria-label="Тип операции" value={f.type ?? ''} onChange={(e) => change({ type: (e.target.value || undefined) as OpType | undefined })}>
          <option value="">Все типы</option>{Object.entries(OP_TITLE).map(([id, t]) => <option key={id} value={id}>{t}</option>)}
        </select>
        <select aria-label="Товар" value={f.productId ?? ''} onChange={(e) => change({ productId: (e.target.value || undefined) as ProductId | undefined })}>
          <option value="">Все товары</option>{PRODUCTS.filter((p) => p.stage <= state.stage).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select aria-label="Кто провёл" value={f.source ?? ''} onChange={(e) => change({ source: (e.target.value || undefined) as OpSource | undefined })}>
          <option value="">Кто угодно</option>{Object.entries(SOURCE_TITLE).map(([id, t]) => <option key={id} value={id}>{t}</option>)}
        </select>
        <span className="days">Дни <NumberField label="С дня" value={f.dayFrom ?? 1} min={1} max={state.day} onCommit={(dayFrom) => change({ dayFrom })} /> – <NumberField label="По день" value={f.dayTo ?? state.day} min={1} max={state.day} onCommit={(dayTo) => change({ dayTo })} /></span>
      </div>

      <Loaded query={query}>{({ rows, total }) => {
        const pages = Math.max(1, Math.ceil(total.count / SIZE))
        return (
          <>
            <p className="totals">
              <span>Найдено <b>{num(total.count)}</b> {plural(total.count, 'операция', 'операции', 'операций')}</span>
              <span>в кассу <b className="pos">{signed(total.cashIn)}</b></span><span>из кассы <b className="neg">{signed(total.cashOut)}</b></span>
              <span>пришло <b>{num(total.qtyIn)} шт.</b></span><span>ушло <b>{num(-total.qtyOut)} шт.</b></span>
            </p>
            {rows.length === 0 ? <div className="empty"><p>Таких операций нет. Измени фильтр или промотай пару дней.</p></div> : (
              <table className="cards ops">
                <thead><tr><th>№</th><th>Когда</th><th>Операция</th><th>Товары</th><th>Точка</th><th className="r">Касса</th><th className="r">Стало</th></tr></thead>
                <tbody>
                  {rows.map((o) => (
                    <tr key={o.id} onClick={() => setOpen(o)}>
                      <td className="mono"><button className="link" onClick={(e) => { e.stopPropagation(); setOpen(o) }} aria-label={`Открыть операцию ${o.id}`}>{o.id}</button></td>
                      <td data-label="Когда">день {o.day}, {clock(o.hour)}</td>
                      <td data-label="Операция"><span className={`kind ${o.type}`}>{OP_TITLE[o.type]}</span>{o.source === 'auto' && <small> авто</small>}</td>
                      <td data-label="Товары" className="goods">{o.items.length > 0 ? o.items.map((i) => `${product(i.productId).name} ${signed(i.qty, '')}`).join(', ') : o.note}</td>
                      <td data-label="Точка">{storeName(o.storeId)}</td>
                      <td data-label="Касса" className={`r ${o.cashDelta < 0 ? 'neg' : o.cashDelta > 0 ? 'pos' : ''}`}>{signed(o.cashDelta)}</td>
                      <td data-label="Стало" className="r">{rub(o.cashAfter)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="pager">
              <button disabled={page <= 1} onClick={() => setPage(page - 1)}>Новее</button>
              <span>{page} из {num(pages)}</span>
              <button disabled={page >= pages} onClick={() => setPage(page + 1)}>Старше</button>
            </div>
          </>
        )
      }}</Loaded>
      {open && <Receipt op={open} store={storeName(open.storeId)} close={() => setOpen(null)} />}
    </>
  )
}

/** Чек операции: что было, что изменилось, что стало. */
function Receipt({ op, store, close }: { op: Operation; store: string; close: () => void }) {
  return (
    <Dialog title={`${OP_TITLE[op.type]} №${op.id}`} close={close}>
      <div className="receipt">
        <p>{store}<br />День {op.day}, {clock(op.hour)}. {SOURCE_TITLE[op.source]}{op.note && <><br />{op.note}</>}</p>
        {op.items.map((i) => (
          <div key={i.productId} className="line">
            <span>{product(i.productId).name}</span><span>{Math.abs(i.qty)} × {i.unitPrice} ₽{i.unitPrice > 0 && ` = ${rub(Math.abs(i.qty) * i.unitPrice)}`}</span>
            <small>остаток {i.qtyBefore} → {i.qtyAfter} шт.</small><small>запас {signed(i.valueDelta)}</small>
          </div>
        ))}
        <div className="line sum"><span>Касса</span><span>{signed(op.cashDelta)}</span><small>было {rub(op.cashBefore)}</small><small>стало {rub(op.cashAfter)}</small></div>
        {op.ownerDelta !== 0 && <div className="line"><span>Карман</span><span>{signed(op.ownerDelta)}</span></div>}
      </div>
      <p className="hint">Проведённую операцию изменить нельзя, её защищает сама база.</p>
    </Dialog>
  )
}
