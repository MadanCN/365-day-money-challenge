import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react'

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    document.documentElement.classList.add('locked')
    return () => document.documentElement.classList.remove('locked')
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onMouseDown={(e) => { if (e.target === ref.current) onClose() }}
    >
      <div className="dialog-body">
        <header>
          <h2 id={id}>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" /></svg>
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function Confirm(props: {
  title: string; children: ReactNode; action: string; onConfirm: () => void; onClose: () => void; typeWord?: string
}) {
  const [word, setWord] = useState('')
  const ready = !props.typeWord || word.trim().toUpperCase() === props.typeWord
  return (
    <Dialog title={props.title} onClose={props.onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (ready) props.onConfirm() }}>
        <div className="prose">{props.children}</div>
        {props.typeWord && (
          <Field label={`Type ${props.typeWord} to confirm`} value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" />
        )}
        <div className="actions">
          <button type="button" className="btn" onClick={props.onClose}>Cancel</button>
          <button className="btn danger" disabled={!ready}>{props.action}</button>
        </div>
      </form>
    </Dialog>
  )
}

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode; prefix?: string }
export function Field({ label, hint, prefix, ...input }: FieldProps) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className={prefix ? 'input prefixed' : 'input'}>
        {prefix && <span aria-hidden="true">{prefix}</span>}
        <input id={id} aria-describedby={hint ? `${id}-h` : undefined} {...input} />
      </div>
      {hint && <p className="hint" id={`${id}-h`}>{hint}</p>}
    </div>
  )
}

export function Select<T extends string>(props: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; hideLabel?: boolean }) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id} className={props.hideLabel ? 'sr-only' : undefined}>{props.label}</label>
      <select id={id} value={props.value} onChange={(e) => props.onChange(e.target.value as T)}>
        {props.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  )
}

export function Segmented<T extends string>(props: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="segmented" role="group" aria-label={props.label}>
      {props.options.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={props.value === v} onClick={() => props.onChange(v)}>{l}</button>
      ))}
    </div>
  )
}

export const FormError = ({ children }: { children: ReactNode }) =>
  children ? <p className="form-error" role="alert">{children}</p> : null

export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const w = max > 0 ? Math.min(100, (value / max) * 100) : 0
  return (
    <div className="meter" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(w)}>
      <span style={{ transform: `scaleX(${w / 100})` }} />
    </div>
  )
}

export const Gain = ({ paise, children }: { paise: number; children: ReactNode }) => (
  <span className={paise > 0 ? 'gain' : paise < 0 ? 'loss' : undefined}>{children}</span>
)
