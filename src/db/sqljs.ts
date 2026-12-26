// Тот же интерфейс Db поверх sql.js: SQLite, собранный в WebAssembly.
import type { Database, Statement } from 'sql.js'
import type { Db, Param, Row } from './driver'

export interface BrowserDb extends Db {
  /** Файл базы целиком, чтобы сохранить его между визитами. */
  dump(): Uint8Array
}

export function wrapSqlJs(db: Database): BrowserDb {
  const cache = new Map<string, Statement>()
  const prepare = (sql: string): Statement => {
    let st = cache.get(sql)
    if (!st) cache.set(sql, (st = db.prepare(sql)))
    return st
  }
  return {
    exec: (sql) => { db.exec(sql) },
    run: (sql, params: Param[] = []) => { prepare(sql).run(params) },
    all: (sql, params: Param[] = []) => {
      const st = prepare(sql)
      st.bind(params)
      const rows: Row[] = []
      while (st.step()) rows.push(st.getAsObject() as Row)
      st.reset()
      return rows
    },
    dump: () => {
      // export() закрывает подготовленные запросы, поэтому забываем их заранее.
      cache.clear()
      return db.export()
    },
  }
}
