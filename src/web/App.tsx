import { useCallback, useEffect, useRef, useState } from 'react'
import { CLOSE_HOUR, OPEN_HOUR, STAGE_TITLE, WEATHER } from '../core/catalog'
import type { Command, GameState, Visit } from '../core/types'
import type { GameApi } from '../api/types'
import type { CommandResult } from '../db/service'
import { clock, num, plural, rub, weekday } from './format'
import { Scene } from './Scene'
import { Guide } from './Guide'
import { Shelves } from './tabs/Shelves'
import { Operations } from './tabs/Operations'
import { Finance } from './tabs/Finance'
import { Automation } from './tabs/Automation'
import { Demand } from './tabs/Demand'
import { Growth } from './tabs/Growth'
import { MoneyDialog } from './MoneyDialog'

const TABS = [
  { id: 'shelves', title: 'Товары' },
  { id: 'auto', title: 'Автозаказ' },
  { id: 'demand', title: 'Спрос' },
  { id: 'ops', title: 'Операции' },
  { id: 'finance', title: 'Итоги' },
  { id: 'growth', title: 'Развитие' },
] as const
export type TabId = (typeof TABS)[number]['id']

export interface TabProps {
  api: GameApi
  state: GameState
  storeId: number
  /** Растёт после каждой команды: по нему вкладки перечитывают журнал. */
  version: number
  /** Выполняет команду. Возвращает false, если игра отказала. */
  run: (c: Command, done?: string) => Promise<boolean>
}

interface Toast { id: number; text: string; bad: boolean }

