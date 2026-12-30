import { useEffect, useRef, useState } from 'react'
import type { MonthRow } from '../lib/challenge'
import { compactInr, inr } from '../lib/money'
import { monthLabel, monthShortLabel } from '../lib/dates'

/** Round-numbered grid lines, about four of them, for any total. */
function niceTicks(max: number) {
  const rough = max / 4
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((k) => k * power).find((s) => s >= rough)!
  return Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step)
}

const PAD = { l: 52, r: 16, t: 14, b: 28 }

/** Running total saved against the running target, by challenge month. */
export function CumulativeChart({ months, thisMonth }: { months: MonthRow[]; thisMonth: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(720)
  const [at, setAt] = useState<number | null>(null)
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, e.contentRect.width)))
    ro.observe(box.current!)
    return () => ro.disconnect()
  }, [])
  const H = w < 520 ? 240 : 300
  const max = months.at(-1)!.cumTarget
  const x = (i: number) => PAD.l + (i / Math.max(1, months.length - 1)) * (w - PAD.l - PAD.r)
  const y = (v: number) => H - PAD.b - (v / max) * (H - PAD.t - PAD.b)
  const line = (rows: MonthRow[], k: 'cumTarget' | 'cumSaved') => rows.map((m, i) => `${i ? 'L' : 'M'}${x(i)} ${y(m[k])}`).join('')
  // The saved line stops at the latest month that has happened or has money in it.
  const last = months.reduce((n, m, i) => (m.saved > 0 || m.key <= thisMonth ? i : n), 0)
  const saved = months.slice(0, last + 1)
  const ticks = niceTicks(max)
  const every = w < 520 ? 2 : 1
  const m = at === null ? null : months[at]
  const move = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect()
    const i = Math.round(((e.clientX - r.left - PAD.l) / (w - PAD.l - PAD.r)) * (months.length - 1))
    setAt(Math.min(months.length - 1, Math.max(0, i)))
  }
  return (
    <figure className="chart">
      <figcaption className="legend">
        <span><i className="k-saved" />Saved</span><span><i className="k-target" />Target</span>
      </figcaption>
      <div ref={box} className="chart-box" onPointerMove={move} onPointerLeave={() => setAt(null)}>
        <svg width={w} height={H} role="img" aria-label={`Cumulative savings by month. ${inr(saved.at(-1)!.cumSaved)} saved of ${inr(max)}. The table below has every value.`}>
          {ticks.map((t) => (
            <g key={t}><line x1={PAD.l} x2={w - PAD.r} y1={y(t)} y2={y(t)} className="grid" /><text x={PAD.l - 8} y={y(t) + 4} textAnchor="end">{compactInr(t)}</text></g>
          ))}
          {months.map((mm, i) => i % every === 0 && <text key={mm.key} x={x(i)} y={H - 8} textAnchor="middle">{monthShortLabel(mm.key)}</text>)}
          <path d={`${line(saved, 'cumSaved')}L${x(last)} ${y(0)}L${x(0)} ${y(0)}z`} className="area" />
          <path d={line(months, 'cumTarget')} className="l-target" />
          <path d={line(saved, 'cumSaved')} className="l-saved" />
          <circle cx={x(last)} cy={y(saved.at(-1)!.cumSaved)} r="4.5" className="dot" />
          {m && at !== null && (
            <>
              <line x1={x(at)} x2={x(at)} y1={PAD.t} y2={H - PAD.b} className="cross" />
              <circle cx={x(at)} cy={y(m.cumTarget)} r="4.5" className="dot-t" />
              {at <= last && <circle cx={x(at)} cy={y(m.cumSaved)} r="4.5" className="dot" />}
            </>
          )}
        </svg>
        {m && at !== null && (
          <div className="tip" style={{ left: Math.min(Math.max(x(at), 90), w - 90) }}>
            <span>To the end of {monthLabel(m.key)}</span>
            {at <= last && <span><strong>{inr(m.cumSaved)}</strong> saved</span>}
            <span><strong>{inr(m.cumTarget)}</strong> target</span>
          </div>
        )}
      </div>
    </figure>
  )
}
