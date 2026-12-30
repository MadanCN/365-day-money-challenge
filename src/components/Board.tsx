import { useMemo, useState } from 'react'
import { useStore } from '../state/store'
import type { Day, DayStatus } from '../lib/challenge'
import { inr, pct } from '../lib/money'
import { monthLabel, weekday } from '../lib/dates'
import { Meter, Segmented, Select } from './ui'
import { Tile } from './Tile'

type Filter = 'all' | DayStatus
type Sort = 'day' | 'low' | 'high'

/** Matches a day number or an amount: "45", "day 45", "₹450", "1,200". */
export function matches(d: Day, query: string) {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const num = q.replace(/[^\d.]/g, '')
  if (!num) return false
  if (q.startsWith('day')) return d.day === Number(num)
  if (q.startsWith('₹') || q.startsWith('rs')) return d.target === Number(num) * 100
  return d.day === Number(num) || d.target === Number(num) * 100
}

export function Board({ fresh, onOpen, onPick }: { fresh: number | null; onOpen: (day: number) => void; onPick: () => void }) {
  const { days, months, today, summary } = useStore()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('day')
  const [view, setView] = useState<'tiles' | 'calendar'>('tiles')

  const shown = useMemo(() => {
    const list = days.filter((d) => (filter === 'all' || d.status === filter) && matches(d, query))
    return sort === 'high' ? list.reverse() : list
  }, [days, filter, query, sort])
  // Low to high is the same order as the days, so it drops the month headings to show one run of amounts.
  const grouped = sort === 'day' || view === 'calendar'
  const tile = (d: Day) => <Tile key={d.day} d={d} isToday={d.date === today} fresh={fresh === d.day} onOpen={onOpen} />
  const goToday = () => document.getElementById(`day-${days.find((d) => d.date === today)?.day}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })

  return (
    <section className="board" aria-labelledby="board-title">
      <div className="board-head">
        <h2 id="board-title">Challenge board</h2>
        <div className="board-buttons">
          {days.some((d) => d.date === today) && <button className="btn" onClick={goToday}>Go to today</button>}
          <button className="btn primary" onClick={onPick} disabled={!summary.pending}>Pick a day for me</button>
        </div>
      </div>
      <div className="toolbar">
        <input
          type="search" aria-label="Search by day or amount" placeholder="Search day 45 or ₹450" value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Segmented<Filter>
          label="Filter by status" value={filter} onChange={setFilter}
          options={[['all', 'All'], ['pending', 'Pending'], ['partial', 'Partial'], ['saved', 'Saved']]}
        />
        <Select<Sort>
          label="Sort" hideLabel value={sort} onChange={setSort}
          options={[['day', 'By date'], ['low', 'Lowest amount'], ['high', 'Highest amount']]}
        />
        <Segmented label="View" value={view} onChange={setView} options={[['tiles', 'Tiles'], ['calendar', 'Calendar']]} />
      </div>
      {(query || filter !== 'all') && (
        <p className="result-count" role="status">
          {shown.length} {shown.length === 1 ? 'day' : 'days'} found{' '}
          <button className="link" onClick={() => { setQuery(''); setFilter('all') }}>Clear search and filters</button>
        </p>
      )}
      {shown.length === 0 && <p className="empty">No days match. Try a day from 1 to {days.length}, or an amount that is a multiple of ₹10.</p>}
      {!grouped && <div className="tiles">{shown.map(tile)}</div>}
      {grouped && months.map((m) => {
        const list = shown.filter((d) => d.month === m.key).sort((a, b) => a.day - b.day)
        if (!list.length) return null
        const byDate = new Map(list.map((d) => [d.date, d]))
        const all = days.filter((d) => d.month === m.key)
        return (
          <section key={m.key} className="month" aria-labelledby={`m-${m.key}`}>
            <header>
              <h3 id={`m-${m.key}`}>{monthLabel(m.key)}</h3>
              <Meter value={m.saved} max={m.target} label={`${monthLabel(m.key)} progress`} />
              <p>{inr(m.saved)} of {inr(m.target)} <span>{pct(m.saved, m.target)}</span></p>
            </header>
            {view === 'tiles' ? <div className="tiles">{list.map(tile)}</div> : (
              <div className="calendar">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => <span key={w} className="wd" aria-hidden="true">{w}</span>)}
                {Array.from({ length: weekday(all[0].date) }, (_, i) => <span key={i} />)}
                {all.map((d) => byDate.has(d.date) ? tile(d) : <span key={d.day} className="tile-gap" />)}
              </div>
            )}
          </section>
        )
      })}
    </section>
  )
}
