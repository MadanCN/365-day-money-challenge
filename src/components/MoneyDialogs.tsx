import { useState } from 'react'
import type { FundCategory, Tx } from '../lib/types'
import { useStore } from '../state/store'
import { checkLedger, fromUnits, latestNav, toUnits } from '../lib/ledger'
import { fmtNav, fmtUnits, inr, paise, parsePositive, rupees } from '../lib/money'
import { isIsoDate, longDate } from '../lib/dates'
import { Dialog, Field, FormError, Select } from './ui'
import { useToast } from './Toast'
import { newTx } from './DayDialog'

const badDate = (d: string, today: string) => !isIsoDate(d) || d > today
const NEW = 'new'

/** Moves money from savings into a fund, or back again. */
export function TradeDialog({ type, tx, fundId, onClose }: { type: 'invest' | 'redeem'; tx?: Tx; fundId?: string; onClose: () => void }) {
  const { data, portfolio, today, putTx, removeTx, addFund } = useStore()
  const toast = useToast()
  const invest = type === 'invest'
  const held = portfolio.holdings.filter((h) => h.units > 0 || h.fund.id === tx?.fund_id)
  const funds = invest ? data.funds : held.map((h) => h.fund)
  const [fund, setFund] = useState(tx?.fund_id ?? fundId ?? funds[0]?.id ?? NEW)
  const [name, setName] = useState('')
  const [category, setCategory] = useState<FundCategory>('Liquid')
  const [date, setDate] = useState(tx?.date ?? today)
  const [amount, setAmount] = useState(tx ? String(tx.amount) : '')
  const [nav, setNav] = useState(tx?.nav ? String(tx.nav) : '')
  const [units, setUnits] = useState(tx?.units ? String(tx.units) : '')
  // Whichever figure the statement disagrees with can be typed over; otherwise it is calculated.
  const [typed, setTyped] = useState(!!tx)
  const [error, setError] = useState<string | null>(null)

  const available = portfolio.cash + (tx && invest ? paise(tx.amount) : 0)
  const holding = portfolio.holdings.find((h) => h.fund.id === fund)
  const heldUnits = fromUnits((holding?.units ?? 0) + (tx && !invest && tx.fund_id === fund ? toUnits(tx.units!) : 0))
  const navN = parsePositive(nav, 4)
  const amountN = parsePositive(amount, 2)
  const unitsN = parsePositive(units, 4)
  const autoUnits = navN && amountN ? Math.round((amountN / navN) * 10_000) / 10_000 : null
  const autoAmount = navN && unitsN ? Math.round(unitsN * navN * 100) / 100 : null
  const finalUnits = invest && !typed ? autoUnits : unitsN
  const finalAmount = !invest && !typed ? autoAmount : amountN

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (fund === NEW && !name.trim()) return setError('Enter the name of the fund.')
    if (fund === NEW && data.funds.some((f) => f.name.toLowerCase() === name.trim().toLowerCase())) return setError('That fund is already in your list. Choose it above.')
    if (badDate(date, today)) return setError('Choose a transaction date up to today.')
    if (!navN) return setError('Enter the NAV from your statement, with at most 4 decimals.')
    if (!finalAmount) return setError(invest ? 'Enter the amount invested, with at most 2 decimals.' : 'Enter the amount received, with at most 2 decimals.')
    if (!finalUnits) return setError('Enter the number of units, with at most 4 decimals.')
    const isNew = fund === NEW
    const f = isNew ? { id: crypto.randomUUID(), name: name.trim(), category } : data.funds.find((x) => x.id === fund)!
    const base = { type, date, amount: finalAmount, nav: navN, units: finalUnits, fund_id: f.id }
    const next = tx ? { ...tx, ...base } : newTx(base)
    const problem = checkLedger({
      ...data, funds: isNew ? [...data.funds, f] : data.funds,
      transactions: [...data.transactions.filter((t) => t.id !== next.id), next],
    })
    if (problem) return setError(problem)
    if (isNew) addFund(f)
    putTx(next)
    toast({
      text: tx ? 'Transaction updated.' : invest ? `${inr(paise(finalAmount))} moved into ${f.name}.` : `${inr(paise(finalAmount))} redeemed from ${f.name}.`,
      undo: () => {
        const p = tx ? putTx(tx) : removeTx([next.id])
        if (p) toast({ text: `Can't undo. ${p}`, tone: 'error' })
      },
    })
    onClose()
  }

  const calc = (label: string, value: string, set: (v: string) => void, auto: number | null, text: string, prefix?: string) => (
    <Field
      label={label} inputMode="decimal" prefix={prefix} value={typed ? value : auto ? String(auto) : ''} placeholder="Calculated"
      onChange={(e) => { setTyped(true); set(e.target.value) }}
      hint={typed ? <button type="button" className="link" onClick={() => setTyped(false)}>Calculate it for me</button> : text}
    />
  )

  return (
    <Dialog title={tx ? `Edit ${invest ? 'investment' : 'redemption'}` : invest ? 'Move savings into a fund' : 'Redeem from a fund'} onClose={onClose}>
      <p className="sub">
        {invest ? <>{inr(available)} in savings, not invested.</> : holding && <>{fmtUnits(heldUnits)} units held.</>}{' '}
        This only keeps a record. Place the actual order with your fund house or broker.
      </p>
      <form onSubmit={submit} onChange={() => setError(null)} noValidate>
        <Select
          label="Mutual fund" value={fund} onChange={setFund}
          options={[...funds.map((f): [string, string] => [f.id, f.name]), ...(invest ? [[NEW, 'Add a new fund'] as [string, string]] : [])]}
        />
        {fund === NEW && (
          <div className="two wide-left">
            <Field label="Fund name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
            <Select<FundCategory> label="Type" value={category} onChange={setCategory} options={[['Liquid', 'Liquid'], ['Overnight', 'Overnight'], ['Other', 'Other']]} />
          </div>
        )}
        <div className="two">
          <Field label={invest ? 'Investment date' : 'Redemption date'} type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
          <Field label="NAV" prefix="₹" inputMode="decimal" value={nav} onChange={(e) => setNav(e.target.value)} />
        </div>
        <div className="two">
          {invest ? (
            <>
              <Field label="Amount invested" prefix="₹" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)}
                hint={available > 0 && <button type="button" className="link" onClick={() => setAmount(String(rupees(available)))}>Use all {inr(available)}</button>} />
              {calc('Units', units, setUnits, autoUnits, 'Amount ÷ NAV. Type over it if your statement differs, for example after stamp duty.')}
            </>
          ) : (
            <>
              <Field label="Units redeemed" inputMode="decimal" value={units} onChange={(e) => setUnits(e.target.value)}
                hint={heldUnits > 0 && <button type="button" className="link" onClick={() => setUnits(String(heldUnits))}>Redeem all</button>} />
              {calc('Amount received', amount, setAmount, autoAmount, 'Units × NAV. Type over it if your statement differs, for example after exit load.', '₹')}
            </>
          )}
        </div>
        <FormError>{error}</FormError>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary">{tx ? 'Save changes' : invest ? 'Record investment' : 'Record redemption'}</button>
        </div>
      </form>
    </Dialog>
  )
}

