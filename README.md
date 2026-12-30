# 365-Day Money Challenge

Save a little more every day for 365 days. The standard plan starts at ₹10 and adds ₹10 a day, for a total of ₹6,67,950; both amounts can be changed. Days can be saved in any order, in full or in parts, and the money can be tracked as it moves into mutual funds.

Built with React, TypeScript, Vite and Supabase. Hosted on Vercel, which deploys every push to `main`.

## Run it locally

Needs Node.js 22 or newer.

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # calculation tests
npm run build    # type-check and production build
```

`.env` already points at the live Supabase project; both values are public by design. To use a different project, copy them into `.env.local` and change them there.

You can also choose **Use it on this device without an account** on the sign-in page. That needs no database, and keeps data in the browser.

## Database

Run the files in `supabase/migrations` once each, in name order, in the Supabase SQL editor or with `supabase db push`. The first creates five tables, a few functions and one scheduled job, all prefixed `mc_` or named `money-challenge`, so they can sit beside another app. Row-level security limits every row to the account that owns it. Each file runs as one transaction: if anything fails, nothing is created.

In Supabase, under **Authentication > URL Configuration**, set the Site URL to the live address. Confirmation and password-reset links go there.

## Email reminder

People with an account get one email at 6 PM (or the time set in Settings) on days with nothing saved, while the challenge is running.

1. The migration schedules a check every five minutes. It calls the Edge Function only when someone is due.
2. Deploy `supabase/functions/money-challenge-reminder` with JWT verification off. The function checks its own token.
3. Add the Edge Function secret `MC_RESEND_API_KEY`: a Resend key with sending access. `MC_FROM` and `MC_APP_URL` are optional overrides.

## How amounts are worked out

- A day's target = first day's amount + (day − 1) × daily increase. All sums use whole paise.
- Raising the amounts can turn completed days into partial ones. Amounts can't be lowered below what a day already holds.
- A day counts as completed only when its savings reach its target. Partial days are counted separately, and passing dates never change a status.
- Total saved is the sum of savings recorded against days. Investing, redeeming and withdrawing never change it.
- Saved, not invested = saved + redeemed − invested − withdrawn.
- Net savings = saved, not invested + current value of units held.
- Current value uses the latest NAV you entered. If you haven't entered one since your last trade, that trade's NAV is used.
- Realised gains match redemptions to the oldest units first (FIFO).
- Average per day = total saved ÷ days since the start date, or since your first saving if that was earlier.
- A 365-day challenge that contains 29 February ends one day short of a full year. Settings offers a 366th day, which raises the standard target to ₹6,71,610.

## Where things are

| Path | What it holds |
| --- | --- |
| `src/lib` | Calculations, validation, backup and CSV, storage. No React. |
| `src/state` | The data store and the reminder |
| `src/components` | Board, tiles, charts, dialogs, form controls |
| `src/pages` | One file per screen |
