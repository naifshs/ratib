import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cycleIndex, nextSalary } from '../domain/cycle'
import { round2 } from '../domain/round'
import { addItem, netAt, salaryAt } from '../domain/salary'
import { summarize } from '../domain/summary'
import { parseAmount } from '../lib/number'
import { useStore } from '../store'
import ItemFields, { type Draft } from './ItemFields'
import { SalaryFooter, StartField } from './SalaryFields'
import { Sheet } from './ui'

/** Adds one allowance or deduction from a chosen month onward. */
export default function ItemSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const state = useStore()
  const { salaries, today, settings: { payday }, setSalaries, showToast } = state
  const next = nextSalary(today, payday).cycle
  const [from, setFrom] = useState(next)
  const [item, setItem] = useState<Draft>({ name: '', kind: 'fixed', value: '', deduction: false, review: null })
  const [showProblem, setShowProblem] = useState(false)

  const name = item.name.trim()
  const value = parseAmount(item.value)
  const { items } = salaryAt(salaries, from)!
  const list = value ? addItem(salaries, from, { ...item, name, value }) : salaries
  const net = netAt(list, from)
  const missing = [!name && t('salary.itemName'), !value && t(`salary.value.${item.kind}`)].filter(Boolean)
  const problem = missing.length ? t('form.missing', { fields: missing.join(t('comma')) })
    : salaries.some((s) => s.fromCycle >= from && s.items.some((i) => i.name === name)) || items.some((i) => i.name === name) ? t('salary.itemExists', { name }) : false

  function save(close: () => void) {
    if (problem) return setShowProblem(true)
    setSalaries(list)
    showToast({ text: t('toast.saved', { name }), undo: () => setSalaries(salaries) })
    close()
  }

  return (
    <Sheet title={t('salary.addItem')} onClose={onClose}>
      {(close) => (
        <form noValidate className="space-y-5 [&_.chip]:bg-sunk [&_.chip[aria-pressed=true]]:bg-main" onSubmit={(e) => { e.preventDefault(); save(close) }}>
          <ItemFields item={item} others={items} from={from} onChange={(change) => setItem({ ...item, ...change })} />
          <StartField suggested={[next, next + 1]} value={from} onChange={setFrom} />
          <SalaryFooter net={net} change={round2(net - netAt(salaries, from))}
            free={summarize({ ...state, salaries: list }, Math.max(from, cycleIndex(today, payday)), today).freeMoney} problem={showProblem && problem} />
        </form>
      )}
    </Sheet>
  )
}
