import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cycleIndex, cycleRange, nextSalary } from '../domain/cycle'
import { round2 } from '../domain/round'
import {
  gradeOf, ITEM_KINDS, itemAmount, netSalary, REASONS, salaryAt, salaryBefore, usesGrade, type Review, type Salary, type SalaryItem,
} from '../domain/salary'
import { summarize } from '../domain/summary'
import { useFormat, useSalaryFormat } from '../lib/format'
import { parseAmount } from '../lib/number'
import { useStore } from '../store'
import { RaiseFields, ReviewField, SalaryFooter, StartField, TextField, typedValue, type Typed } from './SalaryFields'
import { Money, Segments, Sheet } from './ui'

/** An item while it is being typed */
type Draft = Omit<SalaryItem, 'value'> & { value: string }

/** An allowance that others can count from: a named percentage, such as working hours */
const canAdd = (x: Draft) => x.kind === 'percent' && !x.deduction && !x.plus && !!x.name.trim()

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
  const start = old ?? salaryAt(salaries, suggested[0]!)

  const [from, setFrom] = useState(old?.fromCycle ?? suggested[0]!)
  const [reason, setReason] = useState<Salary['reason']>(old?.reason ?? (start ? 'increment' : 'first'))
  const [typed, setTyped] = useState<Typed>({ by: 'value', text: String(start?.basic || '') })
  // null: the level stays as it was, or starts at the new basic salary after a promotion
  const [typedGrade, setTypedGrade] = useState(old?.grade ? String(old.grade) : null)
  const [review, setReview] = useState<Review | null>(start?.review ?? null)
  const [items, setItems] = useState<Draft[]>(() => (start?.items ?? []).map((i) => ({ ...i, value: String(i.value) })))
  const [editing, setEditing] = useState<number | null>(null)
  const [showMissing, setShowMissing] = useState(false)

  const month = (cycle: number) => f.month(cycleRange(cycle, payday).start)
  const before = salaryBefore(salaries.filter((s) => s !== old), from)
  const basic = typedValue(typed, before?.basic ?? null)

  const withGrade = usesGrade(items)
  const grade = typedGrade !== null ? parseAmount(typedGrade) : before && reason !== 'promotion' ? gradeOf(before) : basic

  const used = items.filter((i) => i.name.trim() || i.value.trim())
  const salary: Salary = {
    fromCycle: from, reason, basic: basic ?? 0, grade: withGrade ? grade : start?.grade ?? null, review,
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
  const change1 = (index: number, change: Partial<Draft>) => setItems(items.map((x, i) => (i === index ? { ...x, ...change } : x)))

  /** Percentages that add this allowance follow its new name. */
  const rename = (index: number, name: string) => setItems(items.map((x, i) =>
    i === index ? { ...x, name } : x.plus && x.plus === items[index]!.name.trim() ? { ...x, plus: name.trim() || undefined } : x))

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
            <RaiseFields typed={typed} before={before?.basic ?? null} onChange={setTyped} raiseLabel={t('salary.raise')} valueLabel={t('salary.basic')} />
            {withGrade && (
              <div>
                <TextField label={t('salary.grade')} value={typedGrade ?? String(grade ?? '')} onChange={setTypedGrade} />
                <p className="mt-2 px-1 text-sm text-muted">{t('salary.gradeHint')}</p>
              </div>
            )}
            <ReviewField value={review} from={from} onChange={setReview} />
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
                        <TextField label={t('salary.itemName')} value={item.name} numeric={false} onChange={(name) => rename(i, name)} />
                        <Segments label={t('salary.type')} value={item.deduction ? 'deduction' : 'allowance'}
                          options={[['allowance', t('salary.allowance')], ['deduction', t('salary.deduction')]]}
                          onChange={(v) => change1(i, { deduction: v === 'deduction' })} />
                        <Segments label={t('salary.how')} value={item.kind} options={ITEM_KINDS.map((k) => [k, t(`salary.kind.${k}`)])}
                          onChange={(kind) => change1(i, { kind })} />
                        <TextField label={t(`salary.value.${item.kind}`)} value={item.value} onChange={(v) => change1(i, { value: v })} />
                        {item.kind === 'percent' && (
                          <div>
                            <p className="mb-2 px-1 text-sm text-muted">{t('salary.countsFrom')}</p>
                            <Segments label={t('salary.countsFrom')} value={item.of ?? 'basic'} options={[['basic', t('salary.basic')], ['grade', t('salary.grade')]]}
                              onChange={(v) => change1(i, v === 'grade' ? { of: v } : { of: undefined, plus: undefined })} />
                          </div>
                        )}
                        {item.kind === 'percent' && item.of === 'grade' && items.some((x, n) => n !== i && canAdd(x)) && (
                          <div role="group" aria-label={t('salary.plus')}>
                            <p className="mb-2 px-1 text-sm text-muted">{t('salary.plus')}</p>
                            <div className="flex flex-wrap gap-2">
                              <button type="button" className="chip" aria-pressed={!item.plus} onClick={() => change1(i, { plus: undefined })}>{t('salary.plusNone')}</button>
                              {items.filter((x, n) => n !== i && canAdd(x)).map((x) => (
                                <button key={x.name} type="button" className="chip" aria-pressed={item.plus === x.name.trim()}
                                  onClick={() => change1(i, { plus: x.name.trim() })}>{x.name}</button>
                              ))}
                            </div>
                          </div>
                        )}
                        <ReviewField value={item.review} from={from} onChange={(r) => change1(i, { review: r })} />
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
