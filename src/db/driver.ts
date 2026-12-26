// Узкий интерфейс к SQLite. На сервере за ним стоит node:sqlite, в демо sql.js (SQLite в браузере).
// SQL-запросы и правила игры при этом одни и те же.
export type Param = string | number | null
export type Row = Record<string, string | number | null>

export interface Db {
  exec(sql: string): void
  run(sql: string, params?: Param[]): void
  all(sql: string, params?: Param[]): Row[]
}

export function transaction<T>(db: Db, work: () => T): T {
  db.exec('BEGIN')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
