import { useMemo, useState } from 'react'
import { useStore } from '../state/store'
import { inr, parsePositive, paise } from '../lib/money'
import { longDate } from '../lib/dates'
import { Dialog, Field } from './ui'

/** Suggests one random pending day, within what the user can spare. */
export function PickerDialog({ onClose, onChoose }: { onClose: () => void; onChoose: (day: number) => void }) {
  const { days } = useStore()
  const [budget, setBudget] = useState('')
  const [seed, setSeed] = useState(() => Math.random())
  const limit = budget.trim() === '' ? Infinity : parsePositive(budget, 2)
  const pool = useMemo(
    () => (limit === null ? [] : days.filter((d) => d.status === 'pending' && d.target <= (limit === Infinity ? limit : paise(limit)))),
    [days, limit],
  )
  const pick = pool.length ? pool[Math.floor(seed * pool.length)] : null
  const again = () => {
    if (pool.length < 2) return
    let s = seed
    while (pool[Math.floor(s * pool.length)] === pick) s = Math.random()
    setSeed(s)
  }
  return (
    <Dialog title="Pick a day for me" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (pick) onChoose(pick.day) }}>
        <Field
          label="Most I can save today (optional)" prefix="₹" inputMode="decimal" value={budget} placeholder="Any amount"
          onChange={(e) => setBudget(e.target.value)}
        />
        <div className="pick" aria-live="polite">
          {pick ? (
            <><strong>{inr(pick.target)}</strong><span>Day {pick.day}, {longDate(pick.date)}</span></>
          ) : (
            <span>{limit === null ? 'Enter an amount above zero.' : limit === Infinity ? 'No pending days left.' : `No pending day is ${inr(paise(limit))} or less. Raise the amount, or add a partial saving to any day.`}</span>
          )}
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={again} disabled={pool.length < 2}>Pick another</button>
          <button className="btn primary" disabled={!pick}>Record this day</button>
        </div>
      </form>
    </Dialog>
  )
}
