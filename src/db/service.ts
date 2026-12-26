// Партия целиком: загрузить, выполнить команду, сохранить одной транзакцией.
import { execute, newGame } from '../core/game'
import type { Command, GameState, Visit } from '../core/types'
import { transaction, type Db } from './driver'
import { appendJournals, loadState, saveState, wipe } from './repository'
import { SCHEMA } from './schema'
import * as q from './queries'

export interface CommandResult {
  state: GameState
  /** Визиты последнего часа: их рисует сцена. */
  visits: Visit[]
  /** Сколько чего произошло за команду. */
  summary: { ops: number; sales: number; revenue: number; missed: number; auto: number; adapted: number }
}

export class GameService {
  private readonly db: Db

  constructor(db: Db, seed: number = randomSeed()) {
    this.db = db
    db.exec(SCHEMA)
    if (!loadState(db)) this.restart(seed)
  }

  state(): GameState {
    return loadState(this.db)!
  }

  restart(seed: number = randomSeed()): GameState {
    const out = newGame(seed)
    transaction(this.db, () => {
      wipe(this.db)
      saveState(this.db, out.state)
      appendJournals(this.db, out)
    })
    return out.state
  }

  command(c: Command): CommandResult {
    // Состояние читаем внутри транзакции: если что-то упадёт, не изменится ничего.
    const out = transaction(this.db, () => {
      const next = execute(this.state(), c)
      saveState(this.db, next.state)
      appendJournals(this.db, next)
      return next
    })
    const sales = out.ops.filter((o) => o.type === 'sale')
    const last = out.visits.at(-1)?.hour
    return {
      state: out.state,
      visits: c.type === 'advance' && c.hours === 1 ? out.visits.filter((v) => v.hour === last) : [],
      summary: {
        ops: out.ops.length, sales: sales.length, revenue: sales.reduce((sum, o) => sum + o.cashDelta, 0),
        missed: out.visits.reduce((sum, v) => sum + v.missed.length, 0), auto: out.auto.length, adapted: out.adapt.length,
      },
    }
  }

  operations(f: q.OpFilter): q.OpPage { return q.listOperations(this.db, f) }
  report(p: q.Period): q.Report { return q.report(this.db, p) }
  reconcile(): q.Check[] { return q.reconcile(this.db, this.state()) }
  journals(storeId: number): q.Journals { return q.journals(this.db, storeId) }
}

const randomSeed = (): number => Math.floor(Math.random() * 2 ** 31)
