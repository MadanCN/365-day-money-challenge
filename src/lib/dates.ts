const DAY_MS = 86_400_000

export const isIsoDate = (s: unknown): s is string => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const t = Date.parse(s + 'T00:00:00Z')
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s
}

const toMs = (iso: string) => Date.parse(iso + 'T00:00:00Z')

/** Calendar arithmetic runs in UTC so daylight-saving changes can never shift a day. */
export const addDays = (iso: string, n: number) => new Date(toMs(iso) + n * DAY_MS).toISOString().slice(0, 10)
export const diffDays = (from: string, to: string) => Math.round((toMs(to) - toMs(from)) / DAY_MS)

/** Today on the user's own clock. */
export const today = () => {
  const d = new Date()
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}

const fmt = (opts: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', ...opts })
  return (iso: string) => f.format(toMs(iso))
}
export const shortDate = fmt({ day: 'numeric', month: 'short' })
export const longDate = fmt({ day: 'numeric', month: 'short', year: 'numeric' })
export const writtenDate = fmt({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
export const fullDate = fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const monthYear = fmt({ month: 'long', year: 'numeric' })
const monthShort = fmt({ month: 'short' })
export const monthLabel = (key: string) => monthYear(key + '-01')
export const monthShortLabel = (key: string) => monthShort(key + '-01')

/** Monday = 0 … Sunday = 6. */
export const weekday = (iso: string) => (new Date(toMs(iso)).getUTCDay() + 6) % 7

/** Days from the start date to the day before its anniversary: 366 when 29 February falls inside. */
export const yearSpan = (start: string) => {
  const [y, m, d] = start.split('-').map(Number)
  return Math.round((Date.UTC(y + 1, m - 1, d) - Date.UTC(y, m - 1, d)) / DAY_MS)
}

/** Late in the year, the challenge most likely starts next January. */
export const defaultStart = (now = today()) => {
  const [y, m] = now.split('-').map(Number)
  return `${m >= 11 ? y + 1 : y}-01-01`
}
