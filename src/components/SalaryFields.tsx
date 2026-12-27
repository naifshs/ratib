import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cycleIndex, cycleRange } from '../domain/cycle'
import { round2 } from '../domain/round'
import { nextJanuary, nextReview, type Review } from '../domain/salary'
import { LEVELS, nearest, RANKS, stepPay, STEPS, type Position } from '../domain/scale'
import { useFormat } from '../lib/format'
import { parseAmount } from '../lib/number'
import { useStore } from '../store'
import { Money, Segments } from './ui'

const YEARS = [1, 2, 3, 4]

export const TextField = ({ label, value, onChange, numeric = true }: {
  label: string; value: string; onChange: (v: string) => void; numeric?: boolean
}) => (
  <label className="block min-w-0 flex-1">
    <span className="mb-2 block px-1 text-sm text-muted">{label}</span>
    <input className="field" inputMode={numeric ? 'decimal' : undefined} value={value} onChange={(e) => onChange(e.target.value)} />
  </label>
)

function MonthField({ label, cycle, onChange }: { label: string; cycle: number; onChange: (cycle: number) => void }) {
  const payday = useStore((s) => s.settings.payday)
  return (
    <label className="mt-3 block">
      <span className="mb-2 block px-1 text-sm text-muted">{label}</span>
      <input type="month" className="field" value={cycleRange(cycle, payday).start.slice(0, 7)} onChange={(e) => {
        const [y, m] = e.target.value.split('-').map(Number)
        if (y && m && y > 2000 && y < 2100) onChange(y * 12 + m)
      }} />
    </label>
  )
}

