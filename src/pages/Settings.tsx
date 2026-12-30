import { useEffect, useRef, useState } from 'react'
import { useStore } from '../state/store'
import { EMPTY, type AppData, type Challenge } from '../lib/types'
import { download, parseBackup, toBackup, toCsv } from '../lib/backup'
import { addDays, isIsoDate, longDate, monthLabel, writtenDate, yearSpan } from '../lib/dates'
import { inr, paise, parsePositive } from '../lib/money'
import { buildDays, buildMonths, MAX_INCREMENT, MAX_START, targetFor, totalTarget } from '../lib/challenge'
import { DateField } from '../components/DateField'
import { Confirm, Field, FormError } from '../components/ui'
import { useToast } from '../components/Toast'
import type { Reminder } from '../state/reminder'
import { DEFAULT_REMINDER, loadEmailReminder, saveEmailReminder, type EmailReminder } from '../lib/emailReminder'

/** What the form holds while it is being typed; amounts stay text until they are checked. */
export interface PlanDraft { start_date: string; duration: 365 | 366; start_amount: string; increment: string }
export const toDraft = (c: Challenge): PlanDraft => ({ ...c, start_amount: String(c.start_amount), increment: String(c.increment) })

/** Turns the form into a challenge, or says what needs fixing. */
export function readPlan(d: PlanDraft): Challenge | string {
  if (!isIsoDate(d.start_date)) return 'Choose a start date.'
  const start_amount = parsePositive(d.start_amount, 2)
  if (start_amount === null || start_amount > MAX_START) return `Enter a first amount above zero, up to ${inr(paise(MAX_START))}.`
  const zero = /^0*(\.0{0,2})?$/.test(d.increment.trim()) && /0/.test(d.increment)
  const increment = zero ? 0 : parsePositive(d.increment, 2)
  if (increment === null || increment > MAX_INCREMENT) return `Enter a daily increase from ₹0 to ${inr(paise(MAX_INCREMENT))}.`
  return { start_date: d.start_date, duration: d.duration, start_amount, increment }
}

/** What the plan adds up to, printed on a ticket. The months matter most: the last ones ask for the most money. */
function PlanTicket({ plan, duration }: { plan: Challenge | null; duration: number }) {
  const months = plan ? buildMonths(buildDays(plan, [])).filter((m) => m.days >= 28) : []
  const first = months[0]
  const last = months.at(-1)
  return (
    <div className="plan-ticket" aria-live="polite">
      <p>Saved after {duration} days</p>
      <strong>{plan ? inr(totalTarget(plan)) : '–'}</strong>
      <dl>
        <div><dt>Day 1</dt><dd>{plan ? inr(targetFor(1, plan)) : '–'}</dd></div>
        <div><dt>Day 2</dt><dd>{plan ? inr(targetFor(2, plan)) : '–'}</dd></div>
        <div><dt>Day {duration}</dt><dd>{plan ? inr(targetFor(duration, plan)) : '–'}</dd></div>
        <div><dt>{first ? monthLabel(first.key) : 'First month'}</dt><dd>{first ? inr(first.target) : '–'}</dd></div>
        <div><dt>{last ? monthLabel(last.key) : 'Last month'}</dt><dd>{last ? inr(last.target) : '–'}</dd></div>
      </dl>
    </div>
  )
}

/** Dates and amounts, with a live preview. Shared by first-time setup and settings. */
export function ChallengeFields({ value, onChange }: { value: PlanDraft; onChange: (c: PlanDraft) => void }) {
  const plan = readPlan(value)
  const ok = typeof plan !== 'string'
  const dated = isIsoDate(value.start_date)
  const leap = dated && yearSpan(value.start_date) === 366
  return (
    <>
      <DateField
        label="Start date" value={value.start_date} min="2000-01-01" max="2100-12-31"
        onChange={(start_date) => onChange({ ...value, start_date, duration: isIsoDate(start_date) && yearSpan(start_date) === 366 ? value.duration : 365 })}
        hint={dated ? `Starts ${writtenDate(value.start_date)}, ends ${longDate(addDays(value.start_date, value.duration - 1))}` : 'Choose a date'}
      />
      {(leap || value.duration === 366) && (
        <label className="check">
          <input type="checkbox" checked={value.duration === 366} onChange={(e) => onChange({ ...value, duration: e.target.checked ? 366 : 365 })} />
          <span>Add a 366th day. This year has a 29 February, so 365 days end one day short of a full year.</span>
        </label>
      )}
      <div className="two">
        <Field label="First day’s amount" prefix="₹" inputMode="decimal" value={value.start_amount} onChange={(e) => onChange({ ...value, start_amount: e.target.value })} />
        <Field label="Daily increase" prefix="₹" inputMode="decimal" value={value.increment} onChange={(e) => onChange({ ...value, increment: e.target.value })} />
      </div>
      <PlanTicket plan={ok ? plan : null} duration={value.duration} />
    </>
  )
}

function EmailReminderPanel({ email }: { email: string }) {
  const toast = useToast()
  const [r, setR] = useState<EmailReminder | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    loadEmailReminder().then((x) => live && setR(x)).catch((e: Error) => live && setError(e.message))
    return () => { live = false }
  }, [])
  const save = async (next: EmailReminder) => {
    const before = r
    setR(next)
    setError(null)
    try {
      await saveEmailReminder(next)
      toast({ text: next.enabled ? `Email reminder set for ${next.send_at}` : 'Email reminder turned off' })
    } catch (e) {
      setR(before)
      setError((e as Error).message)
    }
  }
  return (
    <section className="panel">
      <h2>Email reminder</h2>
      <label className="check">
        <input type="checkbox" disabled={!r} checked={r?.enabled ?? false} onChange={(e) => void save({ ...(r ?? DEFAULT_REMINDER), enabled: e.target.checked })} />
        <span>Email me when I haven’t saved anything that day</span>
      </label>
      {r?.enabled && <Field label="Send at" type="time" value={r.send_at} onChange={(e) => e.target.value && void save({ ...r, send_at: e.target.value })} />}
      <p className="hint">Goes to {email}, once a day at most, and only while the challenge is running.</p>
      <FormError>{error}</FormError>
    </section>
  )
}

