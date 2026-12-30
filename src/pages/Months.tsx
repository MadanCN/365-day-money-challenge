import { useStore } from '../state/store'
import { inr, pct } from '../lib/money'
import { monthLabel } from '../lib/dates'
import { CumulativeChart } from '../components/CumulativeChart'
import { Meter } from '../components/ui'

export function Months() {
  const { months, summary: s, days, today } = useStore()
  return (
    <>
      <h1>Months</h1>
      <p className="sub lead">Savings are counted in the month of the challenge day they were put towards, whichever date you saved them.</p>
      <section className="panel"><h2>Cumulative savings</h2><CumulativeChart months={months} thisMonth={today.slice(0, 7)} /></section>
      <section className="panel">
        <h2>Month by month</h2>
        <div className="table-wrap">
          <table className="stack">
            <thead><tr><th>Month</th><th className="num">Target</th><th className="num">Saved</th><th className="num">Remaining</th><th className="num">Days completed</th><th>Completion</th></tr></thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.key}>
                  <th scope="row">{monthLabel(m.key)}</th>
                  <td data-l="Target" className="num">{inr(m.target)}</td>
                  <td data-l="Saved" className="num"><strong>{inr(m.saved)}</strong></td>
                  <td data-l="Remaining" className="num">{inr(m.target - m.saved)}</td>
                  <td data-l="Days completed" className="num">{m.completed} of {m.days}</td>
                  <td data-l="Completion"><div className="cell-meter"><Meter value={m.saved} max={m.target} label={`${monthLabel(m.key)} completion`} /><span>{pct(m.saved, m.target)}</span></div></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td data-l="Target" className="num">{inr(s.target)}</td><td data-l="Saved" className="num">{inr(s.saved)}</td>
                <td data-l="Remaining" className="num">{inr(s.remaining)}</td><td data-l="Days completed" className="num">{s.completed} of {days.length}</td>
                <td data-l="Completion"><div className="cell-meter"><Meter value={s.saved} max={s.target} label="Total completion" /><span>{pct(s.saved, s.target)}</span></div></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </>
  )
}