/** The first salary something counts from: a suggested month, or any other. */
export function StartField({ suggested, value, onChange }: { suggested: number[]; value: number; onChange: (cycle: number) => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const payday = useStore((s) => s.settings.payday)
  const [other, setOther] = useState(false)
  return (
    <div role="group" aria-label={t('salary.starts')}>
      <p className="mb-2 px-1 text-sm text-muted">{t('salary.starts')}</p>
      <div className="flex flex-wrap gap-2">
        {[...new Set(suggested)].sort((a, b) => a - b).map((c) => (
          <button key={c} type="button" className="chip" aria-pressed={!other && c === value} onClick={() => { onChange(c); setOther(false) }}>
            {t('salary.month', { month: f.month(cycleRange(c, payday).start) })}
          </button>
        ))}
        <button type="button" className="chip" aria-pressed={other} onClick={() => setOther(true)}>{t('salary.otherMonth')}</button>
      </div>
      {other && <MonthField label={t('salary.monthLabel')} cycle={value} onChange={onChange} />}
    </div>
  )
}

/** Fixed, or variable every so many years. `from` is where counting starts until the user picks the next change. */
export function ReviewField({ value, from, onChange }: { value: Review | null; from: number; onChange: (r: Review | null) => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const { today, settings: { payday } } = useStore()
  const [picked, setPicked] = useState(value !== null)
  const [other, setOther] = useState(value !== null && !YEARS.includes(value.everyYears))
  const [typed, setTyped] = useState(() => (other ? String(value?.everyYears) : ''))
  const every = (everyYears: number) => onChange({ everyYears, next: picked && value ? value.next : from + everyYears * 12 })
  return (
    <div>
      <p className="mb-2 px-1 text-sm text-muted">{t('salary.review')}</p>
      <Segments label={t('salary.review')} value={value ? 'variable' : 'fixed'} options={[['fixed', t('salary.fixed')], ['variable', t('salary.variable')]]}
        onChange={(v) => { if (v === 'fixed') onChange(null); else if (!value) every(1) }} />
      {value && (
        <>
          <div role="group" aria-label={t('salary.howOften')} className="mt-3">
            <p className="mb-2 px-1 text-sm text-muted">{t('salary.howOften')}</p>
            <div className="flex flex-wrap gap-2">
              {YEARS.map((y) => (
                <button key={y} type="button" className="chip" aria-pressed={!other && value.everyYears === y} onClick={() => { setOther(false); every(y) }}>
                  {t('salary.years', { count: y, n: f.num(y) })}
                </button>
              ))}
              <button type="button" className="chip" aria-pressed={other} onClick={() => setOther(true)}>{t('salary.otherYears')}</button>
            </div>
            {other && (
              <div className="mt-3">
                <TextField label={t('salary.yearCount')} value={typed} onChange={(text) => {
                  setTyped(text)
                  const y = parseAmount(text)
                  if (y && Number.isInteger(y) && y <= 40) every(y)
                }} />
              </div>
            )}
          </div>
          <MonthField label={t('salary.reviewNext')} cycle={nextReview(value, cycleIndex(today, payday))}
            onChange={(next) => { setPicked(true); onChange({ ...value, next }) }} />
        </>
      )}
    </div>
  )
}

/** The place on the pay scale. A new rank starts at its nearest step that does not pay less than now. */
export function ScaleFields({ position, nearestTo, onChange }: {
  position: Position; nearestTo: { position?: Position | null; basic: number }; onChange: (p: Position) => void
}) {
  const { t } = useTranslation()
  const f = useFormat()
  const { rank, level, step } = position
  const option = (on: boolean) => `min-h-11 rounded-xl ${on ? 'bg-main font-semibold text-on-main' : 'bg-sunk'}`
  return (
    <div className="space-y-4">
      <div role="group" aria-label={t('salary.rankLabel')} className="flex flex-wrap gap-2">
        {RANKS.map((r) => (
          <button key={r} type="button" className="chip" aria-pressed={r === rank}
            onClick={() => { if (r !== rank) onChange(r === nearestTo.position?.rank ? nearestTo.position : nearest(r, nearestTo.basic)) }}>{t(`salary.rank.${r}`)}</button>
        ))}
      </div>
      <div role="group" aria-label={t('salary.level')}>
        <p className="mb-2 px-1 text-sm text-muted">{t('salary.level')}</p>
        <div className="grid grid-cols-7 gap-1.5">
          {LEVELS.map((l) => (
            <button key={l} type="button" aria-label={t('salary.levelN', { n: f.num(l) })} aria-pressed={l === level} className={option(l === level)}
              onClick={() => { if (l !== level) onChange({ rank, level: l, step: 1 }) }}>{f.num(l)}</button>
          ))}
        </div>
      </div>
      <div role="group" aria-label={t('salary.step')}>
        <p className="mb-2 px-1 text-sm text-muted">{t('salary.stepBasic')}</p>
        <div className="grid grid-cols-4 gap-1.5">
          {STEPS.map((s) => (
            <button key={s} type="button" aria-pressed={s === step} className={`${option(s === step)} py-2`} onClick={() => onChange({ rank, level, step: s })}>
              <span className="block text-xs">{t('salary.stepN', { n: f.num(s) })}</span>
              <span className="block tabular-nums">{f.num(stepPay({ rank, level, step: s }))}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Whether the scale's annual increment is added by itself, and with which salary next */
export function IncrementField({ value, from, onChange }: { value: Review | null; from: number; onChange: (r: Review | null) => void }) {
  const { t } = useTranslation()
  return (
    <div>
      <p className="mb-2 px-1 text-sm text-muted">{t('salary.reason.increment')}</p>
      <Segments label={t('salary.reason.increment')} value={value ? 'auto' : 'off'} options={[['auto', t('salary.auto')], ['off', t('salary.off')]]}
        onChange={(v) => { if (v === 'off') onChange(null); else if (!value) onChange({ everyYears: 1, next: nextJanuary(from) }) }} />
      {value && <MonthField label={t('salary.nextIncrement')} cycle={nextReview(value, from + 1)} onChange={(next) => onChange({ everyYears: 1, next })} />}
    </div>
  )
}

/** A new value, typed either as itself or as what is added to the old one */
export interface Typed {
  by: 'raise' | 'value'
  text: string
}
export function typedValue({ by, text }: Typed, before: number | null): number | null {
  if (by === 'value') return parseAmount(text)
  const raise = parseAmount(text || '0')
  return raise === null ? null : round2((before ?? 0) + raise)
}
export function RaiseFields({ typed, before, onChange, raiseLabel, valueLabel }: {
  typed: Typed; before: number | null; onChange: (t: Typed) => void; raiseLabel: string; valueLabel: string
}) {
  const value = typedValue(typed, before)
  const raise = before !== null && value !== null && value > before ? String(round2(value - before)) : ''
  return (
    <div className="flex gap-3">
      {before !== null && <TextField label={raiseLabel} value={typed.by === 'raise' ? typed.text : raise} onChange={(text) => onChange({ by: 'raise', text })} />}
      <TextField label={valueLabel} value={typed.by === 'value' ? typed.text : String(value ?? '')} onChange={(text) => onChange({ by: 'value', text })} />
    </div>
  )
}

/** What the change does, always in sight above the save button */
export function SalaryFooter({ net, change, free, problem }: { net: number; change: number | null; free: number; problem: string | false }) {
  const { t } = useTranslation()
  const f = useFormat()
  return (
    <div className="sticky bottom-0 -mx-5 border-t border-line bg-card px-5 pt-3 pb-1">
      <div className="flex items-baseline justify-between gap-3" aria-live="polite">
        <span className="text-muted">{t('salary.net')}</span>
        <Money value={net} className="text-xl font-bold" />
      </div>
      <p className="mb-3 flex justify-between gap-3 text-sm text-muted">
        <span>{t('spending.freeAfter', { amount: f.money(free) })}</span>
        {!!change && (
          <span className={change > 0 ? 'text-main' : 'text-warn'}>{t(change > 0 ? 'forecast.up' : 'forecast.down', { amount: f.money(Math.abs(change)) })}</span>
        )}
      </p>
      {problem && <p role="alert" className="mb-3 text-warn">{problem}</p>}
      <button className="btn-main w-full">{t('save')}</button>
    </div>
  )
}
