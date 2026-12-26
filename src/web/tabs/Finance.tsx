import { useState } from 'react'
import { product } from '../../core/catalog'
import type { Report } from '../../db/queries'
import type { TabProps } from '../App'
import { num, plural, rub, signed } from '../format'
import { useQuery } from '../hooks'
import { ProductIcon } from '../icons'
import { Loaded } from '../ui'

export function Finance({ api, state, version }: TabProps) {
  const [period, setPeriod] = useState(7)
  const [store, setStore] = useState(0)
  const dayFrom = period === 0 ? 1 : Math.max(1, state.day - period + 1)
  const p = { storeId: store || undefined, dayFrom, dayTo: state.day }
  const report = useQuery(() => api.report(p), JSON.stringify(p) + version)
  const checks = useQuery(() => api.reconcile(), String(version))

  return (
    <>
      <div className="filters">
        <select aria-label="Период" value={period} onChange={(e) => setPeriod(Number(e.target.value))}>
          <option value={1}>Сегодня</option><option value={7}>Последние 7 дней</option><option value={30}>Последние 30 дней</option><option value={0}>Всё время</option>
        </select>
        <select aria-label="Точка" value={store} onChange={(e) => setStore(Number(e.target.value))}>
          <option value={0}>Все точки</option>{state.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
      <Loaded query={report}>{(r) => <ReportView r={r} from={dayFrom} to={state.day} />}</Loaded>

      <div className="block">
        <h3>Сверка с журналом</h3>
        <p className="hint">Слева число, которое показывает игра. Справа то же число, посчитанное заново по всем операциям с первого дня.</p>
        <Loaded query={checks}>{(list) => {
          const bad = list.filter((c) => c.shown !== c.counted).length
          return <>
            <p className={bad ? 'verdict bad' : 'verdict'}>{bad ? `Не сходится: ${bad}` : `Всё сходится: ${list.length} ${plural(list.length, 'проверка', 'проверки', 'проверок')} из ${list.length}`}</p>
            <table className="cards"><thead><tr><th>Что сверяем</th><th>Как считаем</th><th className="r">В игре</th><th className="r">По журналу</th><th className="r">Разница</th></tr></thead>
              <tbody>{list.map((c) => <tr key={c.title}><td className="main"><b>{c.title}</b></td><td data-label="Как">{c.how}</td><td data-label="В игре" className="r">{num(c.shown)} {c.unit}</td><td data-label="По журналу" className="r">{num(c.counted)} {c.unit}</td><td data-label="Разница" className={`r ${c.shown === c.counted ? 'pos' : 'neg'}`}>{num(c.shown - c.counted)}</td></tr>)}</tbody></table>
          </>
        }}</Loaded>
      </div>
    </>
  )
}

function ReportView({ r, from, to }: { r: Report; from: number; to: number }) {
  const line = (title: string, value: number, note?: string, strong = false) => (
    <div className={strong ? 'line sum' : 'line'}><span>{title}</span><span className={value < 0 ? 'neg' : ''}>{signed(value)}</span>{note && <small className="wide">{note}</small>}</div>
  )
  return (
    <>
      <div className="two">
        <div className="receipt">
          <h3>Результат, дни {from}–{to}</h3>
          {line('Выручка', r.revenue, 'все чеки покупателей')}
          {line('Себестоимость', -r.cogs, 'закупочная цена только проданных штук')}
          {line('Аренда', -r.rent)}
          {line('Развитие', -r.development, 'переезд и открытие филиалов')}
          {line(r.result < 0 ? 'Убыток' : 'Прибыль', r.result, 'карман владельца сюда не входит', true)}
        </div>
        <div className="receipt">
          <h3>Деньги в кассе</h3>
          <div className="line"><span>Было</span><span>{rub(r.cashStart)}</span></div>
          {line('Продажи', r.revenue)}
          {line('Оплата поставок', -r.purchases, 'весь привезённый товар, даже непроданный')}
          {line('Аренда и развитие', -r.rent - r.development)}
          {line('Забрал себе', -r.withdrawn)}
          {r.deposited > 0 && line('Внёс обратно', r.deposited)}
          {r.otherCash !== 0 && line('Старт и переводы', r.otherCash)}
          <div className="line sum"><span>Стало</span><span>{rub(r.cashEnd)}</span></div>
        </div>
      </div>
      <p className="hint">Прибыль и касса расходятся, потому что часть денег лежит на полках. Запас по закупочным ценам был {rub(r.stockStart)}, стал {rub(r.stockEnd)}.</p>
      <DaysChart days={r.days} />
      {r.products.length > 0 && <div className="block"><h3>Что приносит деньги</h3>
        <table className="cards"><thead><tr><th>Товар</th><th className="r">Продано</th><th className="r">Выручка</th><th className="r">Себестоимость</th><th className="r">Наценка</th></tr></thead>
          <tbody>{r.products.map((p) => <tr key={p.productId}><td className="main"><ProductIcon id={p.productId} size={26} /><b>{product(p.productId).name}</b></td><td data-label="Продано" className="r">{num(p.qty)} шт.</td><td data-label="Выручка" className="r">{rub(p.revenue)}</td><td data-label="Себестоимость" className="r">{rub(p.cogs)}</td><td data-label="Наценка" className="r"><b>{rub(p.revenue - p.cogs)}</b></td></tr>)}</tbody></table>
      </div>}
    </>
  )
}

function DaysChart({ days }: { days: Report['days'] }) {
  const [pick, setPick] = useState<number | null>(null)
  const max = Math.max(1, ...days.flatMap((d) => [d.revenue, d.expenses]))
  const shown = days.slice(-60)
  if (shown.length < 2) return null
  const w = 720 / shown.length
  const active = shown.find((d) => d.day === pick) ?? shown.at(-1)!
  return (
    <div className="block chart">
      <h3>Выручка и расходы по дням</h3>
      <p className="legend"><span className="k rev">Выручка {rub(active.revenue)}</span><span className="k exp">Расходы {rub(active.expenses)}</span><span>день {active.day}</span></p>
      <svg viewBox="0 0 720 150" role="img" aria-label={`Выручка и расходы за ${shown.length} дней, максимум ${rub(max)}`} onMouseLeave={() => setPick(null)}>
        {shown.map((d, i) => {
          const h = (v: number) => (v / max) * 140
          const bw = Math.min(14, w * 0.4)
          return (
            <g key={d.day} onMouseEnter={() => setPick(d.day)} onClick={() => setPick(d.day)}>
              <rect x={i * w} width={w} height="150" className={active.day === d.day ? 'hit on' : 'hit'} />
              <rect x={i * w + w / 2 - bw} y={148 - h(d.revenue)} width={bw - 1} height={h(d.revenue)} className="rev" />
              <rect x={i * w + w / 2 + 1} y={148 - h(d.expenses)} width={bw - 1} height={h(d.expenses)} className="exp" />
            </g>
          )
        })}
        <path d="M0 148.500h720" className="axis" />
      </svg>
    </div>
  )
}
