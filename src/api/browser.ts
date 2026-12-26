// Демо без сервера: SQLite работает в браузере, файл базы лежит в IndexedDB.
import initSqlJs from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import { GameService } from '../db/service'
import { wrapSqlJs } from '../db/sqljs'
import type { GameApi } from './types'

const KEY = 'save'

function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('larek', 1)
    req.onupgradeneeded = () => { req.result.createObjectStore('files') }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function createBrowserApi(): Promise<GameApi> {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl })
  // Приватный режим может запретить IndexedDB: тогда играем без сохранения.
  const idb = await openStore().catch(() => null)
  const saved = idb ? await request<Uint8Array | undefined>(idb.transaction('files').objectStore('files').get(KEY)) : undefined
  const db = wrapSqlJs(new SQL.Database(saved))
  const game = new GameService(db)

  let timer: ReturnType<typeof setTimeout> | undefined
  const flush = () => {
    if (timer === undefined) return
    clearTimeout(timer)
    timer = undefined
    idb?.transaction('files', 'readwrite').objectStore('files').put(db.dump(), KEY)
  }
  // Пишем не чаще раза в полсекунды и обязательно перед уходом со страницы.
  const save = () => { timer ??= setTimeout(flush, 500) }
  addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush() })
  if (!saved) save()

  return {
    place: idb ? 'в базе SQLite в этом браузере' : 'только до закрытия вкладки: браузер запретил хранилище',
    state: async () => game.state(),
    command: async (c) => { const result = game.command(c); save(); return result },
    newGame: async () => { const s = game.restart(); save(); return s },
    operations: async (f) => game.operations(f),
    report: async (p) => game.report(p),
    reconcile: async () => game.reconcile(),
    journals: async (storeId) => game.journals(storeId),
  }
}
