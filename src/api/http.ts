import { GameError } from '../core/types'
import type { GameApi } from './types'

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api/${path}`, init)
  } catch {
    throw new Error('Сервер не отвечает. Партия сохранена в его базе: запусти сервер и нажми «Повторить»')
  }
  const data = await res.json().catch(() => null) as { error?: string } | null
  if (res.ok && data) return data as T
  const message = data?.error ?? 'Сервер ответил ошибкой, попробуй ещё раз'
  throw res.status === 422 ? new GameError(message) : new Error(message)
}

const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })

function query(params: object): string {
  const p = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') p.set(key, String(value))
  return p.toString()
}

export const httpApi: GameApi = {
  place: 'в базе SQLite на сервере',
  state: () => call('state'),
  command: (c) => call('command', post(c)),
  newGame: () => call('new-game', post({})),
  operations: (f) => call(`operations?${query(f)}`),
  report: (p) => call(`report?${query(p)}`),
  reconcile: () => call('reconcile'),
  journals: (storeId) => call(`journals?storeId=${storeId}`),
}
