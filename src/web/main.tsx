import { createRoot } from 'react-dom/client'
import '@fontsource-variable/onest/index.css'
import '@fontsource/pt-mono/index.css'
import './styles.css'
import { App } from './App'
import type { GameApi } from '../api/types'

const root = createRoot(document.getElementById('root')!)

async function start(): Promise<void> {
  const api: GameApi = import.meta.env.MODE === 'demo'
    ? await (await import('../api/browser')).createBrowserApi()
    : (await import('../api/http')).httpApi
  root.render(<App api={api} />)
}

start().catch((e: Error) => root.render(<main className="splash"><h1>Игра не запустилась</h1><p>{e.message}</p></main>))
