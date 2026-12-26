import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Query } from './hooks'

export function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} onClose={close} onClick={(e) => { if (e.target === ref.current) ref.current?.close() }} aria-label={title}>
      <div className="dialogBody">
        <header><h2>{title}</h2><button onClick={() => ref.current?.close()}>Закрыть</button></header>
        {children}
      </div>
    </dialog>
  )
}

/** Числовое поле, которое можно стереть и набрать заново: наверх уходит только целое число. */
export function NumberField({ value, onCommit, label, min = 0, max = 1_000_000, live = false }: {
  value: number; onCommit: (v: number) => void; label: string; min?: number; max?: number
  /** live: сообщать о каждом изменении, а не только по Enter и уходу из поля. */
  live?: boolean
}) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  const parse = (t: string): number | null => {
    const v = Number(t)
    return t.trim() !== '' && Number.isInteger(v) && v >= min && v <= max ? v : null
  }
  const commit = () => {
    const v = parse(draft)
    if (v === null) setDraft(String(value))
    else if (v !== value) onCommit(v)
  }
  return (
    <input
      className="number" inputMode="numeric" aria-label={label} value={draft}
      onChange={(e) => { setDraft(e.target.value); if (live) { const v = e.target.value === '' ? min : parse(e.target.value); if (v !== null) onCommit(v) } }}
      onFocus={(e) => e.target.select()} onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
    />
  )
}

/** Одинаковые состояния загрузки, ошибки и пустого списка для всех вкладок. */
export function Loaded<T>({ query, children }: { query: Query<T>; children: (data: T) => ReactNode }) {
  if (query.error) return <div className="empty bad"><p>{query.error}</p><button onClick={query.retry}>Повторить</button></div>
  if (!query.data) return <div className="empty"><p>Читаю журнал…</p></div>
  return <>{children(query.data)}</>
}

export function Bar({ value, max, tone = '' }: { value: number; max: number; tone?: string }) {
  return <span className={`bar ${tone}`}><i style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%` }} /></span>
}
