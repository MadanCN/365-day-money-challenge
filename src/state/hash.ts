import { useState } from 'react'

const params = () => new URLSearchParams(window.location.hash.split('?')[1] ?? '')

/** A view setting kept in the address, so a refresh, a bookmark or the back button restores it. */
export function useHashParam<T extends string>(name: string, allowed: readonly T[], fallback: T) {
  const [value, set] = useState<T>(() => {
    const v = params().get(name) as T
    return allowed.includes(v) ? v : fallback
  })
  const update = (next: T) => {
    set(next)
    const p = params()
    if (next === fallback) p.delete(name)
    else p.set(name, next)
    const page = window.location.hash.slice(1).split('?')[0] || 'challenge'
    history.replaceState(null, '', `#${page}${p.size ? `?${p}` : ''}`)
  }
  return [value, update] as const
}