export function App({ api }: { api: GameApi }) {
  const [state, setState] = useState<GameState | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const [visits, setVisits] = useState<Visit[]>([])
  const [storeId, setStoreId] = useState(1)
  const [tab, setTab] = useState<TabId>('shelves')
  const [speed, setSpeed] = useState<0 | 1 | 3>(0)
  const [busy, setBusy] = useState(false)
  const [money, setMoney] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  const load = useCallback(() => {
    setFailure(null)
    api.state().then((s) => { setState(s); setVersion((v) => v + 1) }, (e: Error) => setFailure(e.message))
  }, [api])
  useEffect(load, [load])

  const toast = useCallback((text: string, bad = false) => {
    const id = Date.now() + Math.random()
    setToasts((all) => [...all, { id, text, bad }].slice(-2))
    setTimeout(() => setToasts((all) => all.filter((t) => t.id !== id)), bad ? 7000 : 4000)
  }, [])

  /** Команды идут строго по очереди: ход времени не обгонит действие игрока. */
  const send = useCallback((c: Command): Promise<CommandResult | null> => {
    const task = queue.current.then(async () => {
      try {
        const result = await api.command(c)
        setState(result.state)
        setVisits(result.visits)
        setVersion((v) => v + 1)
        return result
      } catch (e) {
        toast((e as Error).message, true)
        setSpeed(0)
        return null
      }
    })
    queue.current = task
    return task
  }, [api, toast])

  const run = useCallback(async (c: Command, done?: string) => {
    const ok = (await send(c)) !== null
    if (ok && done) toast(done)
    return ok
  }, [send, toast])

  useEffect(() => {
    if (speed === 0) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      if (!document.hidden) await send({ type: 'advance', hours: 1 })
      if (!stopped) timer = setTimeout(tick, speed === 1 ? 2200 : 700)
    }
    timer = setTimeout(tick, 150)
    return () => { stopped = true; clearTimeout(timer) }
  }, [speed, send])

  const skip = async (days: number) => {
    setSpeed(0)
    setBusy(true)
    const r = await send({ type: 'advance', hours: days * (CLOSE_HOUR - OPEN_HOUR) })
    setBusy(false)
    if (!r) return
    const { ops, sales, revenue, missed, auto } = r.summary
    toast(`Прошло ${days} ${plural(days, 'день', 'дня', 'дней')}: ${num(ops)} ${plural(ops, 'операция', 'операции', 'операций')}, ${num(sales)} ${plural(sales, 'чек', 'чека', 'чеков')} на ${rub(revenue)}, упущено ${num(missed)} шт., событий автозаказа ${num(auto)}`)
  }

  const restart = async () => {
    setSpeed(0)
    try {
      const s = await api.newGame()
      setState(s); setStoreId(1); setVisits([]); setVersion((v) => v + 1); setTab('shelves')
      toast('Новая партия началась')
    } catch (e) { toast((e as Error).message, true) }
  }

  if (failure) return <main className="splash"><h1>Не получилось загрузить партию</h1><p>{failure}</p><button className="primary" onClick={load}>Повторить</button></main>
  if (!state) return <main className="splash"><p>Открываю ларёк…</p></main>

  const store = state.stores.find((s) => s.id === storeId) ?? state.stores[0]!
  const waiting = state.deliveries.some((d) => d.storeId === store.id && d.source === 'player' && d.arrivesDay <= state.day)
  const props: TabProps = { api, state, storeId: store.id, version, run }

  return (
    <>
      <header className="hud">
        <div className="when">
          <strong>День {state.day}, {weekday(state.day)}</strong>
          <span>{state.hour >= CLOSE_HOUR ? 'закрыто' : clock(state.hour)} · {WEATHER[state.weather].title.toLowerCase()}, завтра {WEATHER[state.tomorrow].title.toLowerCase()}</span>
        </div>
        <button className="coin" onClick={() => setMoney(true)} title="Забрать себе или внести в кассу">
          <span>Касса</span><strong className={store.cash < 0 ? 'neg' : ''}>{rub(store.cash)}</strong>
        </button>
        <button className="coin pocket" onClick={() => setMoney(true)} title="Забрать себе или внести в кассу">
          <span>Мой карман</span><strong>{rub(state.pocket)}</strong>
        </button>
        <div className="time" role="group" aria-label="Ход времени">
          <button className={speed ? 'primary' : 'primary go'} disabled={busy} onClick={() => setSpeed(speed ? 0 : 1)}>{speed ? 'Пауза' : 'Торговать'}</button>
          <button aria-pressed={speed === 3} disabled={busy} onClick={() => setSpeed(speed === 3 ? 1 : 3)}>×3</button>
          <span className="sep" />
          {[1, 7, 30].map((d) => <button key={d} disabled={busy} onClick={() => skip(d)} title={`Сразу прожить ${d} дн. и создать поток операций`}>+{d} {plural(d, 'день', 'дня', 'дней')}</button>)}
        </div>
      </header>

      <main>
        <section className="stage">
          <Scene store={store} hour={state.hour} weather={state.weather} visits={visits} tick={version} truck={waiting} />
          {state.stores.length > 1 && (
            <div className="stores" role="group" aria-label="Точки сети">
              {state.stores.map((s) => (
                <button key={s.id} aria-pressed={s.id === store.id} onClick={() => setStoreId(s.id)}>
                  {s.name}<b className={s.cash < 0 ? 'neg' : ''}>{rub(s.cash)}</b>
                </button>
              ))}
            </div>
          )}
          <span className="stageName">{STAGE_TITLE[state.stage]}</span>
        </section>

        <Guide state={state} store={store} run={run} open={setTab} restart={restart} />

        <nav className="tabs" aria-label="Разделы">
          {TABS.map((t) => <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>{t.title}</button>)}
        </nav>

        <section className="panelBody" key={`${tab}:${store.id}`}>
          {tab === 'shelves' && <Shelves {...props} />}
          {tab === 'auto' && <Automation {...props} />}
          {tab === 'demand' && <Demand {...props} />}
          {tab === 'ops' && <Operations {...props} />}
          {tab === 'finance' && <Finance {...props} />}
          {tab === 'growth' && <Growth {...props} restart={restart} />}
        </section>
        <footer>Партия сохраняется {api.place}.</footer>
      </main>

      {money && <MoneyDialog state={state} store={store} run={run} close={() => setMoney(false)} />}
      <div className="toasts" role="status">{toasts.map((t) => <div key={t.id} className={t.bad ? 'toast bad' : 'toast'}>{t.text}</div>)}</div>
    </>
  )
}
