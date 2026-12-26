import { openSqlite } from '../server/sqlite'
import { execute, newGame } from '../src/core/game'
import type { Command, GameState, Outcome } from '../src/core/types'
import { GameService } from '../src/db/service'

export const fresh = (seed = 7): GameState => newGame(seed).state
export const service = (seed = 7, file = ':memory:'): GameService => new GameService(openSqlite(file), seed)

/** Выполняет команды подряд и собирает всё, что произошло. */
export function play(state: GameState, ...commands: Command[]): Outcome {
  const all: Outcome = { state, ops: [], auto: [], adapt: [], visits: [] }
  for (const c of commands) {
    const out = execute(all.state, c)
    all.state = out.state
    all.ops.push(...out.ops)
    all.auto.push(...out.auto)
    all.adapt.push(...out.adapt)
    all.visits.push(...out.visits)
  }
  return all
}

export const kiosk = (s: GameState) => s.stores[0]!
export const rule = (over = {}) => ({ storeId: 1, productId: 'water' as const, enabled: true, mode: 'fixed' as const, min: 15, target: 40, days: 3, ...over })
