import { describe, expect, it } from 'vitest'
import type { AppData, Tx } from './types'
import { buildDays, buildMonths, summarise, totalTarget } from './challenge'
import { buildPortfolio, checkLedger } from './ledger'
import { parseBackup, toBackup, toCsv } from './backup'
import { addDays, defaultStart, yearSpan } from './dates'
import { inr, parsePositive, pct } from './money'

const F = '00000000-0000-4000-8000-000000000001'
let n = 10
const uid = () => `00000000-0000-4000-8000-${String(n++).padStart(12, '0')}`
const tx = (t: Partial<Tx>): Tx => ({
  id: uid(), type: 'saving', date: '2027-01-10', amount: 10, day_number: null, fund_id: null, nav: null, units: null,
  note: '', created_at: `2027-01-01T00:00:${String(n % 60).padStart(2, '0')}Z`, ...t,
})
const save = (day: number, amount: number, date = '2027-01-10') => tx({ day_number: day, amount, date })
const data = (transactions: Tx[], extra: Partial<AppData> = {}): AppData => ({
  challenge: { start_date: '2027-01-01', duration: 365, start_amount: 10, increment: 10 },
  funds: [{ id: F, name: 'Test Liquid Fund', category: 'Liquid' }], transactions, navs: [], ...extra,
})

describe('targets', () => {
  // Straight from day x ₹10. The original brief listed 12,600 / 31,500 / 49,650 / 77,400 / 1,09,240 for
  // Feb, Apr, Jun, Sep and Dec; those five don't follow the rule, although the yearly total is the same.
  it('derives monthly targets from the daily rule', () => {
    const days = buildDays({ start_date: '2027-01-01', duration: 365, start_amount: 10, increment: 10 }, [])
    const months = buildMonths(days)
    expect(months.map((m) => m.target / 100)).toEqual([4960, 12740, 23250, 31650, 42160, 49950, 61070, 70680, 77550, 89590, 95850, 108500])
    expect(months.at(-1)!.cumTarget).toBe(66795000)
    expect(totalTarget({ duration: 365, start_amount: 10, increment: 10 })).toBe(66795000)
    expect(days.at(-1)).toMatchObject({ day: 365, date: '2027-12-31', target: 365000, status: 'pending' })
  })
  it('handles leap years', () => {
    expect(yearSpan('2028-01-01')).toBe(366)
    expect(yearSpan('2027-03-01')).toBe(366)
    expect(yearSpan('2028-03-01')).toBe(365)
    expect(buildDays({ start_date: '2028-01-01', duration: 365, start_amount: 10, increment: 10 }, []).at(-1)!.date).toBe('2028-12-30')
    const full = buildDays({ start_date: '2028-01-01', duration: 366, start_amount: 10, increment: 10 }, [])
    expect(full[59].date).toBe('2028-02-29')
    expect(full.at(-1)!.date).toBe('2028-12-31')
    expect(totalTarget({ duration: 366, start_amount: 10, increment: 10 })).toBe(67161000)
  })
  it('supports a mid-month start', () => {
    const months = buildMonths(buildDays({ start_date: '2027-04-15', duration: 365, start_amount: 10, increment: 10 }, []))
    expect(months).toHaveLength(13)
    expect(months.reduce((s, m) => s + m.target, 0)).toBe(66795000)
  })
  it('picks a sensible default start', () => {
    expect(defaultStart('2026-12-30')).toBe('2027-01-01')
    expect(defaultStart('2027-02-10')).toBe('2027-01-01')
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01')
  })
})

describe('custom amounts', () => {
  const plan = (start_amount: number, increment: number) => ({ start_date: '2027-01-01', duration: 365 as const, start_amount, increment })
  it('works out every day and total from the first amount and the daily increase', () => {
    const c = plan(50, 5)
    const days = buildDays(c, [])
    expect([days[0], days[1], days[364]].map((d) => d.target / 100)).toEqual([50, 55, 1870])
    expect(totalTarget(c)).toBe(days.reduce((n, d) => n + d.target, 0))
    expect(buildMonths(days).at(-1)!.cumTarget).toBe(totalTarget(c))
  })
  it('allows a flat amount and paise', () => {
    expect(totalTarget(plan(100, 0))).toBe(3650000)
    const c = plan(1.25, 0.1)
    expect(totalTarget(c)).toBe(buildDays(c, []).reduce((n, d) => n + d.target, 0))
  })
  it('judges days and limits by the plan', () => {
    const d = data([save(1, 50)], { challenge: plan(50, 5) })
    expect(buildDays(d.challenge!, d.transactions)[0].status).toBe('saved')
    expect(checkLedger(d)).toBeNull()
    expect(checkLedger({ ...d, challenge: plan(20, 5) })).toMatch(/Day 1 needs ₹20/)
  })
  it('reads older backups as ₹10 and ₹10, and rejects bad amounts', () => {
    const raw = JSON.parse(toBackup(data([])))
    delete raw.data.challenge.start_amount
    delete raw.data.challenge.increment
    expect(parseBackup(JSON.stringify(raw)).challenge).toMatchObject({ start_amount: 10, increment: 10 })
    raw.data.challenge.increment = -5
    expect(() => parseBackup(JSON.stringify(raw))).toThrow(/daily increase/)
  })
})

