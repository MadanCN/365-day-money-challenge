import { DEFAULT_PLAN, type AppData, type Fund, type NavEntry, type Tx, type TxType } from './types'
import { isIsoDate } from './dates'
import { checkLedger } from './ledger'
import { MAX_INCREMENT, MAX_START } from './challenge'

const APP = '365-day-money-challenge'
const LABEL: Record<TxType, string> = { saving: 'Saved', withdrawal: 'Withdrawn', invest: 'Invested', redeem: 'Redeemed' }

export const toBackup = (data: AppData) =>
  JSON.stringify({ app: APP, version: 1, exported_at: new Date().toISOString(), data }, null, 2)

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
type Rec = Record<string, unknown>
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown, dp: number) =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1e10 && Math.abs(v * 10 ** dp - Math.round(v * 10 ** dp)) < 1e-2

/** Checks every row before anything is replaced. Throws an Error with a readable reason. */
export function parseBackup(text: string): AppData {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('This file is not valid JSON. Choose a backup file downloaded from this app.')
  }
  if (!isRec(raw) || raw.app !== APP || !isRec(raw.data)) throw new Error('This is not a backup from the 365-Day Money Challenge.')
  if (raw.version !== 1) throw new Error('This backup was made by a newer version of the app.')
  const d = raw.data
  const fail = (what: string, i: number): never => {
    throw new Error(`The backup is damaged: ${what} ${i + 1} has a missing or invalid value. Nothing was changed.`)
  }
  const list = (k: string): unknown[] => {
    if (!Array.isArray(d[k])) throw new Error(`The backup is damaged: its ${k} list is missing. Nothing was changed.`)
    return d[k] as unknown[]
  }

  const c = d.challenge
  if (!isRec(c) || !isIsoDate(c.start_date) || (c.duration !== 365 && c.duration !== 366)) {
    throw new Error('The backup has no valid challenge start date. Nothing was changed.')
  }
  // Backups made before amounts could be chosen have neither value; they used ₹10 and ₹10.
  const start_amount = c.start_amount ?? DEFAULT_PLAN.start_amount
  const increment = c.increment ?? DEFAULT_PLAN.increment
  if (!num(start_amount, 2) || (start_amount as number) > MAX_START || !(increment === 0 || num(increment, 2)) || (increment as number) > MAX_INCREMENT) {
    throw new Error('The backup has an invalid first amount or daily increase. Nothing was changed.')
  }
  const ids = new Set<string>()
  const id = (v: unknown): v is string => typeof v === 'string' && UUID.test(v) && !ids.has(v) && !!ids.add(v)

  const funds = list('funds').map((f, i): Fund => {
    if (!isRec(f) || !id(f.id) || typeof f.name !== 'string' || !f.name.trim() || f.name.length > 120 ||
      !['Liquid', 'Overnight', 'Other'].includes(f.category as string)) return fail('fund', i)
    return { id: f.id, name: f.name, category: f.category as Fund['category'] }
  })
  const fundIds = new Set(funds.map((f) => f.id))
  const hasFund = (v: unknown): v is string => typeof v === 'string' && fundIds.has(v)

  const transactions = list('transactions').map((t, i): Tx => {
    if (!isRec(t) || !id(t.id) || !isIsoDate(t.date) || !num(t.amount, 2) || !((t.type as string) in LABEL)) return fail('transaction', i)
    const type = t.type as TxType
    const trade = type === 'invest' || type === 'redeem'
    if (type === 'saving' && !(Number.isInteger(t.day_number) && (t.day_number as number) >= 1 && (t.day_number as number) <= 366)) return fail('transaction', i)
    if (trade && !(hasFund(t.fund_id) && num(t.nav, 4) && num(t.units, 4))) return fail('transaction', i)
    const created = typeof t.created_at === 'string' && !Number.isNaN(Date.parse(t.created_at)) ? t.created_at : new Date().toISOString()
    return {
      id: t.id, type, date: t.date, amount: t.amount as number,
      day_number: type === 'saving' ? (t.day_number as number) : null,
      fund_id: trade ? (t.fund_id as string) : null,
      nav: trade ? (t.nav as number) : null,
      units: trade ? (t.units as number) : null,
      note: typeof t.note === 'string' ? t.note.slice(0, 200) : '',
      created_at: created,
    }
  })
  const seen = new Set<string>()
  const navs = list('navs').map((n, i): NavEntry => {
    if (!isRec(n) || !id(n.id) || !hasFund(n.fund_id) || !isIsoDate(n.date) || !num(n.nav, 8)) return fail('NAV entry', i)
    const key = n.fund_id + n.date
    if (seen.has(key)) return fail('NAV entry', i)
    seen.add(key)
    return { id: n.id, fund_id: n.fund_id, date: n.date, nav: n.nav as number }
  })

  const data: AppData = { challenge: { start_date: c.start_date, duration: c.duration, start_amount: start_amount as number, increment: increment as number }, funds, transactions, navs }
  const problem = checkLedger(data)
  if (problem) throw new Error(`The backup doesn't add up. ${problem} Nothing was changed.`)
  return data
}

/** Text cells that a spreadsheet would run as a formula are prefixed so they stay text. */
const cell = (v: string | number | null) => {
  if (v === null) return ''
  if (typeof v === 'number') return String(v)
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(data: AppData): string {
  const names = new Map(data.funds.map((f) => [f.id, f.name]))
  const rows = [...data.transactions]
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at))
    .map((t) => [t.date, LABEL[t.type], t.amount, t.day_number, t.fund_id ? names.get(t.fund_id) ?? '' : null, t.nav, t.units, t.note])
  // The byte-order mark makes Excel read ₹ and other characters correctly.
  return '\uFEFF' + [['Date', 'Type', 'Amount (INR)', 'Challenge day', 'Fund', 'NAV', 'Units', 'Note'], ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

export function download(name: string, mime: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
