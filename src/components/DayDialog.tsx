import { useState } from 'react'
import type { Tx } from '../lib/types'
import { useStore } from '../state/store'
import { inr, parsePositive, paise, rupees } from '../lib/money'
import { fullDate, isIsoDate, shortDate } from '../lib/dates'
import { DateField } from './DateField'
import { Dialog, Field, FormError, Meter } from './ui'
import { useToast } from './Toast'

export const newTx = (t: Pick<Tx, 'type' | 'date' | 'amount'> & Partial<Tx>): Tx => ({
  id: crypto.randomUUID(), day_number: null, fund_id: null, nav: null, units: null, note: '',
  created_at: new Date().toISOString(), ...t,
})

/** Records, corrects and removes savings for one day. */
export function DayDialog({ day, onClose, onSaved }: { day: number; onClose: () => void; onSaved?: (day: number) => void }) {
  const { days, data, today, putTx, removeTx } = useStore()
  const toast = useToast()
  const d = days[day - 1]
  const entries = data.transactions
    .filter((t) => t.type === 'saving' && t.day_number === day)
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at))
  const [editing, setEditing] = useState<Tx | null>(null)
  const left = d.target - d.saved
  const room = left + (editing ? paise(editing.amount) : 0)
  const [amount, setAmount] = useState(left > 0 ? String(rupees(left)) : '')
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  const startEdit = (t: Tx | null) => {
    setEditing(t)
    setAmount(t ? String(t.amount) : left > 0 ? String(rupees(left)) : '')
    setDate(t?.date ?? today)
    setNote(t?.note ?? '')
    setError(null)
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const value = parsePositive(amount, 2)
    if (value === null) return setError('Enter an amount above zero, with at most 2 decimals.')
    if (paise(value) > room) return setError(`Day ${day} needs ${inr(room)} at most. Put anything extra towards another day.`)
    if (!isIsoDate(date) || date > today) return setError('Choose the date you saved it, up to today.')
    const tx = editing
      ? { ...editing, amount: value, date, note: note.trim() }
      : newTx({ type: 'saving', day_number: day, amount: value, date, note: note.trim() })
    const problem = putTx(tx)
    if (problem) return setError(problem)
    const before = editing
    const done = paise(value) === room
    toast({
      text: before ? `Day ${day} updated.` : done ? `Day ${day} complete. ${inr(d.target)} saved.` : `${inr(paise(value))} saved towards day ${day}.`,
      undo: () => {
        const p = before ? putTx(before) : removeTx([tx.id])
        if (p) toast({ text: `Can't undo. ${p}`, tone: 'error' })
      },
    })
    onSaved?.(day)
    onClose()
  }

  const remove = (list: Tx[]) => {
    const problem = removeTx(list.map((t) => t.id))
    if (problem) return setError(`This money has already been used. ${problem}`)
    toast({ text: `Removed ${inr(list.reduce((s, t) => s + paise(t.amount), 0))} from day ${day}.`, undo: () => list.forEach((t) => putTx(t)) })
    onClose()
  }

  return (
    <Dialog title={`Day ${day}`} onClose={onClose}>
      <p className="sub">{fullDate(d.date)}</p>
      <div className="day-sum">
        <div><span>Target</span><strong>{inr(d.target)}</strong></div>
        <div><span>Saved</span><strong>{inr(d.saved)}</strong></div>
        <div><span>Left</span><strong>{inr(left)}</strong></div>
      </div>
      <Meter value={d.saved} max={d.target} label={`Day ${day} progress`} />

      {entries.length > 0 && (
        <ul className="entries">
          {entries.map((t) => (
            <li key={t.id} className={editing?.id === t.id ? 'on' : undefined}>
              <span><strong>{inr(paise(t.amount))}</strong> on {shortDate(t.date)}{t.note && <em>{t.note}</em>}</span>
              <span className="row-actions">
                <button type="button" className="link" onClick={() => startEdit(t)}>Edit</button>
                <button type="button" className="link" onClick={() => remove([t])}>Remove</button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {(left > 0 || editing) ? (
        <form onSubmit={submit} noValidate>
          <Field
            label={editing ? 'Corrected amount' : 'Amount saved'} prefix="₹" inputMode="decimal" autoFocus value={amount}
            onChange={(e) => { setAmount(e.target.value); setError(null) }} onFocus={(e) => e.target.select()}
            hint={`Up to ${inr(room)}. A smaller amount is kept as a partial saving.`}
          />
          <div className="two">
            <DateField label="Date saved" value={date} max={today} onChange={(d) => { setDate(d); setError(null) }} />
            <Field label="Note (optional)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
          </div>
          <FormError>{error}</FormError>
          <div className="actions">
            {editing && <button type="button" className="btn" onClick={() => startEdit(null)}>Cancel edit</button>}
            <button className="btn primary">{editing ? 'Save changes' : 'Save amount'}</button>
          </div>
        </form>
      ) : (
        <>
          <FormError>{error}</FormError>
          <div className="actions">
            <button type="button" className="btn" onClick={() => remove(entries)}>Undo this day</button>
            <button type="button" className="btn primary" onClick={onClose}>Done</button>
          </div>
        </>
      )}
    </Dialog>
  )
}
