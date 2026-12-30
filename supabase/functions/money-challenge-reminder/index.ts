// Sends the "nothing saved yet today" email. Called by the pg_cron job in the migration.
// Needs the secret MC_RESEND_API_KEY: a Resend key with sending access.
import { createClient } from 'npm:@supabase/supabase-js@2'

const APP_URL = Deno.env.get('MC_APP_URL') ?? 'https://365-day-money-challenge.vercel.app'
const FROM = Deno.env.get('MC_FROM') ?? '365-Day Money Challenge <reminders@thinkinproducts.com>'
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

interface Due { user_id: string; email: string; local_date: string; day_number: number; day_target?: number; day_saved: number; total_saved: number }
const inr = (n: number) => '₹' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n)

function message(d: Due) {
  const left = Number(d.day_target ?? d.day_number * 10) - Number(d.day_saved)
  const today = left > 0
    ? `Today is day ${d.day_number}, which needs ${inr(left)}${Number(d.day_saved) > 0 ? ' more' : ''}. If that doesn't suit you, pick any other open day.`
    : `Today's day ${d.day_number} is already done, so any other open day will do.`
  const total = `You've saved ${inr(Number(d.total_saved))} so far.`
  return {
    subject: left > 0 ? `Day ${d.day_number}: ${inr(left)} to save today` : 'Nothing saved yet today',
    text: `Nothing is recorded for today yet.\n\n${today}\n\n${total}\n\nRecord a saving: ${APP_URL}\n\nChange or stop this reminder: ${APP_URL}/#settings`,
    html: `<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:24px;color:#18231d;max-width:480px">
<p>Nothing is recorded for today yet.</p><p>${today}</p><p>${total}</p>
<p style="margin:24px 0"><a href="${APP_URL}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#18231d;color:#ffffff;text-decoration:none">Record a saving</a></p>
<p style="font-size:14px;color:#55635a"><a href="${APP_URL}/#settings" style="color:#55635a">Change or stop this reminder</a></p></div>`,
  }
}

Deno.serve(async (req) => {
  const token = req.headers.get('x-cron-token')
  if (req.method !== 'POST' || !token) return new Response('Not allowed', { status: 401 })
  const { data, error } = await db.rpc('mc_reminders_due', { token })
  if (error) return new Response('Not allowed', { status: 401 })

  const key = Deno.env.get('MC_RESEND_API_KEY')
  if (!key) return new Response('MC_RESEND_API_KEY is not set', { status: 500 })

  let sent = 0
  for (const d of data as Due[]) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        // If marking the row fails below, the retry five minutes later can't send a second email.
        'Idempotency-Key': `mc-reminder-${d.user_id}-${d.local_date}`,
      },
      body: JSON.stringify({ from: FROM, to: [d.email], ...message(d) }),
    })
    if (!res.ok) {
      console.error('Resend refused the email', res.status, await res.text())
      continue
    }
    sent++
    const { error: markError } = await db.rpc('mc_reminder_sent', { uid: d.user_id, sent_on: d.local_date })
    if (markError) console.error('Could not mark the reminder as sent', markError.message)
  }
  return Response.json({ due: data.length, sent })
})
