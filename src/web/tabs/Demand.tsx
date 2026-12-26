import { FORMATS, product, type ProductId } from '../../core/catalog'
import { ADAPT, loyalty } from '../../core/adaptation'
import { demand } from '../../core/simulation'
import type { TabProps } from '../App'
import { num, weight } from '../format'
import { useQuery } from '../hooks'
import { ProductIcon } from '../icons'
import { Loaded } from '../ui'

const percent = (v: number) => `${Math.round(v * 100)}%`

export function Demand({ api, state, storeId, version, run }: TabProps) {
  const store = state.stores.find((s) => s.id === storeId)!
  const log = useQuery(() => api.journals(storeId), `${storeId}:${version}`)
  const mood = loyalty(store)
  const base = FORMATS[store.kind].visitors
  const now = demand(state, store)
  const total = now.reduce((sum, d) => sum + d.weight, 0)

  return (
    <>
      <p className="lead">Покупатели запоминают точку. Каждый вечер игра смотрит, какую долю желающих получилось обслужить по каждому товару, и меняет спрос на завтра. Проведённые операции при этом не меняются.</p>
      <div className="two">
        <div className="block mood">
          <h3>Поток покупателей</h3>
          <p className="big">{num(Math.round(base * mood))} <small>в обычный день</small></p>
          <p className="hint">Базовый поток {base} × отношение к точке {weight(mood)}. Отношение складывается из весов ниже, частые товары важнее редких.</p>
        </div>
        <div className="block">
          <h3>Как считается вес</h3>
          <p className="formula">новый вес = старый + {weight(ADAPT.rate)} × (доля обслуженных − {percent(ADAPT.neutral)})</p>
          <p className="hint">Старт {weight(ADAPT.start)}, границы от {weight(ADAPT.min)} до {weight(ADAPT.max)}. Обслужены те, кто купил. Не обслужены те, кому не хватило товара или показалось дорого. Меньше {ADAPT.minRequests} запросов за день не учитываем.</p>
        </div>
      </div>

      <ul className="weights">
        {(Object.keys(store.stock) as ProductId[]).map((id) => {
          const w = store.stock[id]!.weight
          const share = (now.find((d) => d.item === id)?.weight ?? 0) / total
          const span = w >= 1 ? ADAPT.max - 1 : 1 - ADAPT.min
          const size = (Math.abs(w - 1) / span) * 50
          return (
            <li key={id}>
              <ProductIcon id={id} size={26} /><span>{product(id).name}</span>
              <span className="scale" aria-hidden="true"><i className={w >= 1 ? 'up' : 'down'} style={{ width: `${size}%`, [w >= 1 ? 'left' : 'right']: '50%' }} /></span>
              <b className={w > 1 ? 'pos' : w < 1 ? 'neg' : ''}>{weight(w)}</b><small>{percent(share)} запросов сегодня</small>
            </li>
          )
        })}
      </ul>
      <div className="row"><button onClick={() => run({ type: 'adapt_reset' }, 'Веса спроса снова равны 1, журнал не тронут')}>Сбросить адаптацию</button><span className="hint">Вернёт все веса к 1,00 на всех точках сети.</span></div>

      <div className="block">
        <h3>Дневник изменений</h3>
        <Loaded query={log}>{({ adapt }) => adapt.length === 0
          ? <div className="empty"><p>Первые изменения появятся после закрытия дня.</p></div>
          : <ul className="log">{adapt.map((e) => {
            const all = e.sold + e.missed + e.refused
            return <li key={e.id}><time>вечер дня {e.day}</time><span className={`kind ${e.after > e.before ? 'received' : 'short'}`}>{weight(e.before)} → {weight(e.after)}</span>
              <span><b>{product(e.productId).name}</b>: купили {e.sold} из {all} ({percent(e.sold / all)}){e.missed > 0 && `, не хватило товара ${e.missed}`}{e.refused > 0 && `, дорого ${e.refused}`}</span></li>
          })}</ul>}</Loaded>
      </div>
    </>
  )
}
