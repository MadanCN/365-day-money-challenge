import { useCallback, useEffect, useMemo, useState } from 'react'
import type { AppData } from './lib/types'
import { longDate } from './lib/dates'
import { accountBackend, deviceBackend } from './lib/backend'
import { supabase } from './lib/supabase'
import { StoreProvider, useStore } from './state/store'
import { useReminder, useReminderDue } from './state/reminder'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Skeleton } from './components/Skeleton'
import { Challenge } from './pages/Challenge'
import { Months } from './pages/Months'
import { Investments } from './pages/Investments'
import { Transactions } from './pages/Transactions'
import { Settings } from './pages/Settings'
import { NewPassword, Setup, SignIn } from './pages/Welcome'

const PAGES = { challenge: 'Challenge', months: 'Months', investments: 'Investments', transactions: 'Transactions', settings: 'Settings' } as const
type Page = keyof typeof PAGES
const ICONS: Record<Page, string> = {
  challenge: 'M3 3h5v5H3zM12 3h5v5h-5zM3 12h5v5H3zM12 12h5v5h-5z',
  months: 'M4 17V11M10 17V7M16 17V3',
  investments: 'M3 14l5-5 3 3 6-7M13 5h4v4',
  transactions: 'M3 6h12l-3-3M17 14H5l3 3',
  settings: 'M3 6h8M15 6h2M3 14h2M9 14h8M13 4v4M7 12v4',
}
const readPage = (): Page => {
  const h = window.location.hash.slice(1).split('?')[0]
  return h in PAGES ? (h as Page) : 'challenge'
}

function Shell({ email, onLeave }: { email: string | null; onLeave: () => void }) {
  const { data, today, days } = useStore()
  const [page, setPage] = useState(readPage)
  const [reminder, setReminder] = useReminder()
  const savedToday = data.transactions.some((t) => t.type === 'saving' && t.date === today)
  const [due, dismiss] = useReminderDue(reminder, today, savedToday)
  useEffect(() => {
    const go = () => { setPage(readPage()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', go)
    return () => window.removeEventListener('hashchange', go)
  }, [])
  if (!data.challenge) return <Setup onLeave={onLeave} />
  const now = days.find((d) => d.date === today)
  return (
    <>
      <header className="sidebar">
        <a href="#challenge" className="brand"><img src="/icon.svg" alt="" width="28" height="28" /><span>365-Day Money Challenge</span></a>
        <nav aria-label="Main">
          {(Object.keys(PAGES) as Page[]).map((p) => (
            <a key={p} href={`#${p}`} aria-current={page === p ? 'page' : undefined}>
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d={ICONS[p]} /></svg><span>{PAGES[p]}</span>
            </a>
          ))}
        </nav>
        <p className="side-note">{now ? `Day ${now.day} of ${days.length}` : today < days[0].date ? `Day 1 is ${longDate(days[0].date)}` : 'The year is complete'}</p>
      </header>
      <main className="page">
        {due && <div className="banner"><span>Nothing saved yet today. Any amount from the board will do.</span><button className="link" onClick={dismiss}>Dismiss for today</button></div>}
        <ErrorBoundary key={page}>
        {page === 'challenge' && <Challenge />}
        {page === 'months' && <Months />}
        {page === 'investments' && <Investments />}
        {page === 'transactions' && <Transactions />}
        {page === 'settings' && <Settings email={email} onLeave={onLeave} reminder={reminder} setReminder={setReminder} />}
        </ErrorBoundary>
      </main>
    </>
  )
}

const DEVICE = 'money-challenge:device-mode'
const deviceFlag = () => { try { return localStorage.getItem(DEVICE) === '1' } catch { return false } }

export default function App() {
  // undefined while the saved session is being read
  const [user, setUser] = useState<{ id: string; email: string } | null | undefined>(undefined)
  const [device, setDeviceState] = useState(deviceFlag)
  const [recovering, setRecovering] = useState(false)
  const [initial, setInitial] = useState<AppData | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  const setDevice = useCallback((on: boolean) => {
    try { on ? localStorage.setItem(DEVICE, '1') : localStorage.removeItem(DEVICE) } catch { /* lasts until the page closes */ }
    setDeviceState(on)
  }, [])

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      const u = session?.user
      setUser((old) => (u ? (old?.id === u.id ? old : { id: u.id, email: u.email ?? '' }) : null))
      if (u) setDevice(false)
    })
    return () => data.subscription.unsubscribe()
  }, [setDevice])

  const userId = user?.id
  const backend = useMemo(() => (device ? deviceBackend() : userId ? accountBackend() : null), [device, userId])

  useEffect(() => {
    setInitial(null)
    setFailed(null)
    if (!backend) return
    let live = true
    backend.load().then((d) => live && setInitial(d)).catch((e: Error) => live && setFailed(e.message))
    return () => { live = false }
  }, [backend, attempt])

  const leave = () => (device ? setDevice(false) : void supabase.auth.signOut())

  if (recovering) return <NewPassword onDone={() => setRecovering(false)} />
  if (!device && user === undefined) return <main className="welcome" aria-busy="true"><p className="sub">Loading…</p></main>
  if (!backend) return <SignIn onDevice={() => setDevice(true)} />
  if (failed) {
    return (
      <main className="welcome">
        <h1>Your data couldn’t be loaded</h1>
        <p className="sub">{failed}</p>
        <div className="button-row"><button className="btn primary" onClick={() => setAttempt(attempt + 1)}>Try again</button><button className="btn" onClick={leave}>{device ? 'Leave device mode' : 'Sign out'}</button></div>
      </main>
    )
  }
  if (!initial) return <Skeleton />
  return <StoreProvider key={device ? 'device' : userId} backend={backend} initial={initial}><Shell email={user?.email ?? null} onLeave={leave} /></StoreProvider>
}
