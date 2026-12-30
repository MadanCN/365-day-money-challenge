import { useState } from 'react'
import type { Day } from '../lib/challenge'
import { inr } from '../lib/money'
import { monthShortLabel, shortDate } from '../lib/dates'

const H = 150
const STATUS = { pending: 'Pending', partial: 'Partly saved', saved: 'Saved' } as const

/**
 * The whole challenge in one shape: every bar is a day, its height is that day's amount, so the
 * coloured area is exactly the share of money saved.
 */
export function Ramp({ days, today, onOpen }: { days: Day[]; today: string; onOpen: (day: number) => void }) {
  const [hover, setHover] = useState<Day | null>(null)
  const n = days.length
  const max = days[n - 1].target
  const h = (p: number) => (p / max) * (H - 4)
  const pick = (e: React.PointerEvent<SVGSVGElement> | React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return days[Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * n)))]
  }
  const months = days.filter((d, i) => i === 0 || d.month !== days[i - 1].month)
  const now = days.find((d) => d.date === today)
  const bars = (key: 'target' | 'saved', status?: Day['status']) =>
    days.filter((d) => !status || d.status === status)
      .map((d) => `M${d.day - 0.9} ${H}V${H - h(d[key])}h.8V${H}z`).join('')
  return (
    <figure className="ramp">
      <div className="ramp-plot">
        <svg
          viewBox={`0 0 ${n} ${H}`} preserveAspectRatio="none" role="img"
          aria-label="Chart of all days. Each bar is one day's amount, and saved amounts are filled in. The board below lists the same days."
          onPointerMove={(e) => setHover(pick(e))} onPointerLeave={() => setHover(null)} onClick={(e) => onOpen(pick(e).day)}
        >
          <path d={bars('target')} className="r-pending" />
          <path d={bars('saved', 'partial')} className="r-partial" />
          <path d={bars('saved', 'saved')} className="r-saved" />
          {hover && <rect x={hover.day - 1} width="1" y="0" height={H} className="r-hover" />}
        </svg>
        {now && <span className="ramp-today" style={{ left: `${((now.day - 0.5) / n) * 100}%` }}>Today</span>}
        {hover && (
          <div className="tip" style={{ left: `clamp(5.5rem, ${((hover.day - 0.5) / n) * 100}%, calc(100% - 5.5rem))` }}>
            <strong>{hover.status === 'partial' ? `${inr(hover.saved)} of ${inr(hover.target)}` : inr(hover.target)}</strong>
            <span>Day {hover.day}, {shortDate(hover.date)}</span>
            <span>{STATUS[hover.status]}</span>
          </div>
        )}
      </div>
      <div className="ramp-axis" aria-hidden="true">
        {months.map((m) => <span key={m.month} style={{ left: `${((m.day - 1) / n) * 100}%` }}>{monthShortLabel(m.month)}</span>)}
      </div>
    </figure>
  )
}
