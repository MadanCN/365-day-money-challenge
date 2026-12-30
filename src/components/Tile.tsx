import { memo } from 'react'
import type { Day } from '../lib/challenge'
import { inr } from '../lib/money'
import { shortDate } from '../lib/dates'

/**
 * Scratch strokes. Neighbouring passes overlap, so the middle is clean and readable, and the
 * turns stop short of the sides, which leaves a ragged edge of foil. Neighbours use different ones.
 */
const STROKES = [
  'M9 9 L93 7 L7 24 L95 25 L10 41 L91 42 L6 58 L94 59 L9 75 L92 76 L8 92 L94 92',
  'M92 8 L6 10 L95 25 L9 27 L92 42 L7 44 L94 59 L10 60 L91 76 L6 77 L93 92 L9 92',
  'M7 8 L95 10 L10 26 L92 25 L6 43 L94 41 L9 60 L91 59 L7 77 L95 75 L10 92 L92 92',
  'M94 9 L9 7 L91 26 L6 25 L94 43 L10 42 L93 58 L7 60 L95 75 L9 77 L91 92 L6 91',
]
const LABEL = { pending: 'Pending', partial: 'Partially saved', saved: 'Saved' } as const

interface Props { d: Day; isToday: boolean; fresh: boolean; tabIndex: number; onOpen: (day: number) => void }

export const Tile = memo(function Tile({ d, isToday, fresh, tabIndex, onOpen }: Props) {
  // A partial tile is scratched exactly as far as the share of its amount that has been saved.
  const share = Math.min(1, d.saved / d.target) * 100
  return (
    <button
      id={`day-${d.day}`}
      className={`tile ${d.status}${isToday ? ' is-today' : ''}${fresh ? ' fresh' : ''}`}
      tabIndex={tabIndex}
      onClick={() => onOpen(d.day)}
      aria-label={`Day ${d.day}, ${shortDate(d.date)}${isToday ? ', today' : ''}: ${inr(d.target)}, ${LABEL[d.status]}${d.saved ? `, ${inr(d.saved)} saved` : ''}`}
    >
      {d.saved > 0 && (
        <svg className="scratch" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d={STROKES[(d.day * 7) % 4]} pathLength={100} style={{ strokeDasharray: `${share} 200` }} />
        </svg>
      )}
      <span className="t-top"><span data-n={d.day} className="t-day">Day {d.day}</span><span className="t-date">{shortDate(d.date)}</span></span>
      <span className="t-amt">{inr(d.target)}</span>
      <span className="t-status">
        {d.status === 'saved' && <><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6.5L5 9.5L10 3" /></svg>{inr(d.saved)} saved</>}
        {d.status === 'partial' && <>Partial, {inr(d.saved)}</>}
        {d.status === 'pending' && 'Pending'}
      </span>
    </button>
  )
})
