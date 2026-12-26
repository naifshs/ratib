import { ChevronLeft, ChevronRight, MessageSquareText } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import BudgetSheet from '../components/BudgetSheet'
import { ExpenseSheet } from '../components/ExpenseForm'
import { Heading, Money } from '../components/ui'
import { cycleIndex, cycleRange } from '../domain/cycle'
import { round2, summarize, type BudgetLine } from '../domain/summary'
import type { DailyExpense } from '../domain/types'
import { PAST_CYCLES } from '../lib/api'
import { useFormat } from '../lib/format'
import { useStore } from '../store'

export default function Spending() {
  const { t } = useTranslation()
  const f = useFormat()
  const state = useStore()
  const { expenses, today, settings: { payday } } = state
  const now = cycleIndex(today, payday)
  const [back, setBack] = useState(0)
  const [expense, setExpense] = useState<DailyExpense | 'new' | null>(null)
  const [budget, setBudget] = useState<string | null>(null)
  const cycle = now - back
  // Budgets have no history, so an earlier cycle shows only what was spent.
  const { spent, budgets, others } = summarize(back ? { ...state, budgets: [] } : state, cycle, today)
  const left = budgets.reduce((x, b) => x + Math.max(0, b.left), 0)
  const list = expenses.filter((e) => cycleIndex(e.date, payday) === cycle)
  const days = [...new Set(list.map((e) => e.date))].sort().reverse()

  const step = (by: number, label: string, off: boolean, Icon: typeof ChevronLeft) => (
    <button type="button" aria-label={label} disabled={off} onClick={() => setBack(back + by)}
      className="grid size-11 place-items-center rounded-full text-main disabled:opacity-30">
      <Icon size={22} className="rtl:-scale-x-100" aria-hidden />
    </button>
  )

  return (
    <>
      <h1 className="mb-4 px-1 text-2xl font-bold">{t('spending.title')}</h1>
      <section className="card p-5">
        <div className="-mx-2 flex items-center justify-between">
          {step(1, t('spending.previous'), back === PAST_CYCLES, ChevronLeft)}
          <span className="text-muted">{t('home.cycle', { month: f.month(cycleRange(cycle, payday).start) })}</span>
          {step(-1, t('spending.next'), back === 0, ChevronRight)}
        </div>
        <p className="mt-3 text-center text-sm text-muted">{t('spending.spent')}</p>
        <p className="text-center text-4xl font-bold"><Money value={spent} /></p>
        {budgets.length > 0 && <p className="mt-1 text-center text-muted">{t('spending.left', { amount: f.money(round2(left)) })}</p>}
        <button type="button" className="btn-main mt-5 w-full" onClick={() => setExpense('new')}>{t('spending.add')}</button>
      </section>

      {(back === 0 || others.length > 0) && (
        <>
          <Heading>{t(back ? 'spending.byType' : 'spending.budgets')}</Heading>
          {budgets.length + others.length > 0 ? (
            <ul className="card py-2">
              {budgets.map((b) => <li key={b.spendType}><Budget line={b} onOpen={() => setBudget(b.spendType)} /></li>)}
              {others.map((o) => (
                <li key={o.spendType}>
                  <button type="button" disabled={back > 0} onClick={() => setBudget(o.spendType)}
                    className="flex min-h-14 w-full items-center gap-3 px-5 py-2 text-start">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{f.option('spendType', o.spendType)}</span>
                      {back === 0 && <span className="block text-sm text-muted">{t('spending.noBudget')}</span>}
                    </span>
                    <Money value={o.spent} />
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="card p-5 text-muted">{t('spending.noBudgets')}</p>}
          {back === 0 && <button type="button" className="btn-soft mt-3 w-full" onClick={() => setBudget('')}>{t('spending.newBudget')}</button>}
        </>
      )}

      <Heading>{t('spending.expenses')}</Heading>
      {days.length === 0 && <p className="card p-5 text-muted">{t('spending.none')}</p>}
      {days.map((date) => {
        const items = list.filter((e) => e.date === date)
        return (
          <section key={date} className="mb-4">
            <h3 className="mb-2 flex justify-between gap-3 px-1 text-sm text-muted">
              <span>{f.weekday(date)}</span><Money value={round2(items.reduce((x, e) => x + e.amount, 0))} />
            </h3>
            <ul className="card py-1">
              {items.map((e) => <li key={e.id}><Expense e={e} onOpen={() => setExpense(e)} /></li>)}
            </ul>
          </section>
        )
      })}
      {expense && <ExpenseSheet expense={expense === 'new' ? undefined : expense} onClose={() => setExpense(null)} />}
      {budget !== null && <BudgetSheet spendType={budget} onClose={() => setBudget(null)} />}
    </>
  )
}

function Budget({ line: b, onOpen }: { line: BudgetLine; onOpen: () => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const over = b.left < 0
  // An overspent bar is full, and its parts keep their proportions.
  const scale = 100 / Math.max(b.amount, b.bnpl + Math.max(0, b.spent))
  return (
    <button type="button" onClick={onOpen} className="block w-full px-5 py-3 text-start">
      <span className="flex justify-between gap-3">
        <span className="min-w-0 truncate font-semibold">{f.option('spendType', b.spendType)}</span>
        <span className={`shrink-0 ${over ? 'text-warn' : ''}`}>{t(over ? 'spending.over' : 'spending.leftOf', { amount: f.num(Math.abs(b.left)), of: f.money(b.amount) })}</span>
      </span>
      <span className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-full bg-sunk" aria-hidden>
        <span className="block bg-bnpl" style={{ width: `${b.bnpl * scale}%` }} />
        <span className={`block ${over ? 'bg-warn' : 'bg-main'}`} style={{ width: `${Math.max(0, b.spent) * scale}%` }} />
      </span>
      {b.bnpl > 0 && (
        <span className="mt-2 flex items-center gap-2 text-sm text-muted">
          <span aria-hidden className="size-2.5 rounded-full bg-bnpl" />{t('spending.bnpl', { amount: f.money(b.bnpl) })}
        </span>
      )}
    </button>
  )
}

function Expense({ e, onOpen }: { e: DailyExpense; onOpen: () => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const type = f.option('spendType', e.spendType)
  return (
    <button type="button" onClick={onOpen} className="flex min-h-14 w-full items-center gap-3 px-5 py-2 text-start">
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{e.description || type}</span>
        <span className="flex items-center gap-1.5 text-sm text-muted">
          {e.smsId && <MessageSquareText size={14} className="shrink-0" role="img" aria-label={t('spending.fromSms')} />}
          <span className="truncate">{[e.description && type, e.amount < 0 && t('sms.kind.refund'), e.method].filter(Boolean).join(' · ')}</span>
        </span>
      </span>
      <span className={e.amount < 0 ? 'text-main' : ''}><Money value={e.amount} /></span>
    </button>
  )
}
