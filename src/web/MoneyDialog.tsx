import { useState } from 'react'
import { DREAMS } from '../core/catalog'
import type { Command, GameState, Store } from '../core/types'
import { rub } from './format'
import { Bar, Dialog, NumberField } from './ui'

export function MoneyDialog({ state, store, run, close }: {
  state: GameState; store: Store; run: (c: Command, done?: string) => Promise<boolean>; close: () => void
}) {
  const [amount, setAmount] = useState(Math.max(0, Math.min(1000, store.cash)))
  const dream = DREAMS.find((d) => state.totalWithdrawn < d.sum)
  const move = async (type: 'withdraw' | 'deposit') => {
    const ok = await run({ type, storeId: store.id, amount }, type === 'withdraw' ? `${rub(amount)} теперь твои` : `Внёс ${rub(amount)} в кассу`)
    if (ok) close()
  }
  return (
    <Dialog title="Касса и карман" close={close}>
      <p>Касса принадлежит магазину: из неё платят за товар и аренду. Карман твой, на прибыль магазина он не влияет.</p>
      <dl className="pairs">
        <dt>Касса «{store.name}»</dt><dd>{rub(store.cash)}</dd>
        <dt>В кармане</dt><dd>{rub(state.pocket)}</dd>
        <dt>Забрал за всё время</dt><dd>{rub(state.totalWithdrawn)}</dd>
      </dl>
      <label className="field">Сумма<NumberField label="Сумма" value={amount} onCommit={setAmount} live /></label>
      <div className="row">
        <button className="primary" disabled={amount < 1} onClick={() => move('withdraw')}>Забрать себе</button>
        <button disabled={amount < 1} onClick={() => move('deposit')}>Внести в кассу</button>
      </div>
      <h3>На что коплю</h3>
      <ul className="dreams">
        {DREAMS.map((d) => <li key={d.title} className={state.totalWithdrawn >= d.sum ? 'done' : ''}><span>{d.title}</span><span>{rub(d.sum)}</span></li>)}
      </ul>
      {dream && <><Bar value={state.totalWithdrawn} max={dream.sum} /><p className="hint">До мечты «{dream.title}» осталось забрать {rub(dream.sum - state.totalWithdrawn)}.</p></>}
    </Dialog>
  )
}
