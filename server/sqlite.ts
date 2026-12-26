import { DatabaseSync, type StatementSync } from 'node:sqlite'
import type { Db, Param, Row } from '../src/db/driver'

export function openSqlite(path: string): Db {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON')
  // Подготовленные запросы переиспользуем: за месяц игры вставляются тысячи строк.
  const cache = new Map<string, StatementSync>()
  const prepare = (sql: string): StatementSync => {
    let st = cache.get(sql)
    if (!st) cache.set(sql, (st = db.prepare(sql)))
    return st
  }
  return {
    exec: (sql) => db.exec(sql),
    run: (sql, params: Param[] = []) => { prepare(sql).run(...params) },
    all: (sql, params: Param[] = []) => prepare(sql).all(...params) as Row[],
  }
}
