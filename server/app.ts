// HTTP-слой: разбирает запрос, зовёт GameService, отвечает JSON. Правил игры здесь нет.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'
import { GameError, type Command } from '../src/core/types'
import type { OpFilter } from '../src/db/queries'
import type { GameService } from '../src/db/service'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.wasm': 'application/wasm', '.png': 'image/png',
}
const MAX_BODY = 100_000

export function createApp(game: GameService, distDir: string): Server {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost')
      if (url.pathname.startsWith('/api/')) await api(game, req, res, url)
      else await statics(distDir, res, url.pathname)
    } catch (error) {
      if (error instanceof GameError) return json(res, 422, { error: error.message })
      if (error instanceof SyntaxError) return json(res, 400, { error: 'Тело запроса должно быть JSON' })
      console.error(error)
      if (!res.headersSent) json(res, 500, { error: 'Сервер не смог выполнить действие, прогресс не изменился' })
    }
  })
}

async function api(game: GameService, req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const p = url.searchParams
  const route = `${req.method} ${url.pathname}`
  switch (route) {
    case 'GET /api/state': return json(res, 200, game.state())
    case 'POST /api/command': return json(res, 200, game.command(await body(req) as Command))
    case 'POST /api/new-game': return json(res, 200, game.restart())
    case 'GET /api/operations': return json(res, 200, game.operations({
      storeId: int(p, 'storeId'), type: text(p, 'type') as OpFilter['type'], source: text(p, 'source') as OpFilter['source'],
      productId: text(p, 'productId') as OpFilter['productId'], text: text(p, 'text'),
      dayFrom: int(p, 'dayFrom'), dayTo: int(p, 'dayTo'), page: int(p, 'page'), size: int(p, 'size'),
    }))
    case 'GET /api/report': return json(res, 200, game.report({ storeId: int(p, 'storeId'), dayFrom: int(p, 'dayFrom') ?? 1, dayTo: int(p, 'dayTo') ?? game.state().day }))
    case 'GET /api/reconcile': return json(res, 200, game.reconcile())
    case 'GET /api/journals': return json(res, 200, game.journals(int(p, 'storeId') ?? 1))
    default: return json(res, 404, { error: 'Такого адреса нет' })
  }
}

const text = (p: URLSearchParams, key: string): string | undefined => p.get(key) || undefined

function int(p: URLSearchParams, key: string): number | undefined {
  const raw = p.get(key)
  if (!raw) return undefined
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 0) throw new GameError(`${key}: нужно целое число`)
  return value
}

async function body(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY) throw new GameError('Слишком большой запрос')
    chunks.push(chunk as Buffer)
  }
  const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (typeof value !== 'object' || value === null) throw new GameError('Неизвестная команда')
  return value
}

function json(res: ServerResponse, status: number, value: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(value))
}

async function statics(dir: string, res: ServerResponse, path: string): Promise<void> {
  const file = normalize(join(dir, path === '/' ? 'index.html' : decodeURIComponent(path)))
  if (!file.startsWith(normalize(dir) + sep)) return json(res, 404, { error: 'Файл не найден' })
  try {
    const content = await readFile(file)
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' })
    res.end(content)
  } catch {
    json(res, 404, { error: 'Файл не найден' })
  }
}
