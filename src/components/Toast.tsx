import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'

interface ToastMsg { text: string; tone?: 'ok' | 'error'; undo?: () => void }
const Ctx = createContext<(t: ToastMsg) => void>(() => {})
export const useToast = () => useContext(Ctx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<(ToastMsg & { id: number }) | null>(null)
  const timer = useRef(0)
  const id = useRef(0)
  const push = useCallback((t: ToastMsg) => {
    clearTimeout(timer.current)
    setMsg({ ...t, id: ++id.current })
    timer.current = window.setTimeout(() => setMsg(null), t.tone === 'error' ? 10_000 : 7000)
  }, [])
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {msg && (
          <div key={msg.id} className={`toast ${msg.tone ?? 'ok'}`}>
            <span>{msg.text}</span>
            {msg.undo && (
              <button className="link" onClick={() => { msg.undo!(); setMsg(null) }}>Undo</button>
            )}
            <button className="link quiet" onClick={() => setMsg(null)}>Dismiss</button>
          </div>
        )}
      </div>
    </Ctx.Provider>
  )
}
