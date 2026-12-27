import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cycleIndex, cycleRange, nextSalary } from '../domain/cycle'
import { round2 } from '../domain/round'
import { changePart, itemAmount, netAt, nextReview, partOf, percentBase, reviewPart, salaryAt, stopItem, usesGrade } from '../domain/salary'
import { summarize } from '../domain/summary'
import { useFormat, useSalaryFormat } from '../lib/format'
import { useStore } from '../store'
import { RaiseFields, ReviewField, SalaryFooter, StartField, typedValue, type Typed } from './SalaryFields'
import { Money, Sheet } from './ui'

/** Raises one part of the salary from a chosen month, and says whether it changes regularly. A null name is the basic salary. */
export default function PartSheet({ name, onClose }: { name: string | null; onClose: () => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const how = useSalaryFormat()
  const state = useStore()
  const { salaries, today, settings: { payday }, setSalaries, showToast } = state
  const now = cycleIndex(today, payday)
  const next = nextSalary(today, payday).cycle
  const old = partOf(salaryAt(salaries, next), name)!
  const [review, setReview] = useState(old.review)
  // An expected change that is close is the likely reason for opening this.
  const [from, setFrom] = useState(old.review && nextReview(old.review, next) === next + 1 ? next + 1 : next)
  const [typed, setTyped] = useState<Typed>({ by: 'raise', text: '' })
  const [showProblem, setShowProblem] = useState(false)

  const title = name ?? t('salary.basic')
  const before = partOf(salaryAt(salaries, from), name)?.value ?? null
  const value = typedValue(typed, before)
  const changed = before !== null && value !== null && value !== before ? changePart(salaries, name, from, value) : salaries
  const net = netAt(changed, from)
  const salary = salaryAt(changed, from)!
  const base = percentBase(old, salary, from)

  function save(close: () => void) {
    if (value === null || before === null) return setShowProblem(true)
    const list = review === old.review ? changed : reviewPart(changed, name, review)
    if (list !== salaries) {
      setSalaries(list)
      showToast({ text: t('toast.saved', { name: title }), undo: () => setSalaries(salaries) })
    }
    close()
  }

  function stop(close: () => void) {
    if (name === null) return
    setSalaries(stopItem(salaries, from, name))
    showToast({ text: t('salary.stopped', { name }), undo: () => setSalaries(salaries) })
    close()
  }

  return (
    <Sheet title={title} onClose={onClose}>
      {(close) => (
        <form noValidate className="space-y-6 [&_.chip]:bg-sunk [&_.chip[aria-pressed=true]]:bg-main"
          onSubmit={(e) => { e.preventDefault(); save(close) }}>
          {how(old, from) && <p className="px-1 text-muted">{how({ ...old, value: before ?? 0 }, from)}</p>}
          <RaiseFields typed={typed} before={before} onChange={setTyped}
            raiseLabel={t(old.kind === 'percent' ? 'salary.raisePercent' : 'salary.raise')} valueLabel={t(`salary.newValue.${old.kind}`)} />
          {old.of === 'grade' && (
            <dl className="rounded-2xl bg-sunk px-4 py-2 [&>div]:flex [&>div]:justify-between [&>div]:gap-3 [&>div]:py-1.5">
              <div><dt className="text-muted">{t('salary.grade')}</dt><dd><Money value={base.from} /></dd></div>
              {base.plus > 0 && <div><dt className="text-muted">{old.plus}</dt><dd><Money value={base.plus} /></dd></div>}
              <div className="border-t border-line font-semibold">
                <dt>{t('salary.percentOfTotal', { n: f.num(value ?? 0) })}</dt>
                <dd><Money value={Math.abs(itemAmount({ ...old, value: value ?? 0 }, salary, from))} /></dd>
              </div>
            </dl>
          )}
          {name === null && usesGrade(salary.items) && <p className="px-1 text-sm text-muted">{t('salary.raiseHint')}</p>}
          <StartField suggested={[next, next + 1]} value={from} onChange={setFrom} />
          <ReviewField value={review} from={from} onChange={setReview} />
          {name !== null && before !== null && (
            <button type="button" className="btn w-full text-warn" onClick={() => stop(close)}>{t('salary.stop', { month: f.month(cycleRange(from, payday).start) })}</button>
          )}
          <SalaryFooter net={net} change={round2(net - netAt(salaries, from))} free={summarize({ ...state, salaries: changed }, Math.max(from, now), today).freeMoney}
            problem={showProblem && (value === null || before === null) && t('settings.invalid')} />
        </form>
      )}
    </Sheet>
  )
}