describe('day status', () => {
  it('counts partial days separately and adds contributions together', () => {
    const d = data([save(5, 20), save(5, 30), save(12, 119.99), save(300, 3000)])
    const days = buildDays(d.challenge!, d.transactions)
    expect(days[4].status).toBe('saved')
    expect(days[11].status).toBe('partial')
    const s = summarise(days, d.transactions, d.challenge!, '2027-01-10')
    expect(s).toMatchObject({ saved: 316999, completed: 2, partial: 1, pending: 362, averageDays: 10, averagePerDay: 31700 })
    expect(s.saved + s.remaining).toBe(66795000)
  })
  it('refuses more than a day needs', () => {
    expect(checkLedger(data([save(5, 50), save(5, 0.01)]))).toMatch(/Day 5 needs ₹50/)
  })
})

describe('investments', () => {
  const base = () => [
    save(100, 1000, '2027-01-05'), save(200, 2000, '2027-01-05'),
    tx({ type: 'invest', date: '2027-01-06', amount: 1000, fund_id: F, nav: 100, units: 10 }),
    tx({ type: 'invest', date: '2027-01-08', amount: 1100, fund_id: F, nav: 110, units: 10 }),
  ]
  it('never counts a transfer as new savings', () => {
    const p = buildPortfolio(data(base()))
    expect(p).toMatchObject({ saved: 300000, cash: 90000, invested: 210000, value: 220000, net: 310000, unrealised: 10000 })
  })
  it('works out gains first-in first-out and keeps the totals consistent', () => {
    const d = data([...base(),
      tx({ type: 'redeem', date: '2027-02-01', amount: 1800, fund_id: F, nav: 120, units: 15 }),
      tx({ type: 'withdrawal', date: '2027-02-02', amount: 500 })],
      { navs: [{ id: uid(), fund_id: F, date: '2027-02-10', nav: 118 }] })
    const p = buildPortfolio(d)
    expect(checkLedger(d)).toBeNull()
    expect(p).toMatchObject({ realised: 25000, invested: 55000, value: 59000, unrealised: 4000, cash: 220000, saved: 300000 })
    expect(p.net).toBe(p.saved - p.withdrawn + p.realised + p.unrealised)
  })
  it('reports losses as negative', () => {
    const p = buildPortfolio(data(base(), { navs: [{ id: uid(), fund_id: F, date: '2027-03-01', nav: 90 }] }))
    expect(p.unrealised).toBe(-30000)
  })
  it('allows a same-day purchase and redemption, in whichever order they were typed', () => {
    const d = data([save(100, 1000, '2027-01-06'),
      tx({ type: 'redeem', date: '2027-01-06', amount: 500, fund_id: F, nav: 100, units: 5 }),
      tx({ type: 'invest', date: '2027-01-06', amount: 1000, fund_id: F, nav: 100, units: 10 })])
    expect(checkLedger(d)).toBeNull()
    expect(buildPortfolio(d)).toMatchObject({ cash: 50000, invested: 50000, value: 50000, realised: 0 })
  })
  it('blocks spending money or units that were not there yet', () => {
    expect(checkLedger(data([tx({ type: 'invest', date: '2027-01-04', amount: 10, fund_id: F, nav: 10, units: 1 }), save(5, 50, '2027-01-05')]))).toMatch(/₹10 short/)
    expect(checkLedger(data([...base(), tx({ type: 'redeem', date: '2027-01-07', amount: 1100, fund_id: F, nav: 110, units: 11 })]))).toMatch(/redeemed 1\.000 more units/)
    expect(checkLedger(data(base().slice(1)))).toMatch(/short/)
  })
})

describe('files and formatting', () => {
  it('round-trips a backup and rejects bad ones', () => {
    const d = data([save(3, 30), tx({ type: 'withdrawal', amount: 12.35, date: '2027-01-11' })])
    expect(parseBackup(toBackup(d))).toEqual(d)
    expect(() => parseBackup('nope')).toThrow(/not valid JSON/)
    expect(() => parseBackup('{}')).toThrow(/not a backup/)
    expect(() => parseBackup(toBackup(data([tx({ type: 'withdrawal', amount: 5 })])))).toThrow(/doesn't add up/)
    expect(() => parseBackup(toBackup(data([save(3, -5)])))).toThrow(/transaction 1/)
  })
  it('escapes CSV text', () => {
    expect(toCsv(data([{ ...save(3, 30), note: '=1+1, "x"' }]))).toContain('"\'=1+1, ""x"""')
  })
  it('formats rupees the Indian way', () => {
    expect(inr(66795000)).toBe('₹6,67,950')
    expect(inr(-12350)).toBe('−₹123.50')
    expect(pct(66794999, 66795000)).toBe('99.9%')
    expect(parsePositive('₹1,200.50', 2)).toBe(1200.5)
    expect(parsePositive('1.234', 2)).toBeNull()
    expect(parsePositive('-4', 2)).toBeNull()
    expect(parsePositive('0', 2)).toBeNull()
  })
})
