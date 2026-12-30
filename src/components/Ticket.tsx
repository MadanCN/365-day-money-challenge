import { useCallback, useEffect, useRef, useState } from 'react'
import type { Day } from '../lib/challenge'
import { useStore } from '../state/store'
import { inr, rupees } from '../lib/money'
import { diffDays, shortDate } from '../lib/dates'
import { newTx } from './DayDialog'
import { useToast } from './Toast'

const BRUSH = 38
const COLS = 20
const ROWS = 8
/** Share of the foil that has to be rubbed off before it counts. High enough that a stray swipe doesn't. */
const ENOUGH = 0.5

function paintFoil(canvas: HTMLCanvasElement) {
  const { width: w, height: h } = canvas.getBoundingClientRect()
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  canvas.width = w * dpr
  canvas.height = h * dpr
  const g = canvas.getContext('2d')!
  g.scale(dpr, dpr)
  const css = getComputedStyle(canvas)
  const token = (name: string) => css.getPropertyValue(name)
  const foil = g.createLinearGradient(0, 0, w, h)
  for (const [at, c] of [[0, '--silver-2'], [0.35, '--silver-3'], [0.5, '--silver-4'], [0.65, '--silver-3'], [1, '--silver-1']] as const) foil.addColorStop(at, token(c))
  g.fillStyle = foil
  g.fillRect(0, 0, w, h)
  // Printed rupee pattern, like the security print on a real card.
  g.fillStyle = token('--silver-print')
  g.font = "500 13px 'Anek Latin Variable', sans-serif"
  for (let y = 0; y < h / 18 + 1; y++) for (let x = 0; x < w / 22 + 1; x++) g.fillText('₹', x * 22 + (y % 2) * 11 - 4, y * 18 + 6)
  g.fillStyle = token('--silver-ink')
  g.font = "500 16px 'Anek Latin Variable', sans-serif"
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText('Scratch once it’s saved', w / 2, h / 2)
  g.globalCompositeOperation = 'destination-out'
  g.lineWidth = BRUSH
  g.lineCap = g.lineJoin = 'round'
}

/** The day to put on the ticket: today's while it's open, otherwise the earliest day still open. */
export function ticketDay(days: Day[], today: string): Day | null {
  return days.find((d) => d.date === today) ?? days.find((d) => d.status !== 'saved') ?? null
}

export function Ticket({ day: d, onOther, onPick, onSaved }: { day: Day; onOther: () => void; onPick: () => void; onSaved: (day: number) => void }) {
  const { today, putTx, removeTx } = useStore()
  const toast = useToast()
  const canvas = useRef<HTMLCanvasElement>(null)
  const last = useRef<{ x: number; y: number } | null>(null)
  const hit = useRef(new Set<number>())
  const done = d.status === 'saved'
  const [bare, setBare] = useState(done)
  const [problem, setProblem] = useState<string | null>(null)
  const left = d.target - d.saved

  // Foil goes on when a day is open, and is rubbed away when it becomes saved, however that happened.
  useEffect(() => {
    const c = canvas.current!
    if (!done) {
      setBare(false)
      hit.current.clear()
      let live = true
      paintFoil(c)
      void document.fonts?.ready.then(() => { if (live && !hit.current.size) paintFoil(c) })
      const ro = new ResizeObserver(() => { if (!hit.current.size) paintFoil(c) })
      ro.observe(c)
      return () => { live = false; ro.disconnect() }
    }
    if (bare) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setBare(true)
    const g = c.getContext('2d')!
    const { width: w, height: h } = c.getBoundingClientRect()
    const turns = 7
    const at = (t: number) => {
      const s = t * turns
      const i = Math.floor(s)
      const f = s - i
      return { x: (i % 2 ? 1 - f : f) * w, y: (h * (s + 0.3)) / turns }
    }
    const start = performance.now()
    let p = at(0)
    let raf = requestAnimationFrame(function step(now) {
      const end = Math.min(1, Math.max(0, now - start) / 850)
      g.beginPath()
      g.moveTo(p.x, p.y)
      for (let t = Math.max(0, end - 0.04); t <= end; t += 0.01) { const q = at(t); g.lineTo(q.x, q.y) }
      p = at(end)
      g.lineTo(p.x, p.y)
      g.stroke()
      if (end < 1) raf = requestAnimationFrame(step)
      else setBare(true)
    })
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.day, done])

  const record = useCallback(() => {
    const tx = newTx({ type: 'saving', day_number: d.day, amount: rupees(left), date: today })
    const why = putTx(tx)
    if (why) return setProblem(why)
    setProblem(null)
    onSaved(d.day)
    toast({ text: `Day ${d.day} complete. ${inr(d.target)} saved.`, undo: () => { const p = removeTx([tx.id]); if (p) toast({ text: `Can't undo. ${p}`, tone: 'error' }) } })
  }, [d.day, d.target, left, today, putTx, removeTx, toast, onSaved])

  const rub = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (done || !last.current) return
    const c = e.currentTarget
    const r = c.getBoundingClientRect()
    const to = { x: e.clientX - r.left, y: e.clientY - r.top }
    const g = c.getContext('2d')!
    g.beginPath()
    g.moveTo(last.current.x, last.current.y)
    g.lineTo(to.x + 0.01, to.y)
    g.stroke()
    const steps = Math.ceil(Math.hypot(to.x - last.current.x, to.y - last.current.y) / 8) || 1
    for (let i = 0; i <= steps; i++) {
      const x = last.current.x + ((to.x - last.current.x) * i) / steps
      const y = last.current.y + ((to.y - last.current.y) * i) / steps
      for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
        if (Math.hypot(((col + 0.5) * r.width) / COLS - x, ((row + 0.5) * r.height) / ROWS - y) < BRUSH / 2) hit.current.add(row * COLS + col)
      }
    }
    last.current = to
    if (hit.current.size >= COLS * ROWS * ENOUGH) {
      last.current = null
      record()
    }
  }
  const stop = () => { last.current = null }

  const gap = diffDays(today, d.date)
  const when = gap === 0 ? 'Today' : gap === 1 ? 'Tomorrow' : shortDate(d.date)
  return (
    <section className="ticket" aria-label={`Ticket for day ${d.day}`}>
      <header><h2>{when}</h2><span>Day {d.day}</span></header>
      <div className="window">
        <div className="under">
          <strong>{inr(done ? d.target : left)}</strong>
          <span>{done ? 'Saved' : d.saved ? `left of ${inr(d.target)}` : `for day ${d.day}`}</span>
        </div>
        <canvas
          ref={canvas} hidden={bare} aria-hidden="true"
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); const r = e.currentTarget.getBoundingClientRect(); last.current = { x: e.clientX - r.left, y: e.clientY - r.top }; rub(e) }}
          onPointerMove={rub} onPointerUp={stop} onPointerCancel={stop}
        />
      </div>
      <div className="stub">
        {problem && <p role="alert">{problem}</p>}
        {done ? (
          <><p>This day is saved</p><button className="t-btn" onClick={onPick}>Pick another day</button></>
        ) : (
          <><button className="t-btn solid" onClick={record}>Record {inr(left)}</button><button className="t-btn" onClick={onOther}>Other amount</button></>
        )}
      </div>
    </section>
  )
}
