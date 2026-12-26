import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { GameService } from '../src/db/service'
import { createApp } from './app'
import { openSqlite } from './sqlite'

const port = Number(process.env.PORT ?? 3000)
const file = resolve(process.env.DB_FILE ?? 'data/larek.db')
mkdirSync(dirname(file), { recursive: true })

const game = new GameService(openSqlite(file))
// Слушаем только свой компьютер: входа по паролю в игре нет.
createApp(game, resolve('dist')).listen(port, process.env.HOST ?? '127.0.0.1', () => {
  console.log(`Игра: http://localhost:${port}  Сохранение: ${file}`)
})
