import { DEFAULT_PLAN, type AppData, type Fund, type Tx } from './types'
import { inr, paise, fmtUnits } from './money'
import { longDate } from './dates'
import { targetFor } from './challenge'

const U = 10_000 // units are held as whole ten-thousandths
export const toUnits = (u: number) => Math.round(u * U)
export const fromUnits = (u: number) => u / U

/** Within one date, purchases come before redemptions so a same-day redemption finds its units. */
const ORDER = { saving: 0, invest: 1, redeem: 2, withdrawal: 3 } as const
const byTime = (a: Tx, b: Tx) =>
  a.date.localeCompare(b.date) || ORDER[a.type] - ORDER[b.type] || a.created_at.localeCompare(b.created_at)

interface Lot { units: number; cost: number }

export interface Holding {
  fund: Fund
  units: number
  cost: number
  value: number
  unrealised: number
  realised: number
  nav: number | null
  navDate: string | null
  /** True when no NAV has been entered since the last purchase or redemption. */
  navFromTrade: boolean
}

export interface Portfolio {
  saved: number
  withdrawn: number
  investedGross: number
  redeemed: number
  /** 1. Saved but not invested. */
  cash: number
  /** 2. Cost of units still held. */
  invested: number
  /** 3. What those units are worth now. */
  value: number
  /** 4. cash + value. */
  net: number
  unrealised: number
  realised: number
  holdings: Holding[]
}

/** Takes units from the oldest purchases first (FIFO) and returns what they cost. */
function takeFifo(lots: Lot[], units: number): number {
  let cost = 0
  while (units > 0 && lots.length) {
    const lot = lots[0]
    if (lot.units <= units) {
      cost += lot.cost
      units -= lot.units
      lots.shift()
    } else {
      const part = Math.round((lot.cost * units) / lot.units)
      cost += part
      lot.cost -= part
      lot.units -= units
      units = 0
    }
  }
  return cost
}

/** Latest price for a fund, using only figures the user has entered. */
export function latestNav(data: Pick<AppData, 'navs' | 'transactions'>, fundId: string) {
  let best: { date: string; nav: number; fromTrade: boolean } | null = null
  for (const t of data.transactions) {
    if (t.fund_id === fundId && t.nav && (!best || t.date >= best.date)) best = { date: t.date, nav: t.nav, fromTrade: true }
  }
  for (const n of data.navs) {
    if (n.fund_id === fundId && (!best || n.date >= best.date)) best = { date: n.date, nav: n.nav, fromTrade: false }
  }
  return best
}

export function buildPortfolio(data: AppData): Portfolio {
  const p: Portfolio = {
    saved: 0, withdrawn: 0, investedGross: 0, redeemed: 0, cash: 0, invested: 0, value: 0, net: 0,
    unrealised: 0, realised: 0, holdings: [],
  }
  const lots = new Map<string, Lot[]>()
  const realised = new Map<string, number>()
  for (const t of [...data.transactions].sort(byTime)) {
    const amount = paise(t.amount)
    if (t.type === 'saving') p.saved += amount
    else if (t.type === 'withdrawal') p.withdrawn += amount
    else {
      const id = t.fund_id!
      const fundLots = lots.get(id) ?? []
      lots.set(id, fundLots)
      if (t.type === 'invest') {
        p.investedGross += amount
        fundLots.push({ units: toUnits(t.units!), cost: amount })
      } else {
        p.redeemed += amount
        realised.set(id, (realised.get(id) ?? 0) + amount - takeFifo(fundLots, toUnits(t.units!)))
      }
    }
  }
  p.cash = p.saved + p.redeemed - p.investedGross - p.withdrawn
  for (const fund of data.funds) {
    const l = lots.get(fund.id) ?? []
    const units = l.reduce((n, x) => n + x.units, 0)
    const cost = l.reduce((n, x) => n + x.cost, 0)
    const price = latestNav(data, fund.id)
    const value = units === 0 || !price ? 0 : paise(fromUnits(units) * price.nav)
    const h: Holding = {
      fund, units, cost, value,
      unrealised: value - cost,
      realised: realised.get(fund.id) ?? 0,
      nav: price?.nav ?? null,
      navDate: price?.date ?? null,
      navFromTrade: price?.fromTrade ?? false,
    }
    p.holdings.push(h)
    p.invested += cost
    p.value += value
    p.unrealised += h.unrealised
    p.realised += h.realised
  }
  p.net = p.cash + p.value
  return p
}

/**
 * Replays the whole history in date order. Returns a plain-language problem if money or units
 * would be below zero at the end of any day, or a challenge day would hold more than its target;
 * otherwise null. Dates carry no time, so balances are checked once per date, after everything on it.
 * Every add, edit, delete and restore passes through here.
 */
export function checkLedger(data: AppData): string | null {
  let cash = 0
  const held = new Map<string, number>()
  const perDay = new Map<number, number>()
  const names = new Map(data.funds.map((f) => [f.id, f.name]))
  const plan = data.challenge ?? { duration: 365, ...DEFAULT_PLAN }
  const duration = plan.duration
  const sorted = [...data.transactions].sort(byTime)
  for (let i = 0; i < sorted.length; i++) {
    const t = sorted[i]
    const amount = paise(t.amount)
    if (t.type === 'saving') {
      const day = t.day_number!
      if (day > duration) return `Day ${day} has savings recorded, but the challenge would only have ${duration} days.`
      const total = (perDay.get(day) ?? 0) + amount
      const target = targetFor(day, plan)
      if (total > target) return `Day ${day} needs ${inr(target)} in total. This would make it ${inr(total)}.`
      perDay.set(day, total)
      cash += amount
    } else if (t.type === 'withdrawal') {
      cash -= amount
    } else {
      const id = t.fund_id!
      if (!names.has(id)) return 'A transaction points to a fund that no longer exists.'
      const buy = t.type === 'invest'
      held.set(id, (held.get(id) ?? 0) + (buy ? 1 : -1) * toUnits(t.units!))
      cash += buy ? -amount : amount
    }
    if (sorted[i + 1]?.date === t.date) continue
    if (cash < 0) return `On ${longDate(t.date)} your savings account would be ${inr(-cash)} short. Money has to be saved before it is invested or withdrawn.`
    for (const [id, units] of held) {
      if (units < 0) return `On ${longDate(t.date)} you would have redeemed ${fmtUnits(fromUnits(-units))} more units of ${names.get(id)} than you held.`
    }
  }
  return null
}
