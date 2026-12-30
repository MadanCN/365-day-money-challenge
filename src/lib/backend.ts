import type { AppData, Challenge, Fund, NavEntry, Tx } from './types'
import { DEFAULT_PLAN, EMPTY } from './types'
import { parseBackup, toBackup } from './backup'
import { supabase } from './supabase'

/** Where data lives. The store updates the screen first, then calls one of these. */
export interface Backend {
  kind: 'account' | 'device'
  load(): Promise<AppData>
  saveChallenge(c: Challenge, next: AppData): Promise<void>
  addFund(f: Fund, next: AppData): Promise<void>
  /** Insert or update. */
  putTx(t: Tx, next: AppData): Promise<void>
  removeTx(ids: string[], next: AppData): Promise<void>
  putNav(n: NavEntry, next: AppData): Promise<void>
  replaceAll(next: AppData): Promise<void>
}

const KEY = 'money-challenge:data'

export function deviceBackend(): Backend {
  const write = async (next: AppData) => {
    try {
      localStorage.setItem(KEY, next.challenge ? toBackup(next) : '')
    } catch {
      throw new Error('This browser is blocking storage, so the change was not kept.')
    }
  }
  return {
    kind: 'device',
    async load() {
      const raw = localStorage.getItem(KEY)
      return raw ? parseBackup(raw) : EMPTY
    },
    saveChallenge: (_, next) => write(next),
    addFund: (_, next) => write(next),
    putTx: (_, next) => write(next),
    removeTx: (_, next) => write(next),
    putNav: (_, next) => write(next),
    replaceAll: write,
  }
}

const isDefault = (c: Challenge) => c.start_amount === DEFAULT_PLAN.start_amount && c.increment === DEFAULT_PLAN.increment

const explain = (e: { message: string; code?: string }) => {
  if (e.code === 'PGRST205' || e.code === 'PGRST202' || e.code === '42P01') {
    return new Error("The database tables haven't been created yet. Run the file in supabase/migrations on your Supabase project.")
  }
  if (e.code === 'PGRST204' || e.code === '42703') {
    return new Error('Custom amounts need a database update. Run the newest file in supabase/migrations on your Supabase project.')
  }
  if (/fetch|network/i.test(e.message)) return new Error("Couldn't reach the server. Check your connection and try again.")
  return new Error(e.message)
}
const run = async (q: PromiseLike<{ error: { message: string; code?: string } | null }>) => {
  const { error } = await q
  if (error) throw explain(error)
}

/** The API returns at most 1,000 rows per request, so longer histories are read in pages. */
async function all<T>(table: string, columns: string): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(table).select(columns).order('id').range(from, from + 999)
    if (error) throw explain(error)
    out.push(...(data as T[]))
    if (data.length < 1000) return out
  }
}

export function accountBackend(): Backend {
  return {
    kind: 'account',
    async load() {
      const [challenge, funds, transactions, navs] = await Promise.all([
        supabase.from('mc_challenges').select('*').maybeSingle(),
        all<Fund>('mc_funds', 'id,name,category'),
        all<Tx>('mc_transactions', 'id,type,date,amount,day_number,fund_id,nav,units,note,created_at'),
        all<NavEntry>('mc_nav_entries', 'id,fund_id,date,nav'),
      ])
      if (challenge.error) throw explain(challenge.error)
      const c = challenge.data
      const plan: Challenge | null = c && {
        start_date: c.start_date, duration: c.duration,
        start_amount: c.start_amount ?? DEFAULT_PLAN.start_amount, increment: c.increment ?? DEFAULT_PLAN.increment,
      }
      return { challenge: plan, funds, transactions, navs }
    },
    async saveChallenge(c) {
      const { start_amount, increment, ...dates } = c
      const base = { ...dates, updated_at: new Date().toISOString() }
      const { error } = await supabase.from('mc_challenges').upsert({ ...base, start_amount, increment })
      if (!error) return
      // A database without the amounts update still works for the standard plan.
      if (error.code === 'PGRST204' && isDefault(c)) return run(supabase.from('mc_challenges').upsert(base))
      throw explain(error)
    },
    addFund: (f) => run(supabase.from('mc_funds').insert(f)),
    putTx: (t) => run(supabase.from('mc_transactions').upsert(t)),
    removeTx: (ids) => run(supabase.from('mc_transactions').delete().in('id', ids)),
    putNav: (n) => run(supabase.from('mc_nav_entries').upsert(n, { onConflict: 'user_id,fund_id,date' })),
    async replaceAll(next) {
      // An older mc_replace_all would silently drop custom amounts, so make sure the columns exist first.
      if (next.challenge && !isDefault(next.challenge)) await run(supabase.from('mc_challenges').select('start_amount').limit(1))
      await run(supabase.rpc('mc_replace_all', { payload: next }))
    },
  }
}
