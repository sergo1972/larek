const whole = new Intl.NumberFormat('ru-RU')

export const num = (v: number): string => whole.format(v || 0).replace('-', '−')
export const rub = (v: number): string => `${num(v)}\u00a0₽`
export const signed = (v: number, unit = '\u00a0₽'): string => (v > 0 ? '+' : '') + num(v) + unit
export const weight = (v: number): string => v.toFixed(2).replace('.', ',')
export const clock = (hour: number): string => `${String(hour).padStart(2, '0')}:00`

const WEEK = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс']
export const weekday = (day: number): string => WEEK[(day - 1) % 7]!

/** plural(5, 'день', 'дня', 'дней') → «дней» */
export function plural(n: number, one: string, few: string, many: string): string {
  const d = Math.abs(n) % 100
  const last = d % 10
  if (d > 10 && d < 20) return many
  return last === 1 ? one : last >= 2 && last <= 4 ? few : many
}
