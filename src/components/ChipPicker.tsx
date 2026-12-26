import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { OptionKind } from '../domain/types'
import { useFormat } from '../lib/format'
import ListSheet, { type Choice } from './ListSheet'

/** The most likely values as chips, and the whole list one tap away. */
export default function ChipPicker({ label, hint, kind, choices, value, onChange, top = 4, none }: {
  label: string
  hint?: string
  kind: OptionKind
  choices: Choice[]
  value: string
  onChange: (v: string) => void
  top?: number
  /** text of the chip for "no value", if that is a choice */
  none?: string
}) {
  const { t } = useTranslation()
  const f = useFormat()
  const [open, setOpen] = useState(false)
  // The order must not change under the finger, so the first chips are the list's own.
  const first = choices.slice(0, top).map((c) => c.value)
  const chips = value && !first.includes(value) ? [value, ...first.slice(0, top - 1)] : first

  return (
    <div role="group" aria-label={label}>
      <p className="mb-2 px-1 text-sm text-muted">{label}</p>
      <div className="flex flex-wrap gap-2">
        {none !== undefined && (
          <button type="button" className="chip" aria-pressed={value === ''} onClick={() => onChange('')}>{none}</button>
        )}
        {chips.map((v) => (
          <button key={v} type="button" className="chip max-w-full" aria-pressed={v === value}
            onClick={() => onChange(v === value && none === undefined && kind !== 'category' && kind !== 'spendType' ? '' : v)}>
            <span className="truncate">{f.option(kind, v)}</span>
          </button>
        ))}
        <button type="button" className="min-h-11 px-3 text-[0.9375rem] font-semibold text-main" onClick={() => setOpen(true)}
          aria-label={`${label}: ${t('lists.open')}`}>
          {t(chips.length ? 'lists.open' : 'lists.choose')}
        </button>
      </div>
      {hint && <p className="mt-2 px-1 text-sm text-muted">{hint}</p>}
      {open && (
        <ListSheet kind={kind} choices={choices} value={value} onPick={onChange} onClose={() => setOpen(false)}
          onRenamed={(from, to) => { if (from === value) onChange(to) }} />
      )}
    </div>
  )
}
