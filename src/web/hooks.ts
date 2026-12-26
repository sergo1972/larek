import { useCallback, useEffect, useRef, useState } from 'react'

export interface Query<T> { data: T | null; error: string | null; loading: boolean; retry: () => void }

/** Загружает данные заново при смене key. Ответ на устаревший запрос отбрасывает. */
export function useQuery<T>(load: () => Promise<T>, key: string): Query<T> {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const latest = useRef(load)
  latest.current = load

  useEffect(() => {
    let actual = true
    setLoading(true)
    latest.current().then(
      (value) => { if (actual) { setData(value); setError(null); setLoading(false) } },
      (e: Error) => { if (actual) { setError(e.message); setLoading(false) } },
    )
    return () => { actual = false }
  }, [key, attempt])

  return { data, error, loading, retry: useCallback(() => setAttempt((n) => n + 1), []) }
}
