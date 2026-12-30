import { supabase } from './supabase'

export interface EmailReminder { enabled: boolean; send_at: string }
export const DEFAULT_REMINDER: EmailReminder = { enabled: false, send_at: '18:00' }

export async function loadEmailReminder(): Promise<EmailReminder> {
  const { data, error } = await supabase.from('mc_reminders').select('enabled,send_at').maybeSingle()
  if (error) throw new Error("Couldn't load the email reminder.")
  return data ? { enabled: data.enabled, send_at: data.send_at.slice(0, 5) } : DEFAULT_REMINDER
}

/** The time is kept with this device's time zone, so 18:00 means 6 PM where the user is. */
export async function saveEmailReminder(r: EmailReminder) {
  const { data } = await supabase.auth.getSession()
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata'
  const { error } = await supabase.from('mc_reminders').upsert({ user_id: data.session?.user.id, ...r, timezone })
  if (error) throw new Error("Couldn't save the email reminder. Try again.")
}
