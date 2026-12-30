import { memo } from 'react'
import type { Day } from '../lib/challenge'
import { inr } from '../lib/money'
import { shortDate } from '../lib/dates'

/** Hand-drawn scratch strokes. Neighbouring tiles use different ones so the board doesn't look stamped. */
const STROKES = [
  'M-6 12 L104 4 L-4 30 L106 22 L-6 50 L104 42 L-4 70 L106 60 L-6 88 L104 80 L10 100',
  'M106 8 L-4 14 L104 26 L-6 36 L106 46 L-4 56 L104 66 L-6 76 L106 84 L-4 96 L90 100',
  'M-6 4 L106 14 L-4 24 L104 36 L-6 44 L106 56 L-4 64 L104 76 L-6 84 L106 96',
  'M106 2 L-6 20 L104 24 L-4 42 L106 44 L-6 62 L104 66 L-4 82 L106 86 L4 100',
]
const LABEL = { pending: 'Pending', partial: 'Partially saved', saved: 'Saved' } as const

interface Props { d: Day; isToday: boolean; fresh: boolean; onOpen: (day: number) => void }

export const Tile = memo(function Tile({ d, isToday, fresh, onOpen }: Props) {
  // A partial tile is scratched exactly as far as the share of its amount that has been saved.
  const share = Math.min(1, d.saved / d.target) * 100
  return (
    <button
      id={`day-${d.day}`}
      className={`tile ${d.status}${isToday ? ' is-today' : ''}${fresh ? ' fresh' : ''}`}
      onClick={() => onOpen(d.day)}
      aria-label={`Day ${d.day}, ${shortDate(d.date)}${isToday ? ', today' : ''}: ${inr(d.target)}, ${LABEL[d.status]}${d.saved ? `, ${inr(d.saved)} saved` : ''}`}
    >
      {d.saved > 0 && (
        <svg className="scratch" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d={STROKES[(d.day * 7) % 4]} pathLength={100} style={{ strokeDasharray: `${share} 200` }} />
        </svg>
      )}
      <span className="t-top"><b data-n={d.day}>Day {d.day}</b><span>{shortDate(d.date)}</span></span>
      <span className="t-amt">{inr(d.target)}</span>
      <span className="t-status">
        {d.status === 'saved' && <><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6.5L5 9.5L10 3" /></svg>{inr(d.saved)} saved</>}
        {d.status === 'partial' && <>Partial, {inr(d.saved)}</>}
        {d.status === 'pending' && 'Pending'}
      </span>
    </button>
  )
})