export function WithdrawDialog({ tx, onClose }: { tx?: Tx; onClose: () => void }) {
  const { portfolio, today, putTx, removeTx } = useStore()
  const toast = useToast()
  const [amount, setAmount] = useState(tx ? String(tx.amount) : '')
  const [date, setDate] = useState(tx?.date ?? today)
  const [note, setNote] = useState(tx?.note ?? '')
  const [error, setError] = useState<string | null>(null)
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const n = parsePositive(amount, 2)
    if (!n) return setError('Enter an amount above zero, with at most 2 decimals.')
    if (badDate(date, today)) return setError('Choose a withdrawal date up to today.')
    const base = { type: 'withdrawal' as const, amount: n, date, note: note.trim() }
    const next = tx ? { ...tx, ...base } : newTx(base)
    const problem = putTx(next)
    if (problem) return setError(problem)
    toast({ text: tx ? 'Transaction updated.' : `${inr(paise(n))} withdrawn.`, undo: () => { tx ? putTx(tx) : removeTx([next.id]) } })
    onClose()
  }
  return (
    <Dialog title={tx ? 'Edit withdrawal' : 'Withdraw from savings'} onClose={onClose}>
      <p className="sub">{inr(portfolio.cash + (tx ? paise(tx.amount) : 0))} available. Withdrawing lowers your net savings, but the days you completed stay completed.</p>
      <form onSubmit={submit} onChange={() => setError(null)} noValidate>
        <div className="two">
          <Field label="Amount" prefix="₹" inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />
          <Field label="Date" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
        </div>
        <Field label="Reason (optional)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        <FormError>{error}</FormError>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary">{tx ? 'Save changes' : 'Record withdrawal'}</button>
        </div>
      </form>
    </Dialog>
  )
}

/** Updates what a holding is worth, from either its NAV or its total value. */
export function ValueDialog({ fundId, onClose }: { fundId: string; onClose: () => void }) {
  const { data, portfolio, today, putNav } = useStore()
  const toast = useToast()
  const h = portfolio.holdings.find((x) => x.fund.id === fundId)!
  const last = latestNav(data, fundId)
  const [mode, setMode] = useState<'nav' | 'value'>('nav')
  const [input, setInput] = useState('')
  const [date, setDate] = useState(today)
  const [error, setError] = useState<string | null>(null)
  const units = fromUnits(h.units)
  const n = parsePositive(input, mode === 'nav' ? 4 : 2)
  const nav = n ? (mode === 'nav' ? n : Math.round((n / units) * 1e8) / 1e8) : null
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!nav) return setError(mode === 'nav' ? 'Enter the NAV, with at most 4 decimals.' : 'Enter the total value, with at most 2 decimals.')
    if (badDate(date, today)) return setError('Choose a date up to today.')
    if (last && date < last.date) return setError(`A newer NAV, from ${longDate(last.date)}, is already recorded. Use that date or later.`)
    putNav({ id: crypto.randomUUID(), fund_id: fundId, date, nav })
    toast({ text: `${h.fund.name} updated.` })
    onClose()
  }
  return (
    <Dialog title="Update value" onClose={onClose}>
      <p className="sub">{h.fund.name}, {fmtUnits(units)} units. {last && <>Last NAV {fmtNav(last.nav)} on {longDate(last.date)}.</>}</p>
      <form onSubmit={submit} onChange={() => setError(null)} noValidate>
        <Select label="I have the" value={mode} onChange={(m) => { setMode(m); setInput(''); setError(null) }} options={[['nav', 'NAV per unit'], ['value', 'Total current value']]} />
        <div className="two">
          <Field label={mode === 'nav' ? 'NAV' : 'Total value'} prefix="₹" inputMode="decimal" value={input} onChange={(e) => setInput(e.target.value)}
            hint={nav ? (mode === 'nav' ? `Holding worth ${inr(paise(units * nav))}` : `NAV works out to ${fmtNav(nav)}`) : undefined} />
          <Field label="As of" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
        </div>
        <FormError>{error}</FormError>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary">Update value</button>
        </div>
      </form>
    </Dialog>
  )
}
