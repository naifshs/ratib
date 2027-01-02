import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { isNumber, keyToLearn } from '../domain/accounts'
import { listOptions } from '../domain/options'
import { byPurchaseUse, messageDate, payableItems, riyals, suggestSpendType } from '../domain/sms'
import { round2 } from '../domain/summary'
import type { SmsKind, SmsMessage } from '../domain/types'
import { useFormat } from '../lib/format'
import { useMessages } from '../lib/messages'
import { parseAmount } from '../lib/number'
import { useStore } from '../store'
import ChipPicker from './ChipPicker'
import { Tile } from './look'
import { Money, Sheet } from './ui'

type As = 'plan' | 'expense' | 'payment' | 'refund' | 'own' | 'none'

/** What each kind of message can be. Transfers start with no answer, so they are never expenses by default. */
const CHOICES: Record<SmsKind, As[]> = {
  purchase: ['expense', 'payment', 'own', 'plan'],
  bill_payment: ['payment', 'expense', 'own'],
  transfer_out: ['own', 'payment', 'expense'],
  transfer_in: ['own', 'none', 'refund'],
  refund: ['refund', 'none'],
  unknown: ['expense', 'payment', 'refund', 'own', 'plan'],
  declined: [],
}
const FIRST: Partial<Record<SmsKind, As>> = { purchase: 'expense', refund: 'refund', bill_payment: 'payment' }

