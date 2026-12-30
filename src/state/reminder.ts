import { useEffect, useState } from 'react'

export interface Reminder { on: boolean; time: string }
const KEY = 'money-challenge:reminder'
const SEEN = 'money-challenge:reminded'

const read = (): Reminder => {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? '')
    if (typeof r.on === 'boolean' && /^\d{2}:\d{2}$/.test(r.time)) return r
  } catch { /* fall through to the default */ }
  return { on: false, time: '20:00' }
}

/** The reminder belongs to this browser only and is never sent anywhere. */
export function useReminder() {
  const [r, set] = useState(read)
  const save = (next: Reminder) => {
    set(next)
    try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* kept until the page closes */ }
  }
  return [r, save] as const
}

/** True once the reminder time has passed on a day with nothing recorded. */
export function useReminderDue(r: Reminder, today: string, savedToday: boolean) {
  const [due, setDue] = useState(false)
  const [dismissed, setDismissed] = useState<string | null>(null)
  useEffect(() => {
    const check = () => {
      const now = new Date().toTimeString().slice(0, 5)
      const isDue = r.on && !savedToday && now >= r.time
      setDue(isDue)
      try {
        if (isDue && 'Notification' in window && Notification.permission === 'granted' && localStorage.getItem(SEEN) !== today) {
          localStorage.setItem(SEEN, today)
          new Notification('Nothing saved yet today', { body: 'Pick any amount that suits you.', icon: '/icon.svg' })
        }
      } catch { /* some mobile browsers don't allow page notifications; the banner still shows */ }
    }
    check()
    const id = setInterval(check, 20_000)
    return () => clearInterval(id)
  }, [r, today, savedToday])
  return [due && dismissed !== today, () => setDismissed(today)] as const
}
