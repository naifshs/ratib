import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cycleIndex, cycleRange, nextSalary } from '../domain/cycle'
import { round2 } from '../domain/round'
import {
  gradeOf, isScarcity, itemAmount, netSalary, newScarcity, nextJanuary, onScale, REASONS, salaryAt, salaryBefore, usesGrade, type Review, type Salary,
} from '../domain/salary'
import { nearest, type Position } from '../domain/scale'
import { summarize } from '../domain/summary'
import { useFormat, useSalaryFormat } from '../lib/format'
import { parseAmount } from '../lib/number'
import { useStore } from '../store'
import ItemFields, { type Draft } from './ItemFields'
import { IncrementField, RaiseFields, ReviewField, SalaryFooter, ScaleFields, StartField, TextField, typedValue, type Typed } from './SalaryFields'
import { Money, Segments, Sheet } from './ui'

/** Records a new salary from a chosen month onward, or corrects a recorded one. */
export default function SalarySheet({ salary: old, onClose }: { salary: Salary | null; onClose: () => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const how = useSalaryFormat()
  const state = useStore()
  const { salaries, today, settings: { payday }, setSalaries, showToast } = state
  const now = cycleIndex(today, payday)
  const next = nextSalary(today, payday).cycle
  const taken = (cycle: number) => salaries.some((s) => s !== old && s.fromCycle === cycle)
  // The first salary counts from this cycle, and an update from the next salary that has none yet.
  const [suggested] = useState(() => Array.from({ length: salaries.length + 2 }, (_, i) => (salaries.length ? next : now) + i)
    .filter((c) => !salaries.some((s) => s.fromCycle === c)).slice(0, 2))
  const [from, setFrom] = useState(old?.fromCycle ?? suggested[0]!)
  // The fields show the salary of the chosen month until they are changed.
  const start = old ?? salaryAt(salaries, from)
  const [reason, setReason] = useState<Salary['reason']>(old?.reason ?? (start ? 'increment' : 'first'))
  const [typedBasic, setTyped] = useState<Typed | null>(null)
  const typed: Typed = typedBasic ?? { by: 'value', text: String(start?.basic || '') }
  // null: the level stays as it was, or starts at the new basic salary after a promotion
  const [typedGrade, setTypedGrade] = useState(old?.grade ? String(old.grade) : null)
  const [scaled = !!start?.position, setScaled] = useState<boolean>()
  const [picked, setPicked] = useState<Position | null>(old?.position ?? null)
  const [review = start?.review ?? null, setReview] = useState<Review | null>()
  const [items = (start?.items ?? []).map((i): Draft => ({ ...i, value: String(i.value) })), setItems] = useState<Draft[]>()
  const [editing, setEditing] = useState<number | null>(null)
  const [showMissing, setShowMissing] = useState(false)

  const month = (cycle: number) => f.month(cycleRange(cycle, payday).start)
  const before = salaryBefore(salaries.filter((s) => s !== old), from)
  // On the scale the place sets the basic salary: the picked one, or the one expected in that month.
  const expected = salaryAt(salaries.filter((s) => s !== old && s.fromCycle < from), from) ?? start
  const place = expected?.position ?? nearest('specialist', expected?.basic ?? 0)
  const position = scaled ? picked ?? place : null
  const basic = position ? onScale(position).basic : typedValue(typed, before?.basic ?? null)

  const withGrade = usesGrade(items)
  const grade = position ? onScale(position).grade : typedGrade !== null ? parseAmount(typedGrade) : before && reason !== 'promotion' ? gradeOf(before) : basic

  const used = items.filter((i) => i.name.trim() || i.value.trim())
  const salary: Salary = {
    fromCycle: from, reason, basic: basic ?? 0, grade: withGrade || position ? grade : start?.grade ?? null, position, review,
    items: used.map((i) => ({ ...i, name: i.name.trim(), value: parseAmount(i.value) ?? 0 })),
  }
  const net = netSalary(salary, from)
  const change = before && round2(net - netSalary(before, from))
  const others = salaries.filter((s) => s !== old && s.fromCycle !== from)
  const later = others.filter((s) => s.fromCycle > from).sort((a, b) => a.fromCycle - b.fromCycle)[0]
  const free = summarize({ ...state, salaries: [...others, salary] }, Math.max(from, now), today).freeMoney
  const missing = [
    !basic && t('salary.basic'),
    withGrade && !!basic && !grade && t('salary.grade'),
    ...used.map((i) => (!i.name.trim() ? t('salary.itemName') : parseAmount(i.value) === null && i.name)),
  ].filter(Boolean)

  const names = salary.items.map((i) => i.name)
  const twice = names.find((n, i) => n && names.indexOf(n) !== i)

  function save(close: () => void) {
    if (missing.length || twice || taken(from)) return setShowMissing(true)
    setSalaries([...others, salary])
    showToast({ text: t('salary.saved', { month: month(from) }), undo: () => setSalaries(salaries) })
    close()
  }
  function remove(close: () => void) {
    if (!old) return
    setSalaries(salaries.filter((s) => s !== old))
    showToast({ text: t('salary.removed', { month: month(old.fromCycle) }), undo: () => setSalaries(salaries) })
    close()
  }
  /** Percentages that add this allowance follow its new name. */
  const change1 = (index: number, change: Partial<Draft>) => setItems(items.map((x, i) =>
    i === index ? { ...x, ...change }
      : change.name !== undefined && x.plus && x.plus === items[index]!.name.trim() ? { ...x, plus: change.name.trim() || undefined } : x))

  return (
    <Sheet tall title={old ? t('salary.edit', { month: month(old.fromCycle) }) : t(start ? 'salary.update' : 'salary.add')} onClose={onClose}>
      {(close) => (
        <form noValidate className="space-y-6 [&_.chip]:bg-sunk [&_.chip[aria-pressed=true]]:bg-main"
          onSubmit={(e) => { e.preventDefault(); save(close) }}>
          <div>
            <StartField suggested={[...(old ? [old.fromCycle] : []), ...suggested]} value={from} onChange={setFrom} />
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
            <Segments label={t('salary.basicFrom')} value={scaled ? 'scale' : 'typed'} options={[['scale', t('salary.fromScale')], ['typed', t('salary.typedBasic')]]}
              onChange={(v) => {
                setScaled(v === 'scale')
                if (v === 'typed') setTyped({ by: 'value', text: String(basic || '') })
                else if (!review) setReview({ everyYears: 1, next: nextJanuary(from) })
              }} />
            {position ? (
              <>
                <ScaleFields position={position} nearestTo={{ position: place, basic: expected?.basic ?? 0 }} onChange={(p) => {
                  setPicked(p)
                  setItems(items.map((i) => (isScarcity(i) ? { ...i, value: String(newScarcity(parseAmount(i.value) ?? 0, position.rank, p.rank)) } : i)))
                }} />
                <IncrementField value={review} from={from} onChange={setReview} />
              </>
            ) : (
              <>
                <RaiseFields typed={typed} before={before?.basic ?? null} onChange={setTyped} raiseLabel={t('salary.raise')} valueLabel={t('salary.basic')} />
                {withGrade && (
                  <div>
                    <TextField label={t('salary.grade')} value={typedGrade ?? String(grade ?? '')} onChange={setTypedGrade} />
                    <p className="mt-2 px-1 text-sm text-muted">{t('salary.gradeHint')}</p>
                  </div>
                )}
                <ReviewField value={review} from={from} onChange={setReview} />
              </>
            )}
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
                      <Money value={itemAmount({ ...item, value }, salary, from)} className={item.deduction ? 'text-warn' : ''} />
                      <ChevronDown size={18} className={`text-muted ${editing === i ? 'rotate-180' : ''}`} aria-hidden />
                    </button>
                    {editing === i && (
                      <div className="space-y-4 pt-1 pb-5">
                        <ItemFields item={item} others={items.filter((_, x) => x !== i)} from={from} onChange={(change) => change1(i, change)} />
                        <button type="button" className="btn w-full text-warn"
                          onClick={() => { setItems(items.filter((_, x) => x !== i).map((x) => (x.plus === item.name ? { ...x, plus: undefined } : x))); setEditing(null) }}>{t('salary.removeItem')}</button>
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

          <SalaryFooter net={net} change={change} free={free}
            problem={showMissing && (missing.length > 0 ? t('form.missing', { fields: missing.join(t('comma')) }) : !!twice && t('salary.sameName', { name: twice }))} />
        </form>
      )}
    </Sheet>
  )
}
