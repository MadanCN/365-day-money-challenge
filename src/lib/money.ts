/** All arithmetic is done in whole paise; rupee floats only exist at the edges. */
export const paise = (rupees: number) => Math.round(rupees * 100)
export const rupees = (p: number) => p / 100

const whole = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
const exact = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const units4 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 4 })
const nav4 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 4, maximumFractionDigits: 4 })

/** Formats paise as rupees with Indian grouping; paise are shown only when there are any. */
export const inr = (p: number) => {
  const r = Math.abs(p) / 100
  return (p < 0 ? '−' : '') + '₹' + (Math.round(p) % 100 === 0 ? whole : exact).format(r)
}
export const signedInr = (p: number) => (p > 0 ? '+' : '') + inr(p)
export const compactInr = (p: number) => {
  const r = p / 100
  if (r >= 10_000_000) return `₹${+(r / 10_000_000).toFixed(1)}Cr`
  if (r >= 100_000) return `₹${+(r / 100_000).toFixed(1)}L`
  if (r >= 1000) return `₹${+(r / 1000).toFixed(1)}K`
  return `₹${Math.round(r)}`
}
export const fmtUnits = (u: number) => units4.format(u)
export const fmtNav = (n: number) => '₹' + nav4.format(n)

/** Rounds down, so 99.99% never reads as a finished 100%. */
export const pct = (part: number, total: number) => {
  if (total <= 0) return '0%'
  const v = Math.floor((part / total) * 1000) / 10
  if (part > 0 && v === 0) return '<0.1%'
  return `${v}%`
}

/** Parses user input such as "1,200" or "₹1200.50". Returns null when it isn't a positive number. */
export const parsePositive = (input: string, decimals: number): number | null => {
  const s = input.replace(/[₹,\s]/g, '')
  if (!new RegExp(`^\\d{1,10}(\\.\\d{0,${decimals}})?$`).test(s)) return null
  const n = Number(s)
  return n > 0 ? n : null
}
