import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cycleIndex, nextSalary } from '../domain/cycle'
import { round2 } from '../domain/round'
import { changePart, netAt, nextReview, partOf, reviewPart, salaryAt } from '../domain/salary'
import { summarize } from '../domain/summary'
import { useSalaryFormat } from '../lib/format'
import { useStore } from '../store'
import { RaiseFields, ReviewField, SalaryFooter, StartField, typedValue, type Typed } from './SalaryFields'
import { Sheet } from './ui'

/** Raises one part of the salary from a chosen month, and says whether it changes regularly. A null name is the basic salary. */
export default function PartSheet({ name, onClose }: { name: string | null; onClose: () => void }) {
  const { t } = useTranslation()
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

  function save(close: () => void) {
    if (value === null || before === null) return setShowProblem(true)
    const list = review === old.review ? changed : reviewPart(changed, name, review)
    if (list !== salaries) {
      setSalaries(list)
      showToast({ text: t('toast.saved', { name: title }), undo: () => setSalaries(salaries) })
    }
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
          <StartField suggested={[next, next + 1]} value={from} onChange={setFrom} />
          <ReviewField value={review} from={from} onChange={setReview} />
          <SalaryFooter net={net} change={round2(net - netAt(salaries, from))} free={summarize({ ...state, salaries: changed }, Math.max(from, now), today).freeMoney}
            problem={showProblem && (value === null || before === null) && t('settings.invalid')} />
        </form>
      )}
    </Sheet>
  )
}
