export type TxType = 'saving' | 'withdrawal' | 'invest' | 'redeem'
export type FundCategory = 'Liquid' | 'Overnight' | 'Other'

/** Dates are plain calendar dates, YYYY-MM-DD. Money is in rupees with at most 2 decimals. */
export interface Challenge {
  start_date: string
  duration: 365 | 366
}

export interface Fund {
  id: string
  name: string
  category: FundCategory
}

export interface Tx {
  id: string
  type: TxType
  date: string
  amount: number
  day_number: number | null
  fund_id: string | null
  nav: number | null
  units: number | null
  note: string
  created_at: string
}

export interface NavEntry {
  id: string
  fund_id: string
  date: string
  nav: number
}

export interface AppData {
  challenge: Challenge | null
  funds: Fund[]
  transactions: Tx[]
  navs: NavEntry[]
}

export const EMPTY: AppData = { challenge: null, funds: [], transactions: [], navs: [] }
