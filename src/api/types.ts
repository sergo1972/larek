import type { Command, GameState } from '../core/types'
import type { Check, Journals, OpFilter, OpPage, Period, Report } from '../db/queries'
import type { CommandResult } from '../db/service'

/** Чем пользуется интерфейс. Реализаций две: по HTTP и прямо в браузере. */
export interface GameApi {
  readonly place: string
  state(): Promise<GameState>
  command(c: Command): Promise<CommandResult>
  newGame(): Promise<GameState>
  operations(f: OpFilter): Promise<OpPage>
  report(p: Period): Promise<Report>
  reconcile(): Promise<Check[]>
  journals(storeId: number): Promise<Journals>
}
