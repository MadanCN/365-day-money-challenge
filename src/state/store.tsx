import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { DEFAULT_PLAN, type AppData, type Challenge, type Fund, type NavEntry, type Tx } from '../lib/types'
import type { Backend } from '../lib/backend'
import { buildDays, buildMonths, summarise, type Day, type MonthRow, type Summary } from '../lib/challenge'
import { buildPortfolio, checkLedger, type Portfolio } from '../lib/ledger'
import { inr } from '../lib/money'
import { today as readToday } from '../lib/dates'
import { useToast } from '../components/Toast'

interface Store {
  data: AppData
  days: Day[]
  months: MonthRow[]
  summary: Summary
  portfolio: Portfolio
  today: string
  kind: Backend['kind']
  /** Each action returns a problem to show beside the form, or null once the screen is updated. */
  putTx(t: Tx): string | null
  removeTx(ids: string[]): string | null
  saveChallenge(c: Challenge): string | null
  addFund(f: Fund): string | null
  putNav(n: NavEntry): string | null
  replaceAll(next: AppData): void
}

const Ctx = createContext<Store | null>(null)
export const useStore = () => {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore must be used inside StoreProvider')
  return s
}

const PLACEHOLDER: Challenge = { start_date: '2027-01-01', duration: 365, ...DEFAULT_PLAN }

function useToday() {
  const [now, setNow] = useState(readToday)
  useEffect(() => {
    const tick = () => setNow(readToday())
    const id = setInterval(tick, 30_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return now
}

export function StoreProvider({ backend, initial, children }: { backend: Backend; initial: AppData; children: ReactNode }) {
  const [data, setData] = useState(initial)
  const latest = useRef(initial)
  const queue = useRef(Promise.resolve())
  const writes = useRef(0)
  const today = useToday()
  const toast = useToast()

  const show = useCallback((d: AppData) => {
    latest.current = d
    setData(d)
  }, [])

  /** The screen changes at once; writes go out in order. If one fails, the saved state is reloaded. */
  const commit = useCallback(
    (next: AppData, write: () => Promise<void>) => {
      show(next)
      writes.current++
      queue.current = queue.current.then(async () => {
        try {
          await write()
        } catch (e) {
          const why = e instanceof Error ? e.message : String(e)
          toast({ text: `Not saved. ${why}`, tone: 'error' })
          try {
            show(await backend.load())
          } catch {
            /* Still offline: the message above has already said the change wasn't saved. */
          }
        } finally {
          writes.current--
        }
      })
    },
    [backend, show, toast],
  )

  // Pick up changes made on another device when the user comes back to this one.
  useEffect(() => {
    const refresh = async () => {
      if (document.visibilityState !== 'visible' || writes.current) return
      const before = latest.current
      try {
        const fresh = await backend.load()
        if (!writes.current && latest.current === before) show(fresh)
      } catch {
        /* Keep showing what we have. */
      }
    }
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [backend, show])

  const actions = useMemo(() => {
    const attempt = (next: AppData, write: () => Promise<void>) => {
      const problem = checkLedger(next)
      if (!problem) commit(next, write)
      return problem
    }
    const upsert = <T extends { id: string }>(list: T[], item: T) =>
      list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item]
    return {
      putTx(t: Tx) {
        const next = { ...latest.current, transactions: upsert(latest.current.transactions, t) }
        return attempt(next, () => backend.putTx(t, next))
      },
      removeTx(ids: string[]) {
        const next = { ...latest.current, transactions: latest.current.transactions.filter((t) => !ids.includes(t.id)) }
        return attempt(next, () => backend.removeTx(ids, next))
      },
      saveChallenge(c: Challenge) {
        const next = { ...latest.current, challenge: c }
        const over = buildDays(c, next.transactions).find((d) => d.saved > d.target)
        if (over) return `Day ${over.day} already has ${inr(over.saved)} saved, but its new target would be ${inr(over.target)}. Choose larger amounts, or lower that saving first.`
        return attempt(next, () => backend.saveChallenge(c, next))
      },
      addFund(f: Fund) {
        const next = { ...latest.current, funds: [...latest.current.funds, f] }
        return attempt(next, () => backend.addFund(f, next))
      },
      putNav(n: NavEntry) {
        const cur = latest.current
        const same = cur.navs.find((x) => x.fund_id === n.fund_id && x.date === n.date)
        const entry = same ? { ...n, id: same.id } : n
        const next = { ...cur, navs: upsert(cur.navs, entry) }
        return attempt(next, () => backend.putNav(entry, next))
      },
      replaceAll(next: AppData) {
        commit(next, () => backend.replaceAll(next))
      },
    }
  }, [backend, commit])

  const value = useMemo<Store>(() => {
    const c = data.challenge ?? PLACEHOLDER
    const days = buildDays(c, data.transactions)
    return {
      data, days, today, kind: backend.kind,
      months: buildMonths(days),
      summary: summarise(days, data.transactions, c, today),
      portfolio: buildPortfolio(data),
      ...actions,
    }
  }, [data, today, backend.kind, actions])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
