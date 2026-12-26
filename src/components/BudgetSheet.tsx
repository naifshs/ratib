import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { cycleIndex } from '../domain/cycle'
import { isActive, listOptions } from '../domain/options'
import { overlapsBudget, summarize } from '../domain/summary'
import { useFormat } from '../lib/format'
import { parseAmount } from '../lib/number'
import { useStore } from '../store'
import ChipPicker from './ChipPicker'
import { Sheet } from './ui'

/** The monthly amount set aside for one spend type; '' starts with choosing the type. */
export default function BudgetSheet({ spendType: initial, onClose }: { spendType: string; onClose: () => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const state = useStore()
  const { commitments, budgets, options, today, settings: { payday }, saveBudget, showToast } = state
  const amountOf = (type: string) => budgets.find((b) => b.spendType === type)?.monthlyAmount ?? 0
  const [spendType, setSpendType] = useState(initial)
  const [amount, setAmount] = useState(String(amountOf(initial) || ''))
  const [showMissing, setShowMissing] = useState(false)
  const [free] = useState(() => listOptions('spendType', commitments, options).filter((o) => amountOf(o.value) === 0))

  const value = parseAmount(amount)
  const budget = { spendType, monthlyAmount: value ?? 0 }
  const missing = [!spendType && t('form.spendType'), !value && t('spending.monthly')].filter(Boolean)
  const next = { ...state, budgets: [...budgets.filter((b) => b.spendType !== spendType), budget] }
  const after = summarize(next, cycleIndex(today, payday), today).freeMoney
  const twice = commitments.filter((c) => c.amount > 0 && isActive(c, today, payday) && overlapsBudget(c, [budget]))

  function save(monthlyAmount: number, close: () => void) {
    const before = { spendType, monthlyAmount: amountOf(spendType) }
    saveBudget({ spendType, monthlyAmount })
    showToast({ text: t(monthlyAmount ? 'toast.saved' : 'spending.budgetRemoved', { name: f.option('spendType', spendType) }), undo: () => saveBudget(before) })
    close()
  }

  return (
    <Sheet title={initial ? f.option('spendType', initial) : t('spending.newBudget')} onClose={onClose}>
      {(close) => (
        <form className="space-y-5 [&_.chip]:bg-sunk [&_.chip[aria-pressed=true]]:bg-main" noValidate
          onSubmit={(e: FormEvent) => { e.preventDefault(); if (missing.length) setShowMissing(true); else save(value!, close) }}>
          {!initial && <ChipPicker label={t('form.spendType')} kind="spendType" top={6} choices={free} value={spendType} onChange={setSpendType} />}
          <label className="block">
            <span className="mb-2 block px-1 text-sm text-muted">{t('spending.monthly')}</span>
            <input className="field" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          {spendType && value !== null && <p className="px-1 text-muted">{t('spending.freeAfter', { amount: f.money(after) })}</p>}
          {twice.length > 0 && (
            <p role="status" className="px-1 text-sm text-warn">{t('spending.overlap', { names: twice.map((c) => c.name).join(t('comma')) })}</p>
          )}
          {showMissing && missing.length > 0 && (
            <p role="alert" className="px-1 text-warn">{t('form.missing', { fields: missing.join(t('comma')) })}</p>
          )}
          <button className="btn-main w-full">{t('save')}</button>
          {amountOf(initial) > 0 && (
            <button type="button" className="btn w-full text-warn" onClick={() => save(0, close)}>{t('spending.removeBudget')}</button>
          )}
        </form>
      )}
    </Sheet>
  )
}
