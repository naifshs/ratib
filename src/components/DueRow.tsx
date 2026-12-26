import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { DueItem } from '../domain/cycle'
import { useFormat } from '../lib/format'
import { useStore } from '../store'

export default function DueRow({ item, onOpen }: { item: DueItem; onOpen: () => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const { pay, unpay } = useStore()
  const { commitment: c, payment, paid, autoPaid, overdue } = item
  const toggle = () =>
    payment ? unpay([payment.id]) : pay([{ commitmentId: c.id, cycleIndex: item.cycle, actualAmount: c.amount }])

  return (
    <li className="flex items-center">
      <button
        onClick={() => void toggle()} disabled={autoPaid} aria-pressed={paid}
        aria-label={t(paid ? 'item.undo' : 'item.pay', { name: c.name })}
        className="grid size-14 shrink-0 place-items-center"
      >
        <span className={`grid size-7 place-items-center rounded-full border-2 transition-colors ${
          paid ? 'border-teal bg-teal text-white' : overdue ? 'border-warn' : 'border-muted'}`}>
          {paid && <Check size={16} strokeWidth={3} aria-hidden />}
        </span>
      </button>
      <button onClick={onOpen} aria-label={t('item.details', { name: c.name })}
        className="flex min-h-14 min-w-0 flex-1 items-center justify-between gap-3 py-2 pe-4 text-start">
        <span className="min-w-0">
          <span className="block truncate font-semibold">{c.name}</span>
          <span className={`block truncate text-sm ${overdue ? 'text-warn' : 'text-muted'}`}>
            {overdue && `${t('item.overdue')} · `}
            {t('item.due', { date: f.date(item.dueDate) })}
            {c.autoDebit && ` · ${t('item.auto')}`}
          </span>
        </span>
        <span className={`shrink-0 font-semibold ${paid ? 'text-muted' : ''}`}>{f.money(item.amount)}</span>
      </button>
    </li>
  )
}
