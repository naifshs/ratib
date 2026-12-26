import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cycleIndex, cycleRange, nextSalary } from '../domain/cycle'
import { round2 } from '../domain/round'
import {
  ITEM_KINDS, itemAmount, netSalary, nextReview, REASONS, salaryAt, salaryBefore, type Review, type Salary, type SalaryItem,
} from '../domain/salary'
import { summarize } from '../domain/summary'
import { useFormat, useSalaryFormat } from '../lib/format'
import { parseAmount } from '../lib/number'
import { useStore } from '../store'
import { Money, Segments, Sheet } from './ui'

/** An item while it is being typed */
type Draft = Omit<SalaryItem, 'value'> & { value: string }
const EVERY = ['0', '1', '4'] as const

/** Records a new salary from a chosen month onward, or corrects a recorded one. */
export default function SalarySheet({ salary: old, onClose }: { salary: Salary | null; onClose: () => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const how = useSalaryFormat()
  const state = useStore()
  const { salaries, today, settings: { payday }, saveSalary, deleteSalary, showToast } = state
  const now = cycleIndex(today, payday)
  const next = nextSalary(today, payday).cycle
  const taken = (cycle: number) => salaries.some((s) => s !== old && s.fromCycle === cycle)
  // The first salary counts from this cycle, and an update from the next salary that has none yet.
  const [suggested] = useState(() => Array.from({ length: salaries.length + 2 }, (_, i) => (salaries.length ? next : now) + i)
    .filter((c) => !salaries.some((s) => s.fromCycle === c)).slice(0, 2))
  const start = old ?? salaryAt(salaries, suggested[0]!)

  const [from, setFrom] = useState(old?.fromCycle ?? suggested[0]!)
  const [otherMonth, setOtherMonth] = useState(false)
  const [reason, setReason] = useState<Salary['reason']>(old?.reason ?? (start ? 'increment' : 'first'))
  const [basic, setBasic] = useState(String(start?.basic || ''))
  const [review, setReview] = useState<Review | null>(start?.review ?? null)
  const [items, setItems] = useState<Draft[]>(() => (start?.items ?? []).map((i) => ({ ...i, value: String(i.value) })))
  const [editing, setEditing] = useState<number | null>(null)
  const [showMissing, setShowMissing] = useState(false)

  const month = (cycle: number) => f.month(cycleRange(cycle, payday).start)
  const before = salaryBefore(salaries.filter((s) => s !== old), from)
  const [raise, setRaise] = useState(() => (before && start && start.basic > before.basic ? String(round2(start.basic - before.basic)) : ''))
  const typeBasic = (text: string) => {
    setBasic(text)
    const more = round2((parseAmount(text) ?? 0) - (before?.basic ?? 0))
    setRaise(more > 0 ? String(more) : '')
  }
  const typeRaise = (text: string) => {
    setRaise(text)
    const more = parseAmount(text || '0')
    if (before && more !== null) setBasic(String(round2(before.basic + more)))
  }

  const used = items.filter((i) => i.name.trim() || i.value.trim())
  const salary: Salary = {
    fromCycle: from, reason, basic: parseAmount(basic) ?? 0, review,
    items: used.map((i) => ({ ...i, name: i.name.trim(), value: parseAmount(i.value) ?? 0 })),
  }
  const net = netSalary(salary, from)
  const change = before && round2(net - netSalary(before, from))
  const others = salaries.filter((s) => s !== old && s.fromCycle !== from)
  const later = others.filter((s) => s.fromCycle > from).sort((a, b) => a.fromCycle - b.fromCycle)[0]
  const free = summarize({ ...state, salaries: [...others, salary] }, Math.max(from, now), today).freeMoney
  const missing = [
    !parseAmount(basic) && t('salary.basic'),
    ...used.map((i) => (!i.name.trim() ? t('salary.itemName') : parseAmount(i.value) === null && i.name)),
  ].filter(Boolean)

  function save(close: () => void) {
    if (missing.length || taken(from)) return setShowMissing(true)
    saveSalary(salary, old?.fromCycle)
    showToast({
      text: t('salary.saved', { month: month(from) }),
      undo: () => (old ? saveSalary(old, from) : deleteSalary(from)),
    })
    close()
  }
  function remove(close: () => void) {
    if (!old) return
    deleteSalary(old.fromCycle)
    showToast({ text: t('salary.removed', { month: month(old.fromCycle) }), undo: () => saveSalary(old) })
    close()
  }
  const change1 = (index: number, change: Partial<Draft>) => setItems(items.map((x, i) => (i === index ? { ...x, ...change } : x)))

  const field = (label: string, value: string, set: (v: string) => void, numeric = true) => (
    <label className="block min-w-0 flex-1">
      <span className="mb-2 block px-1 text-sm text-muted">{label}</span>
      <input className="field" inputMode={numeric ? 'decimal' : undefined} value={value} onChange={(e) => set(e.target.value)} />
    </label>
  )
  const monthField = (label: string, cycle: number, set: (cycle: number) => void) => (
    <label className="mt-3 block">
      <span className="mb-2 block px-1 text-sm text-muted">{label}</span>
      <input type="month" className="field" value={cycleRange(cycle, payday).start.slice(0, 7)} onChange={(e) => {
        const [y, m] = e.target.value.split('-').map(Number)
        if (y && m && y > 2000 && y < 2100) set(y * 12 + m)
      }} />
    </label>
  )
  const reviewField = (value: Review | null, set: (r: Review | null) => void) => (
    <div>
      <p className="mb-2 px-1 text-sm text-muted">{t('salary.review')}</p>
      <Segments label={t('salary.review')} value={String(value?.everyYears ?? 0)} options={EVERY.map((y) => [y, t(`salary.every${y}`)])}
        onChange={(y) => set(y === '0' ? null : { everyYears: Number(y), next: value?.next ?? from + Number(y) * 12 })} />
      {value && monthField(t('salary.reviewNext'), nextReview(value, now), (cycle) => set({ ...value, next: cycle }))}
    </div>
  )

  return (
    <Sheet tall title={old ? t('salary.edit', { month: month(old.fromCycle) }) : t(start ? 'salary.update' : 'salary.add')} onClose={onClose}>
      {(close) => (
        <form noValidate className="space-y-6 [&_.chip]:bg-sunk [&_.chip[aria-pressed=true]]:bg-main"
          onSubmit={(e) => { e.preventDefault(); save(close) }}>
          <div role="group" aria-label={t('salary.starts')}>
            <p className="mb-2 px-1 text-sm text-muted">{t('salary.starts')}</p>
            <div className="flex flex-wrap gap-2">
              {[...new Set([...(old ? [old.fromCycle] : []), ...suggested])].map((c) => (
                <button key={c} type="button" className="chip" aria-pressed={!otherMonth && c === from}
                  onClick={() => { setFrom(c); setOtherMonth(false) }}>{t('salary.month', { month: month(c) })}</button>
              ))}
              <button type="button" className="chip" aria-pressed={otherMonth} onClick={() => setOtherMonth(true)}>{t('salary.otherMonth')}</button>
            </div>
            {otherMonth && monthField(t('salary.monthLabel'), from, setFrom)}
            {taken(from) && <p role="alert" className="mt-2 px-1 text-sm text-warn">{t('salary.taken', { month: month(from) })}</p>}
            {later && !taken(from) && <p className="mt-2 px-1 text-sm text-muted">{t('salary.later', { month: month(later.fromCycle) })}</p>}
          </div>

          {reason !== 'first' && (
            <div role="group" aria-label={t('salary.why')}>
              <p className="mb-2 px-1 text-sm text-muted">{t('salary.why')}</p>
              <div className="flex flex-wrap gap-2">
                {REASONS.map((r) => (
                  <button key={r} type="button" className="chip" aria-pressed={r === reason} onClick={() => setReason(r)}>{t(`salary.reason.${r}`)}</button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-4">
            <div className="flex gap-3">
              {before && field(t('salary.raise'), raise, typeRaise)}
              {field(t('salary.basic'), basic, typeBasic)}
            </div>
            {reviewField(review, setReview)}
          </div>

          <div>
            <h3 className="px-1 font-semibold">{t('salary.items')}</h3>
            <ul className="mt-1">
              {items.map((item, i) => {
                const value = parseAmount(item.value) ?? 0
                return (
                  <li key={i} className="border-b border-line">
                    <button type="button" aria-expanded={editing === i} onClick={() => setEditing(editing === i ? null : i)}
                      className="flex min-h-14 w-full items-center gap-3 px-1 py-2 text-start">
                      <span className="min-w-0 flex-1">
                        <span className="block">{item.name || t('salary.newItem')}</span>
                        <span className="block text-sm text-muted">{how({ ...item, value }, from)}</span>
                      </span>
                      <Money value={itemAmount({ ...item, value }, salary.basic, from)} className={item.deduction ? 'text-warn' : ''} />
                      <ChevronDown size={18} className={`text-muted ${editing === i ? 'rotate-180' : ''}`} aria-hidden />
                    </button>
                    {editing === i && (
                      <div className="space-y-4 pt-1 pb-5">
                        {field(t('salary.itemName'), item.name, (name) => change1(i, { name }), false)}
                        <Segments label={t('salary.type')} value={item.deduction ? 'deduction' : 'allowance'}
                          options={[['allowance', t('salary.allowance')], ['deduction', t('salary.deduction')]]}
                          onChange={(v) => change1(i, { deduction: v === 'deduction' })} />
                        <Segments label={t('salary.how')} value={item.kind} options={ITEM_KINDS.map((k) => [k, t(`salary.kind.${k}`)])}
                          onChange={(kind) => change1(i, { kind })} />
                        {field(t(`salary.value.${item.kind}`), item.value, (v) => change1(i, { value: v }))}
                        {reviewField(item.review, (r) => change1(i, { review: r }))}
                        <button type="button" className="btn w-full text-warn"
                          onClick={() => { setItems(items.filter((_, x) => x !== i)); setEditing(null) }}>{t('salary.removeItem')}</button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
            <button type="button" className="btn-soft mt-3 w-full" onClick={() => {
              setItems([...items, { name: '', kind: 'fixed', value: '', deduction: false, review: null }])
              setEditing(items.length)
            }}>{t('salary.addItem')}</button>
          </div>

          {old && salaries.length > 1 && (
            <button type="button" className="btn w-full text-warn" onClick={() => remove(close)}>{t('salary.remove')}</button>
          )}

          <div className="sticky bottom-0 -mx-5 border-t border-line bg-card px-5 pt-3 pb-1">
            <div className="flex items-baseline justify-between gap-3" aria-live="polite">
              <span className="text-muted">{t('salary.newNet')}</span>
              <Money value={net} className="text-xl font-bold" />
            </div>
            <p className="mb-3 flex justify-between gap-3 text-sm text-muted">
              <span>{t('spending.freeAfter', { amount: f.money(free) })}</span>
              {!!change && (
                <span className={change > 0 ? 'text-main' : 'text-warn'}>{t(change > 0 ? 'forecast.up' : 'forecast.down', { amount: f.money(Math.abs(change)) })}</span>
              )}
            </p>
            {showMissing && missing.length > 0 && (
              <p role="alert" className="mb-3 text-warn">{t('form.missing', { fields: missing.join(t('comma')) })}</p>
            )}
            <button className="btn-main w-full">{t('save')}</button>
          </div>
        </form>
      )}
    </Sheet>
  )
}
