import { useCallback, useState } from 'react'
import { useStore } from '../state/store'
import { inr, pct, signedInr } from '../lib/money'
import { diffDays, longDate } from '../lib/dates'
import { Ramp } from '../components/Ramp'
import { Board } from '../components/Board'
import { DayDialog } from '../components/DayDialog'
import { PickerDialog } from '../components/PickerDialog'
import { Ticket, ticketDay } from '../components/Ticket'
import { Gain, Meter } from '../components/ui'

export function Challenge() {
  const { days, summary: s, portfolio: p, data, today } = useStore()
  const [open, setOpen] = useState<number | null>(null)
  const [picking, setPicking] = useState(false)
  const [fresh, setFresh] = useState<number | null>(null)
  const onOpen = useCallback((d: number) => setOpen(d), [])
  const gains = p.unrealised + p.realised
  const start = data.challenge!.start_date
  const wait = diffDays(today, start)
  const next = ticketDay(days, today)

  const mark = useCallback((day: number) => {
    setFresh(day)
    setTimeout(() => setFresh(null), 1600)
  }, [])
  const savedFromDialog = (day: number) => {
    mark(day)
    // The tile may be off screen after using the picker or the chart. Bring it in so the scratch is seen.
    if (day !== next?.day) requestAnimationFrame(() => document.getElementById(`day-${day}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  }

  return (
    <>
      <div className="top">
        <section className="overview" aria-label="Progress">
          <div className="headline">
            <div>
              <h1>{inr(s.saved)}</h1>
              <p className="sub">saved of {inr(s.target)}</p>
            </div>
            <p className="percent"><strong>{pct(s.saved, s.target)}</strong><span>{wait > 0 ? `Starts ${longDate(start)}` : `Ends ${longDate(days.at(-1)!.date)}`}</span></p>
          </div>
          <Meter value={s.saved} max={s.target} label="Challenge completion" />
          <Ramp days={days} today={today} onOpen={onOpen} />
        </section>
        {next && <Ticket day={next} onOther={() => setOpen(next.day)} onPick={() => setPicking(true)} onSaved={mark} />}
      </div>
      <dl className="stats">
        <div><dt>Left to save</dt><dd>{inr(s.remaining)}</dd><p>{s.completed + s.partial === 0 ? 'Every day is open' : `across ${s.pending + s.partial} days`}</p></div>
        <div><dt>Days completed</dt><dd>{s.completed}</dd><p>{s.pending} pending, {s.partial} partial</p></div>
        <div><dt>Average per day</dt><dd>{s.averagePerDay === null ? '–' : inr(s.averagePerDay)}</dd><p>{s.averagePerDay === null ? 'After your first saving' : `over ${s.averageDays} ${s.averageDays === 1 ? 'day' : 'days'}`}</p></div>
        <div><dt>Investment value</dt><dd>{inr(p.value)}</dd><p>{p.investedGross > 0 ? <><Gain paise={gains}>{signedInr(gains)}</Gain> {gains < 0 ? 'loss' : 'gain'} so far</> : 'Nothing invested yet'}</p></div>
      </dl>
      <Board fresh={fresh} onOpen={onOpen} onPick={() => setPicking(true)} />
      {picking && <PickerDialog onClose={() => setPicking(false)} onChoose={(d) => { setPicking(false); setOpen(d) }} />}
      {open !== null && <DayDialog key={open} day={open} onClose={() => setOpen(null)} onSaved={savedFromDialog} />}
    </>
  )
}
