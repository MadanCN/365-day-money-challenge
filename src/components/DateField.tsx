import type { ReactNode } from 'react'
import { isIsoDate, writtenDate } from '../lib/dates'
import { Field } from './ui'

/**
 * The browser's own date field, with the date written out underneath. Browsers show the numbers in
 * their own order (12/30 or 30/12), so the words are what settle which day it is.
 */
export function DateField({ hint, value, onChange, ...props }: {
  label: string; value: string; min?: string; max?: string; onChange: (iso: string) => void; hint?: ReactNode
}) {
  return <Field type="date" value={value} {...props} onChange={(e) => onChange(e.target.value)} hint={hint ?? (isIsoDate(value) ? writtenDate(value) : 'Choose a date')} />
}
