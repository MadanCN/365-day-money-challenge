import type { Challenge, Tx } from './types'
import { addDays, diffDays } from './dates'
import { paise } from './money'

export type Plan = Pick<Challenge, 'start_amount' | 'increment'>
export const MAX_START = 100_000
export const MAX_INCREMENT = 10_000

/** First amount + (day − 1) × daily increase, in paise. */
export const targetFor = (day: number, p: Plan) => paise(p.start_amount) + (day - 1) * paise(p.increment)
export const totalTarget = (c: Plan & Pick<Challenge, 'duration'>) =>
  c.duration * paise(c.start_amount) + (paise(c.increment) * c.duration * (c.duration - 1)) / 2

export type DayStatus = 'pending' | 'partial' | 'saved'

export interface Day {
  day: number
  date: string
  month: string
  target: number
  saved: number
  status: DayStatus
}

/** Status is always derived from recorded savings, never stored and never set by the calendar. */
export function buildDays(c: Challenge, txs: Tx[]): Day[] {
  const saved = new Map<number, number>()
  for (const t of txs) {
    if (t.type === 'saving' && t.day_number) saved.set(t.day_number, (saved.get(t.day_number) ?? 0) + paise(t.amount))
  }
  return Array.from({ length: c.duration }, (_, i) => {
    const day = i + 1
    const date = addDays(c.start_date, i)
    const target = targetFor(day, c)
    const s = saved.get(day) ?? 0
    return { day, date, month: date.slice(0, 7), target, saved: s, status: s >= target ? 'saved' : s > 0 ? 'partial' : 'pending' }
  })
}

export interface MonthRow {
  key: string
  target: number
  saved: number
  days: number
  completed: number
  cumTarget: number
  cumSaved: number
}

export function buildMonths(days: Day[]): MonthRow[] {
  const rows: MonthRow[] = []
  let cumTarget = 0
  let cumSaved = 0
  for (const d of days) {
    let row = rows.at(-1)
    if (!row || row.key !== d.month) {
      row = { key: d.month, target: 0, saved: 0, days: 0, completed: 0, cumTarget: 0, cumSaved: 0 }
      rows.push(row)
    }
    row.target += d.target
    row.saved += d.saved
    row.days++
    if (d.status === 'saved') row.completed++
    row.cumTarget = cumTarget += d.target
    row.cumSaved = cumSaved += d.saved
  }
  return rows
}

export interface Summary {
  target: number
  saved: number
  remaining: number
  completed: number
  partial: number
  pending: number
  /** Total saved divided by days since saving could begin; null until there is something to average. */
  averagePerDay: number | null
  averageDays: number
}

export function summarise(days: Day[], txs: Tx[], c: Challenge, now: string): Summary {
  const count = (s: DayStatus) => days.filter((d) => d.status === s).length
  const target = totalTarget(c)
  const saved = days.reduce((n, d) => n + d.saved, 0)
  const first = txs.filter((t) => t.type === 'saving').reduce((m, t) => (t.date < m ? t.date : m), c.start_date)
  const averageDays = Math.min(Math.max(diffDays(first, now) + 1, 0), c.duration)
  return {
    target,
    saved,
    remaining: target - saved,
    completed: count('saved'),
    partial: count('partial'),
    pending: count('pending'),
    averagePerDay: averageDays > 0 && saved > 0 ? Math.round(saved / averageDays) : null,
    averageDays,
  }
}
