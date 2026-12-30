import { useEffect, useRef, useState } from 'react'
import { useStore } from '../state/store'
import { EMPTY, type AppData, type Challenge } from '../lib/types'
import { download, parseBackup, toBackup, toCsv } from '../lib/backup'
import { addDays, isIsoDate, longDate, yearSpan } from '../lib/dates'
import { inr } from '../lib/money'
import { totalTarget } from '../lib/challenge'
import { Confirm, Field, FormError } from '../components/ui'
import { useToast } from '../components/Toast'
import type { Reminder } from '../state/reminder'
import { DEFAULT_REMINDER, loadEmailReminder, saveEmailReminder, type EmailReminder } from '../lib/emailReminder'

/** Start date plus the leap-day choice, shared by first-time setup and settings. */
export function ChallengeFields({ value, onChange }: { value: Challenge; onChange: (c: Challenge) => void }) {
  const ok = isIsoDate(value.start_date)
  const leap = ok && yearSpan(value.start_date) === 366
  return (
    <>
      <Field
        label="Start date" type="date" value={value.start_date} min="2000-01-01" max="2100-12-31"
        onChange={(e) => {
          const start_date = e.target.value
          onChange({ start_date, duration: isIsoDate(start_date) && yearSpan(start_date) === 366 ? value.duration : 365 })
        }}
        hint={ok ? `Ends ${longDate(addDays(value.start_date, value.duration - 1))}. Total target ${inr(totalTarget(value.duration))}.` : 'Choose a date.'}
      />
      {(leap || value.duration === 366) && (
        <label className="check">
          <input type="checkbox" checked={value.duration === 366} onChange={(e) => onChange({ ...value, duration: e.target.checked ? 366 : 365 })} />
          <span>Add a 366th day. This year has a 29 February, so 365 days end one day short of a full year.</span>
        </label>
      )}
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
        <span>Email me when I haven't saved anything that day</span>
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
  const { data, saveChallenge, replaceAll, today, kind } = useStore()
  const toast = useToast()
  const [draft, setDraft] = useState(data.challenge!)
  const [error, setError] = useState<string | null>(null)
  const [restore, setRestore] = useState<AppData | null>(null)
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const [resetting, setResetting] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const changed = draft.start_date !== data.challenge!.start_date || draft.duration !== data.challenge!.duration
  const backup = () => download(`money-challenge-backup-${today}.json`, 'application/json', toBackup(data))

  const toggleReminder = (on: boolean) => {
    setReminder({ ...reminder, on })
    if (on && 'Notification' in window && Notification.permission === 'default') void Notification.requestPermission()
  }

  return (
    <div className="settings">
      <h1>Settings</h1>
      <section className="panel">
        <h2>Challenge dates</h2>
        <form onSubmit={(e) => {
          e.preventDefault()
          if (!isIsoDate(draft.start_date)) return setError('Choose a start date.')
          const problem = saveChallenge(draft)
          setError(problem)
          if (!problem) toast({ text: 'Challenge dates saved.' })
        }}>
          <ChallengeFields value={draft} onChange={(c) => { setDraft(c); setError(null) }} />
          <p className="hint">Savings stay with their day number, so day 40 keeps its money even when its date moves.</p>
          <FormError>{error}</FormError>
          <button className="btn primary" disabled={!changed}>Save dates</button>
        </form>
      </section>
      {kind === 'account' && email && <EmailReminderPanel email={email} />}
      <section className="panel">
        <h2>Reminder on this device</h2>
        <label className="check"><input type="checkbox" checked={reminder.on} onChange={(e) => toggleReminder(e.target.checked)} /><span>Remind me when I haven't saved anything that day</span></label>
        {reminder.on && <Field label="Remind me at" type="time" value={reminder.time} onChange={(e) => e.target.value && setReminder({ ...reminder, time: e.target.value })} />}
        <p className="hint">Stored on this device only. It appears while the app is open in a tab; it can't reach you when the app is closed.</p>
      </section>
      <section className="panel">
        <h2>Your data</h2>
        <p className="prose">A backup holds everything: dates, savings, funds, NAVs and history.</p>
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
          replaceAll(restore); setDraft(restore.challenge!); setRestore(null); toast({ text: 'Backup restored.' })
        }}>
          <p>It has {restore.transactions.length} transactions and starts on {longDate(restore.challenge!.start_date)}.</p>
          <p>It replaces everything here now, including {data.transactions.length} transactions. Download a backup first if you want to keep them.</p>
        </Confirm>
      )}
      {resetting && (
        <Confirm title="Reset the challenge?" action="Delete everything" typeWord="RESET" onClose={() => setResetting(false)} onConfirm={() => replaceAll(EMPTY)}>
          <p>This deletes {data.transactions.length} transactions and all fund records. It can't be undone.</p>
          <p><button type="button" className="link" onClick={backup}>Download a backup first</button></p>
        </Confirm>
      )}
    </div>
  )
}
