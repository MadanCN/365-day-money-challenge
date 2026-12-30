import { useState } from 'react'
import type { Tx } from '../lib/types'
import { useStore } from '../state/store'
import { fmtNav, fmtUnits, inr, paise } from '../lib/money'
import { longDate } from '../lib/dates'
import { DayDialog } from './DayDialog'
import { TradeDialog, WithdrawDialog } from './MoneyDialogs'
import { useToast } from './Toast'

const NAME = { saving: 'Saved', withdrawal: 'Withdrawn', invest: 'Moved to fund', redeem: 'Redeemed' } as const
const PAGE = 50

export function TxList({ rows, empty }: { rows: Tx[]; empty: string }) {
  const { data, removeTx, putTx } = useStore()
  const toast = useToast()
  const [edit, setEdit] = useState<Tx | null>(null)
  const [limit, setLimit] = useState(PAGE)
  const names = new Map(data.funds.map((f) => [f.id, f.name]))
  const sorted = [...rows].sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at))

  const remove = (t: Tx) => {
    const problem = removeTx([t.id])
    if (problem) return toast({ text: `Can't remove this. ${problem}`, tone: 'error' })
    toast({ text: `Removed ${inr(paise(t.amount))}.`, undo: () => putTx(t) })
  }
  const detail = (t: Tx) =>
    t.type === 'saving' ? `Day ${t.day_number}`
      : t.type === 'withdrawal' ? 'From savings account'
        : `${names.get(t.fund_id!)}: ${fmtUnits(t.units!)} units at ${fmtNav(t.nav!)}`

  if (!sorted.length) return <p className="empty">{empty}</p>
  return (
    <>
      <div className="table-wrap">
        <table className="stack">
          <thead><tr><th>Date</th><th>Type</th><th>Details</th><th className="num">Amount</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {sorted.slice(0, limit).map((t) => (
              <tr key={t.id}>
                <td data-l="Date">{longDate(t.date)}</td>
                <td data-l="Type"><span className={`kind ${t.type}`}>{NAME[t.type]}</span></td>
                <td data-l="Details">{detail(t)}{t.note && <em className="note">{t.note}</em>}</td>
                <td data-l="Amount" className="num"><strong>{inr(paise(t.amount))}</strong></td>
                <td className="row-actions">
                  <button className="link" onClick={() => setEdit(t)}>Edit</button>
                  <button className="link" onClick={() => remove(t)}>Remove</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sorted.length > limit && <button className="btn" onClick={() => setLimit(limit + PAGE)}>Show {Math.min(PAGE, sorted.length - limit)} more</button>}
      {edit?.type === 'saving' && <DayDialog day={edit.day_number!} onClose={() => setEdit(null)} />}
      {edit?.type === 'withdrawal' && <WithdrawDialog tx={edit} onClose={() => setEdit(null)} />}
      {(edit?.type === 'invest' || edit?.type === 'redeem') && <TradeDialog type={edit.type} tx={edit} onClose={() => setEdit(null)} />}
    </>
  )
}
