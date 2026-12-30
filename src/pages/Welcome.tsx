import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useStore } from '../state/store'
import { DEFAULT_PLAN, type AppData } from '../lib/types'
import { defaultStart } from '../lib/dates'
import { deviceBackend } from '../lib/backend'
import { DEFAULT_REMINDER, saveEmailReminder } from '../lib/emailReminder'
import { useToast } from '../components/Toast'
import { Field, FormError } from '../components/ui'
import { ChallengeFields, readPlan, toDraft, type PlanDraft } from './Settings'

const Mark = () => <img src="/icon.svg" width="44" height="44" alt="" />

export function SignIn({ onDevice }: { onDevice: () => void }) {
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const go = (m: typeof mode) => { setMode(m); setError(null); setInfo(null) }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setInfo(null)
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError('Enter a full email address.')
    if (mode === 'up' && password.length < 8) return setError('Use a password of at least 8 characters.')
    if (mode === 'in' && !password) return setError('Enter your password.')
    setBusy(true)
    const redirect = window.location.origin
    try {
      if (mode === 'in') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) setError(error.code === 'email_not_confirmed' ? 'Confirm your email first, using the link we sent you.' : error.code === 'invalid_credentials' ? 'That email and password don’t match an account.' : error.message)
      } else if (mode === 'up') {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirect } })
        if (error) setError(error.message)
        else if (!data.session) { setMode('in'); setInfo(`Check ${email} for a confirmation link. Once you've opened it, come back here and sign in.`) }
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirect })
        if (error) setError(error.message)
        else setInfo(`If ${email} has an account, a reset link is on its way.`)
      }
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.")
    }
    setBusy(false)
  }

  return (
    <main className="welcome">
      <Mark />
      <h1>365-Day Money Challenge</h1>
      <p className="sub">Start at ₹10 and add ₹10 a day to finish with ₹6,67,950, or set your own amounts. Save the days in any order.</p>
      <form className="panel" onSubmit={submit} noValidate>
        <h2>{mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create an account' : 'Reset your password'}</h2>
        <Field label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value.trim())} />
        {mode !== 'reset' && <Field label="Password" type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} hint={mode === 'up' ? 'At least 8 characters.' : undefined} />}
        <FormError>{error}</FormError>
        {info && <p className="form-info" role="status">{info}</p>}
        <button className="btn primary block" disabled={busy}>{busy ? 'One moment…' : mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Send reset link'}</button>
        <p className="switch">
          {mode !== 'in' && <button type="button" className="link" onClick={() => go('in')}>Sign in instead</button>}
          {mode !== 'up' && <button type="button" className="link" onClick={() => go('up')}>Create an account</button>}
          {mode !== 'reset' && <button type="button" className="link" onClick={() => go('reset')}>Forgot password</button>}
        </p>
      </form>
      <button className="link" onClick={onDevice}>Use without an account</button>
    </main>
  )
}

export function NewPassword({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  return (
    <main className="welcome">
      <Mark />
      <form className="panel" noValidate onSubmit={async (e) => {
        e.preventDefault()
        if (password.length < 8) return setError('Use a password of at least 8 characters.')
        const { error } = await supabase.auth.updateUser({ password })
        if (error) setError(error.message)
        else onDone()
      }}>
        <h1>Choose a new password</h1>
        <Field label="New password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} hint="At least 8 characters." />
        <FormError>{error}</FormError>
        <button className="btn primary block">Save password</button>
      </form>
    </main>
  )
}

export function Setup({ onLeave }: { onLeave: () => void }) {
  const { saveChallenge, replaceAll, kind } = useStore()
  const [c, setC] = useState<PlanDraft>(() => toDraft({ start_date: defaultStart(), duration: 365, ...DEFAULT_PLAN }))
  const [error, setError] = useState<string | null>(null)
  const [local, setLocal] = useState<AppData | null>(null)
  const [looked, setLooked] = useState(false)
  const [remind, setRemind] = useState(true)
  const toast = useToast()
  const startReminder = () => {
    if (kind === 'account') saveEmailReminder({ ...DEFAULT_REMINDER, enabled: remind }).catch(() => toast({ text: "The email reminder wasn't saved. You can turn it on in Settings.", tone: 'error' }))
  }
  if (!looked) {
    setLooked(true)
    if (kind === 'account') void deviceBackend().load().then((d) => d.challenge && setLocal(d)).catch(() => {})
  }
  return (
    <main className="welcome">
      <Mark />
      <h1>Set up your challenge</h1>
      <p className="sub">Choose when it starts, what day 1 costs and how much each day adds. You can change this later.</p>
      <form className="panel" onSubmit={(e) => {
        e.preventDefault()
        const plan = readPlan(c)
        if (typeof plan === 'string') return setError(plan)
        const problem = saveChallenge(plan)
        setError(problem)
        if (!problem) startReminder()
      }}>
        <ChallengeFields value={c} onChange={(next) => { setC(next); setError(null) }} />
        {kind === 'account' && (
          <label className="check"><input type="checkbox" checked={remind} onChange={(e) => setRemind(e.target.checked)} /><span>Email me at 6 PM on days I haven’t saved</span></label>
        )}
        <FormError>{error}</FormError>
        <button className="btn primary block">Start the challenge</button>
        {local && <button type="button" className="btn block" onClick={() => { replaceAll(local); startReminder() }}>Copy the {local.transactions.length} transactions from this device</button>}
      </form>
      <button className="link" onClick={onLeave}>{kind === 'account' ? 'Sign out' : 'Sign in instead'}</button>
    </main>
  )
}
