import { useCallback, useState } from 'react'
import { useStore } from '../state/store'
import { inr, pct, signedInr } from '../lib/money'
import { diffDays, longDate } from '../lib/dates'
import { Ramp } from '../components/Ramp'
import { Board } from '../components/Board'
import { DayDialog } from '../components/DayDialog'
import { PickerDialog } from '../components/PickerDialog'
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
  const traded = p.investedGross > 0

  const saved = (day: number) => {
    setFresh(day)
    setTimeout(() => setFresh(null), 1600)
    // Coming from the picker or the chart, the tile may be off screen. Bring it into view so the scratch is seen.
    requestAnimationFrame(() => document.getElementById(`day-${day}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  }

  return (
    <>
      <section className="overview" aria-label="Progress">
        <div className="headline">
          <div>
            <h1>{inr(s.saved)} <span>saved of {inr(s.target)}</span></h1>
            <p className="sub">
              {wait > 0 ? `The challenge starts on ${longDate(start)}, in ${wait} ${wait === 1 ? 'day' : 'days'}. You can save towards any day before then.`
                : `${longDate(start)} to ${longDate(days.at(-1)!.date)}`}
            </p>
          </div>
          <strong className="percent">{pct(s.saved, s.target)}</strong>
        </div>
        <Meter value={s.saved} max={s.target} label="Challenge completion" />
        <Ramp days={days} today={today} onOpen={onOpen} />
        <dl className="stats">
          <div><dt>Left to save</dt><dd>{inr(s.remaining)}</dd></div>
          <div><dt>Days completed</dt><dd>{s.completed}<small> of {days.length}</small></dd></div>
          <div><dt>Partly saved days</dt><dd>{s.partial}</dd></div>
          <div><dt>Pending days</dt><dd>{s.pending}</dd></div>
          <div><dt>Average per day</dt><dd>{s.averagePerDay === null ? '–' : inr(s.averagePerDay)}{s.averagePerDay !== null && <small> over {s.averageDays} {s.averageDays === 1 ? 'day' : 'days'}</small>}</dd></div>
          <div><dt>Investment value</dt><dd>{inr(p.value)}</dd></div>
          <div><dt>Investment gain or loss</dt><dd>{traded ? <Gain paise={gains}>{signedInr(gains)}</Gain> : '–'}</dd></div>
        </dl>
      </section>
      <Board fresh={fresh} onOpen={onOpen} onPick={() => setPicking(true)} />
      {picking && <PickerDialog onClose={() => setPicking(false)} onChoose={(d) => { setPicking(false); setOpen(d) }} />}
      {open !== null && <DayDialog key={open} day={open} onClose={() => setOpen(null)} onSaved={saved} />}
    </>
  )
}