export function Settings({ email, onLeave, reminder, setReminder }: {
  email: string | null; onLeave: () => void; reminder: Reminder; setReminder: (r: Reminder) => void
}) {
  const { data, days, saveChallenge, replaceAll, today, kind } = useStore()
  const toast = useToast()
  const [draft, setDraft] = useState(() => toDraft(data.challenge!))
  const [error, setError] = useState<string | null>(null)
  const [restore, setRestore] = useState<AppData | null>(null)
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const [resetting, setResetting] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const plan = readPlan(draft)
  const current = data.challenge!
  const changed = typeof plan === 'string' || (Object.keys(plan) as (keyof Challenge)[]).some((k) => plan[k] !== current[k])
  // Raising the amounts can reopen days that were complete, so say so before it happens.
  const reopened = typeof plan === 'string' ? 0 : buildDays(plan, data.transactions).filter((d, i) => d.status === 'partial' && days[i]?.status === 'saved').length
  const backup = () => download(`money-challenge-backup-${today}.json`, 'application/json', toBackup(data))

  const toggleReminder = (on: boolean) => {
    setReminder({ ...reminder, on })
    if (on && 'Notification' in window && Notification.permission === 'default') void Notification.requestPermission()
  }

  return (
    <div className="settings">
      <h1>Settings</h1>
      <section className="panel">
        <h2>Challenge plan</h2>
        <form onSubmit={(e) => {
          e.preventDefault()
          if (typeof plan === 'string') return setError(plan)
          const problem = saveChallenge(plan)
          setError(problem)
          if (!problem) toast({ text: 'Challenge plan saved', undo: () => { saveChallenge(current); setDraft(toDraft(current)) } })
        }}>
          <ChallengeFields value={draft} onChange={(c) => { setDraft(c); setError(null) }} />
          <p className="hint">Savings stay with their day number, so day 40 keeps its money even when its date moves.</p>
          {reopened > 0 && <p className="notice" role="status">{reopened === 1 ? '1 completed day needs' : `${reopened} completed days need`} more under this plan and will show as partly saved. No savings are lost.</p>}
          <FormError>{error}</FormError>
          <button className="btn primary" disabled={!changed}>Save plan</button>
        </form>
      </section>
      {kind === 'account' && email && <EmailReminderPanel email={email} />}
      <section className="panel">
        <h2>Reminder on this device</h2>
        <label className="check"><input type="checkbox" checked={reminder.on} onChange={(e) => toggleReminder(e.target.checked)} /><span>Remind me when I haven’t saved anything that day</span></label>
        {reminder.on && <Field label="Remind me at" type="time" value={reminder.time} onChange={(e) => e.target.value && setReminder({ ...reminder, time: e.target.value })} />}
        <p className="hint">Stored on this device only. It appears while the app is open in a tab; it can’t reach you when the app is closed.</p>
      </section>
      <section className="panel">
        <h2>Your data</h2>
        <p className="prose">A backup holds everything: your plan, savings, funds, NAVs and history.</p>
        <div className="button-row">
          <button className="btn" onClick={backup}>Download backup</button>
          <button className="btn" onClick={() => file.current!.click()}>Restore backup</button>
          <button className="btn" disabled={!data.transactions.length} onClick={() => download(`money-challenge-transactions-${today}.csv`, 'text/csv;charset=utf-8', toCsv(data))}>Export CSV</button>
          <input ref={file} type="file" accept="application/json,.json" hidden aria-label="Backup file" onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            setRestoreError(null)
            try { setRestore(parseBackup(await f.text())) } catch (x) { setRestoreError((x as Error).message) }
          }} />
        </div>
        <FormError>{restoreError}</FormError>
      </section>
      <section className="panel">
        <h2>{kind === 'account' ? 'Account' : 'Stored on this device'}</h2>
        <p className="prose">{kind === 'account' ? `Signed in as ${email}.` : 'Your data is only in this browser. Sign in to keep it safe and use it on other devices; you can copy this data across when you do.'}</p>
        <button className="btn" onClick={onLeave}>{kind === 'account' ? 'Sign out' : 'Sign in'}</button>
      </section>
      <section className="panel">
        <h2>Reset challenge</h2>
        <p className="prose">Deletes every saving, investment and NAV, and starts again from the setup screen.</p>
        <button className="btn danger" onClick={() => setResetting(true)}>Reset challenge</button>
      </section>
      {restore && (
        <Confirm title="Restore this backup?" action="Replace my data" onClose={() => setRestore(null)} onConfirm={() => {
          replaceAll(restore); setDraft(toDraft(restore.challenge!)); setRestore(null); toast({ text: 'Backup restored.' })
        }}>
          <p>It has {restore.transactions.length} transactions and starts on {longDate(restore.challenge!.start_date)}.</p>
          <p>It replaces everything here now, including {data.transactions.length} transactions. Download a backup first if you want to keep them.</p>
        </Confirm>
      )}
      {resetting && (
        <Confirm title="Reset the challenge?" action="Delete everything" typeWord="RESET" onClose={() => setResetting(false)} onConfirm={() => replaceAll(EMPTY)}>
          <p>This deletes {data.transactions.length} transactions and all fund records. It can’t be undone.</p>
          <p><button type="button" className="link" onClick={backup}>Download a backup first</button></p>
        </Confirm>
      )}
    </div>
  )
}
