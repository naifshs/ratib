import { addDays, parseISO } from 'date-fns'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toISO } from '../domain/cycle'
import { listOptions } from '../domain/options'
import { byPurchaseUse, merchantKey } from '../domain/sms'
import type { DailyExpense } from '../domain/types'
import { useFormat } from '../lib/format'
import { parseAmount } from '../lib/number'
import { useStore } from '../store'
import ChipPicker from './ChipPicker'
import { More } from './CommitmentSheet'
import { Sheet } from './ui'

/** Adds an expense, or edits `expense`. */
export default function ExpenseForm({ expense, onDone }: { expense?: DailyExpense; onDone: () => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const { commitments, expenses, rules, options, today, saveExpense, deleteExpense, showToast } = useStore()
  const [amount, setAmount] = useState(expense ? String(Math.abs(expense.amount)) : '')
  const [description, setDescription] = useState(expense?.description ?? '')
  const [chosenType, setSpendType] = useState(expense?.spendType ?? '')
  const [date, setDate] = useState(expense?.date ?? today)
  const [otherDate, setOtherDate] = useState(false)
  const [method, setMethod] = useState(expense?.method ?? '')
  const [refund, setRefund] = useState(!!expense && expense.amount < 0)
  const [showMissing, setShowMissing] = useState(false)
  const [spendTypes] = useState(() => byPurchaseUse(listOptions('spendType', commitments, options), [...rules, ...expenses]))

  /** The type this description had before, until the user picks one */
  const usualType = () => {
    const key = merchantKey(description)
    if (key.length < 3) return ''
    return rules.find((r) => r.merchantPattern === key)?.spendType
      ?? [...expenses].sort((a, b) => b.date.localeCompare(a.date)).find((e) => merchantKey(e.description) === key)?.spendType ?? ''
  }
  const spendType = chosenType || usualType()
  const value = parseAmount(amount)
  const missing = [
    !value && t('form.amount'), !spendType && t('form.spendType'), !date && t('sms.date'),
  ].filter(Boolean)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (missing.length) return setShowMissing(true)
    const saved: DailyExpense = {
      id: expense?.id ?? crypto.randomUUID(), date, description: description.trim(), spendType,
      amount: refund ? -value! : value!, method, smsId: expense?.smsId ?? null,
    }
    saveExpense(saved)
    showToast(expense
      ? { text: t('settings.saved'), undo: () => saveExpense(expense) }
      : { text: t('sms.didExpense', { type: f.option('spendType', spendType) }), undo: () => deleteExpense(saved.id) })
    onDone()
  }

  const yesterday = toISO(addDays(parseISO(today), -1))
  const day = otherDate || (date !== today && date !== yesterday) ? 'other' : date

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <label className="block rounded-3xl bg-(--field) px-5 py-4 focus-within:outline-2 focus-within:outline-main">
        <span className="text-sm text-muted">{t('form.amount')}</span>
        <span className="flex items-baseline gap-2">
          <input autoFocus={!expense} inputMode="decimal" value={amount} placeholder={f.num(0)} onChange={(e) => setAmount(e.target.value)}
            className="min-h-13 w-full min-w-0 bg-transparent text-4xl font-bold outline-none placeholder:text-muted/40" />
          <span className="text-muted">{f.currency}</span>
        </span>
      </label>
      <label className="block">
        <span className="mb-2 block px-1 text-sm text-muted">{t('spending.what')}</span>
        <input className="field" value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} />
      </label>
      <ChipPicker label={t('form.spendType')} kind="spendType" top={6} choices={spendTypes} value={spendType} onChange={setSpendType} />
      <div role="group" aria-label={t('sms.date')}>
        <p className="mb-2 px-1 text-sm text-muted">{t('sms.date')}</p>
        <div className="flex flex-wrap gap-2">
          {([[today, t('form.today')], [yesterday, t('spending.yesterday')]] as const).map(([v, text]) => (
            <button key={v} type="button" className="chip" aria-pressed={day === v} onClick={() => { setDate(v); setOtherDate(false) }}>{text}</button>
          ))}
          <button type="button" className="chip" aria-pressed={day === 'other'} onClick={() => setOtherDate(true)}>{t('form.otherDate')}</button>
        </div>
        {day === 'other' && (
          <input className="field mt-3 appearance-none" type="date" aria-label={t('form.otherDate')} value={date} max={today}
            onChange={(e) => { setOtherDate(true); setDate(e.target.value) }} />
        )}
      </div>
      <More label={t('form.more')}>
        <ChipPicker label={t('spending.method')} kind="account" choices={listOptions('account', commitments, options)} value={method} onChange={setMethod} />
        <label className="flex min-h-13 items-center justify-between gap-3">
          <span>{t('sms.as.refund')}</span>
          <input type="checkbox" className="size-6 shrink-0 accent-main" checked={refund} onChange={(e) => setRefund(e.target.checked)} />
        </label>
      </More>
      <div className="space-y-2">
        {showMissing && missing.length > 0 && (
          <p role="alert" className="px-1 text-warn">{t('form.missing', { fields: missing.join(t('comma')) })}</p>
        )}
        <button className="btn-main w-full">{t(expense ? 'save' : 'form.addDo')}</button>
        {expense && (
          <button type="button" className="btn w-full text-warn" onClick={() => {
            deleteExpense(expense.id)
            showToast({ text: t('spending.deleted'), undo: () => saveExpense(expense) })
            onDone()
          }}>{t('spending.delete')}</button>
        )}
      </div>
    </form>
  )
}

export function ExpenseSheet({ expense, onClose }: { expense?: DailyExpense; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <Sheet tall title={t(expense ? 'spending.edit' : 'spending.add')} onClose={onClose}>
      {(close) => (
        <div className="[--field:var(--color-sunk)] [&_.chip]:bg-sunk [&_.chip[aria-pressed=true]]:bg-main">
          {expense?.smsId && <p className="mb-3 px-1 text-sm text-muted">{t('spending.fromSms')}</p>}
          <ExpenseForm expense={expense} onDone={close} />
        </div>
      )}
    </Sheet>
  )
}