export default function MessageSheet({ m, onClose }: { m: SmsMessage; onClose: () => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const { reopen, outcome, accountOf, nameOf } = useMessages()
  const planned = useStore((s) => s.commitments.some((c) => c.id === m.id))
  const account = accountOf(m)
  return (
    <Sheet tall={m.status === 'pending'} title={nameOf(m)} onClose={onClose}>
      {(close) => (
        <div className="space-y-6">
          <div>
            <p className="mb-2 px-1 text-sm text-muted">
              {t(`sms.kind.${m.kind}`)} · {f.dateTime(m.receivedAt)}{account && ` · ${account}`}{m.sender && ` · ${m.sender}`}
            </p>
            <p dir="auto" className="rounded-2xl bg-sunk px-4 py-3 text-sm break-words whitespace-pre-line">{m.redactedText}</p>
          </div>
          {m.status === 'pending' ? <Review m={m} close={close} /> : (
            <>
              <p className="px-1">{outcome(m)}</p>
              {m.kind !== 'declined' && (
                <>
                  <button className="btn-soft w-full" onClick={() => { reopen(m); close() }}>{t('sms.reopen')}</button>
                  {m.status === 'confirmed' && !planned && <p className="px-1 text-sm text-muted">{t('sms.reopenHint')}</p>}
                </>
              )}
            </>
          )}
        </div>
      )}
    </Sheet>
  )
}

function Review({ m, close }: { m: SmsMessage; close: () => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const navigate = useNavigate()
  const state = useStore()
  const { commitments, options, rules, expenses, today } = state
  const { read, addExpense, payItems, settle, settleOwn, ignore, accountOf } = useMessages()
  // The first reading stays, so nothing moves while the sheet is open.
  const [{ own, matches, best }] = useState(() => read(m))
  const [as, setAs] = useState<As | null>(own !== null ? 'own' : matches.length ? 'payment' : FIRST[m.kind] ?? null)
  const [account, setAccount] = useState(own ?? '')
  const learns = keyToLearn(m)
  const [amount, setAmount] = useState(String(riyals(m) ?? ''))
  const [date, setDate] = useState(messageDate(m))
  const [description, setDescription] = useState(m.merchant ?? '')
  const [spendType, setSpendType] = useState(suggestSpendType(m, rules, commitments) ?? '')
  const keyOf = (d: { commitment: { id: string }; cycle: number }) => `${d.commitment.id}:${d.cycle}`
  const [chosen, setChosen] = useState<string[]>(best?.items.map(keyOf) ?? [])
  const [showMissing, setShowMissing] = useState(false)

  const [spendTypes] = useState(() => byPurchaseUse(listOptions('spendType', commitments, options), [...rules, ...expenses]))
  const suggested = new Set(matches.flatMap((x) => x.items.map(keyOf)))
  const items = payableItems(m, state, today).sort((a, b) =>
    Number(suggested.has(keyOf(b))) - Number(suggested.has(keyOf(a))) || Number(!!a.payment) - Number(!!b.payment)
    || a.cycle - b.cycle || a.dueDate.localeCompare(b.dueDate))
  const picked = items.filter((d) => chosen.includes(keyOf(d)))
  const toPay = picked.filter((d) => !d.payment)
  const value = parseAmount(amount)
  const amountOk = value !== null && value > 0
  const needsAmount = as === 'expense' || as === 'refund' || (as === 'payment' && toPay.length === 1)
  const missing = [
    needsAmount && !amountOk && t('form.amount'),
    (as === 'expense' || as === 'refund') && !spendType && t('form.spendType'),
    as === 'payment' && !picked.length && t('sms.whichCommitment'),
    (as === 'expense' || as === 'refund') && !date && t('sms.date'),
  ].filter(Boolean)

  function submit() {
    if (!as || missing.length) return setShowMissing(true)
    // The form settles the message when the purchase is saved.
    if (as === 'plan') return navigate(`/add?sms=${m.id}`)
    if (as === 'own') settleOwn([m], account)
    else if (as === 'none') settle(m)
    else if (as === 'payment') {
      const group = picked[0]!.commitment.payGroup
      const name = picked.length === 1 ? picked[0]!.commitment.name
        : group && picked.every((d) => d.commitment.payGroup === group) ? group : picked.map((d) => d.commitment.name).join(t('comma'))
      void (toPay.length ? payItems(m, toPay, value, name) : settle(m))
    } else addExpense(m, { date, description: description.trim(), spendType, amount: as === 'refund' ? -value! : value! })
    close()
  }

  const amountField = (
    <label className="block">
      <span className="mb-2 block px-1 text-sm text-muted">{t('sms.amount')}</span>
      <input className="field" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      {m.currency && m.currency !== 'SAR' && m.amount !== null && (
        <span className="mt-2 block px-1 text-sm text-warn">{t('sms.foreign', { amount: `${f.num(m.amount)} ${m.currency}` })}</span>
      )}
    </label>
  )

  return (
    <>
      <div role="group" aria-label={t('sms.what')}>
        <p className="mb-2 px-1 font-semibold">{t('sms.what')}</p>
        <div className="grid grid-cols-2 gap-2">
          {CHOICES[m.kind].map((x) => (
            <button key={x} type="button" aria-pressed={x === as} onClick={() => { setAs(x); setShowMissing(false) }}
              className={`min-h-13 rounded-2xl px-3 py-2 text-[0.9375rem] ${x === as ? 'bg-main font-semibold text-on-main' : 'bg-sunk'}`}>
              {t(`sms.as.${m.kind === 'transfer_in' && x !== 'refund' ? (x === 'own' ? 'ownFrom' : 'income') : x}`)}
            </button>
          ))}
        </div>
      </div>

      {as === 'payment' && (
        <div role="group" aria-label={t('sms.whichCommitment')}>
          <p className="mb-2 px-1 text-sm text-muted">{t('sms.whichCommitment')}</p>
          {items.length === 0 && <p className="rounded-2xl bg-sunk p-4 text-muted">{t('sms.nothingDue')}</p>}
          <ul className="max-h-72 overflow-y-auto rounded-2xl bg-sunk">
            {items.map((d) => {
              const key = keyOf(d)
              return (
                <li key={key}>
                  <label className="flex min-h-16 items-center gap-3 px-3 py-2">
                    <input type="checkbox" className="size-6 shrink-0 accent-main" checked={chosen.includes(key)}
                      onChange={() => setChosen(chosen.includes(key) ? chosen.filter((k) => k !== key) : [...chosen, key])} />
                    <Tile category={d.commitment.category} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{d.commitment.name}</span>
                      <span className="block truncate text-sm text-muted">{f.date(d.dueDate)}{d.payment && ` · ${t('sms.alreadyPaid')}`}</span>
                    </span>
                    <Money value={d.amount} />
                  </label>
                </li>
              )
            })}
          </ul>
          {toPay.length > 1 && (
            <p className="mt-2 px-1 text-sm text-muted">{t('sms.plannedTotal', { amount: f.money(round2(toPay.reduce((x, d) => x + d.amount, 0))) })}</p>
          )}
          {picked.length > 0 && toPay.length === 0 && <p className="mt-2 px-1 text-sm text-muted">{t('sms.addsNothing')}</p>}
        </div>
      )}
      {needsAmount && amountField}
      {(as === 'expense' || as === 'refund') && (
        <>
          <div className="[&_.chip]:bg-sunk [&_.chip[aria-pressed=true]]:bg-main">
            <ChipPicker label={t('form.spendType')} kind="spendType" top={6} choices={spendTypes}
              value={spendType} onChange={setSpendType} hint={m.merchant ? t('sms.remembers', { name: m.merchant }) : undefined} />
          </div>
          <label className="block">
            <span className="mb-2 block px-1 text-sm text-muted">{t('sms.description')}</span>
            <input className="field" value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-2 block px-1 text-sm text-muted">{t('sms.date')}</span>
            <input className="field appearance-none" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
          </label>
        </>
      )}
      {as === 'own' && learns && (
        <div className="[&_.chip]:bg-sunk [&_.chip[aria-pressed=true]]:bg-main">
          <ChipPicker label={t('sms.whichAccount')} kind="account" value={account} onChange={setAccount}
            choices={listOptions('account', commitments, options).filter((o) => o.value !== accountOf(m))}
            hint={account ? t('sms.learns', { key: isNumber(learns) ? `*${learns}` : m.merchant }) : undefined} />
        </div>
      )}
      {(as === 'none' || as === 'own') && <p className="px-1 text-sm text-muted">{t('sms.addsNothing')}</p>}

      <div className="space-y-2">
        {showMissing && (missing.length > 0 || !as) && (
          <p role="alert" className="px-1 text-warn">{as ? t('form.missing', { fields: missing.join(t('comma')) }) : t('sms.chooseFirst')}</p>
        )}
        <button type="button" className="btn-main w-full" onClick={submit}>{t(as === 'plan' ? 'sms.complete' : 'sms.confirm')}</button>
        <button type="button" className="btn w-full text-muted" onClick={() => { ignore(m); close() }}>{t('sms.ignoreMessage')}</button>
      </div>
    </>
  )
}
