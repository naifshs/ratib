import { ChevronDown } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import ChipPicker from '../components/ChipPicker'
import { More } from '../components/CommitmentSheet'
import ExpenseForm from '../components/ExpenseForm'
import { Tile } from '../components/look'
import ListSheet from '../components/ListSheet'
import { Money, Segments } from '../components/ui'
import { cycleIndex, cycleRange, lastDueDate, nextSalary, totalCost, unpaidCycles } from '../domain/cycle'
import { isActive, listOptions, payGroups, usualFor } from '../domain/options'
import { planCommitment, readPlan, type Plan } from '../domain/plans'
import { merchantKey, messageDate, riyals } from '../domain/sms'
import { isBnpl, overlapsBudget, round2, summarize } from '../domain/summary'
import { FREQUENCIES, type Commitment, type SmsMessage } from '../domain/types'
import { useFormat } from '../lib/format'
import { parseAmount } from '../lib/number'
import { useStore } from '../store'

type When = 'today' | 'salary' | 'date'
const COUNTS = ['1', '3', '4', '6', '12']
const ONGOING = 'ongoing'
const SPEND_FOR: Record<string, string> = {
  loan: 'loan', housing: 'housing', family: 'family', savings: 'savings', bill: 'telecom', subscription: 'subscriptions',
}

const blank = (today: string): Commitment => ({
  id: crypto.randomUUID(), name: '', category: 'other', financier: '', provider: '', spendType: 'other', frequency: 'monthly',
  amount: 0, installments: null, firstDueDate: today, autoDebit: false, paidByOther: false, account: '', payGroup: '', notes: '', archivedAt: null,
  createdAt: new Date().toISOString(),
})

/** A message whose format is not known yet still gives the shop and the amount. */
const planOf = (m: SmsMessage): Plan =>
  readPlan(m) ?? { service: 'tabby', shop: m.merchant, each: null, total: riyals(m), count: null, due: null }

export default function CommitmentForm() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const { t } = useTranslation()
  const f = useFormat()
  const navigate = useNavigate()
  const {
    commitments, budgets, options, messages, rules, today, settings: { payday }, saveCommitments, deleteCommitment, confirmMessage, showToast,
  } = useStore()
  const existing = commitments.find((c) => c.id === id)
  /** the message this purchase came from, as long as it waits for the user to complete it */
  const [sms] = useState(() => messages.find((m) => m.status === 'pending' && m.id === (id ?? params.get('sms'))))
  const [plan] = useState(() => sms && planOf(sms))
  const [c, setC] = useState((): Commitment => {
    const start = existing ?? (sms && plan ? planCommitment(sms, plan, { commitments, messages, rules }, payday, '') : blank(today))
    // The shop stands in for a name until the user types what was bought.
    return sms && start.name === start.provider ? { ...start, name: '' } : start
  })
  const [amount, setAmount] = useState(existing ? String(existing.amount) : String(plan?.each ?? plan?.total ?? ''))
  /** what the typed amount is: the whole purchase, or one payment. null = not chosen */
  const [amountIs, setAmountIs] = useState<'whole' | 'each' | null>(existing || plan?.each ? 'each' : null)
  /** the number of payments as typed, or ONGOING. null = not chosen */
  const [count, setCount] = useState<string | null>(() => {
    if (existing?.frequency === 'one_time') return '1'
    if (existing?.installments === null && !isBnpl(existing)) return ONGOING
    return existing ? String(existing.installments ?? '') : plan ? String(plan.count ?? '') : null
  })
  const [otherCount, setOtherCount] = useState(!!count && count !== ONGOING && !COUNTS.includes(count))
  const [when, setWhen] = useState<When | null>(existing || plan?.count === 1 ? 'date' : null)
  /** fields the user has set; the others follow what is chosen above them */
  const [touched, setTouched] = useState({
    spendType: sms ? c.spendType !== 'other' : !!existing, account: sms ? !!c.account : !!existing,
    payGroup: !!existing && !sms, category: !!existing && !isBnpl(existing),
  })
  const [expense, setExpense] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const [showMissing, setShowMissing] = useState(false)
  // A message from the last screen would cover the buttons here.
  useEffect(() => showToast(null), [showToast])
  if (id && !existing) return <Navigate to="/commitments" replace />

  const others = commitments.filter((x) => x.id !== c.id)
  const active = others.filter((x) => isActive(x, today, payday))
  const groups = payGroups(active)
  const salary = nextSalary(today, payday)
  const bought = sms ? messageDate(sms) : today

  const set = (change: Partial<Commitment>) => setC((old) => ({ ...old, ...change }))
  const pick = (key: keyof typeof touched) => (value: string) => {
    set({ [key]: value })
    setTouched({ ...touched, [key]: true })
  }

  /** Tabby and Tamara: always monthly, and paid from the budget of what was bought */
  const bnpl = isBnpl({ category: c.financier })
  function setFinancier(financier: string) {
    set({ financier })
    if (isBnpl({ category: financier }) && count === ONGOING) setCount(null)
  }

  const typed = parseAmount(amount)
  const picked = count ?? (bnpl ? '1' : '')
  const ongoing = picked === ONGOING
  const n = ongoing ? null : parseAmount(picked)
  const countOk = ongoing || (n !== null && Number.isInteger(n) && n >= 1 && n <= 1200)
  // A purchase is known by its price, a loan by its payment.
  const whole = n !== null && n > 1 && (amountIs ?? (bnpl ? 'whole' : 'each')) === 'whole'
  const each = typed !== null && whole && countOk ? round2(typed / n) : typed
  // One payment waits for the salary; several usually start on the day of purchase.
  const date: When = when ?? (bnpl && n !== 1 ? 'today' : 'salary')
  const firstDueDate = date === 'today' ? bought : date === 'salary' ? salary.payOn : c.firstDueDate
  const payee = c.financier && f.option('financier', c.financier)
  const name = c.name.trim() || c.provider || payee

  // What the user has not set follows what was usual before.
  const usual = usualFor(c, others)
  const category = bnpl ? c.financier : touched.category ? c.category
    : usual.category ?? (ongoing || n === null ? 'bill' : n === 1 ? 'other' : 'installment_purchase')
  const spendType = touched.spendType ? c.spendType : usual.spendType ?? SPEND_FOR[category] ?? 'other'
  const account = touched.account ? c.account : usual.account ?? ''
  // Tabby and Tamara purchases are paid together, under the group already in use for them.
  const usualGroup = bnpl ? active.find((x) => x.category === category && x.payGroup)?.payGroup ?? payee
    : groups.find((g) => g.value === usual.payGroup)?.value ?? ''
  // What someone else pays waits for their money, so it is not paid together with the rest.
  const payGroup = touched.payGroup ? c.payGroup : c.paidByOther ? '' : usualGroup
  const amountOk = each !== null && each > 0
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(firstDueDate)

  const missing = [
    !name && t('form.financier'), !amountOk && t('form.amount'),
    !countOk && t('form.installments'), !dateOk && t('form.firstDueDate'),
  ].filter(Boolean)
  const draft: Commitment | null = amountOk && countOk && dateOk ? {
    ...c, name, category, spendType, account, payGroup, amount: each, installments: n, firstDueDate, notes: c.notes.trim(),
    frequency: n === 1 ? 'one_time' : bnpl || c.frequency === 'one_time' ? 'monthly' : c.frequency,
  } : null
  const joins = groups.find((g) => g.value === payGroup)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!draft || missing.length) return setShowMissing(true)
    // Choosing a payee that has no group yet puts its other commitments in the new group.
    const joined = !bnpl && joins && !joins.exists ? joins.members.map((m) => ({ ...m, payGroup: joins.value })) : []
    saveCommitments([draft, ...joined])
    // The next purchase from this shop gets the same type.
    const rule = plan?.shop && draft.spendType !== 'other' ? { merchantPattern: merchantKey(plan.shop), spendType: draft.spendType } : undefined
    if (sms) confirmMessage(sms.id, { rule })
    showToast({ text: t(existing ? 'toast.saved' : 'toast.added', { name }) })
    navigate(`/commitments?view=${ongoing ? 'fixed' : 'temporary'}`)
  }

  const heading = (
    <>
      <h1 className="mb-4 px-1 text-2xl font-bold">{t(existing ? 'form.edit' : 'form.add')}</h1>
      {!existing && !sms && (
        <Segments label={t('form.kind')} value={expense ? 'expense' : 'commitment'} onChange={(v) => setExpense(v === 'expense')}
          options={[['commitment', t('form.commitment')], ['expense', t('spending.short')]]} />
      )}
    </>
  )
  if (expense) {
    return (
      <div className="space-y-7 [--field:var(--color-card)] [&_.field]:bg-card">
        {heading}
        <ExpenseForm onDone={() => navigate('/spending')} />
      </div>
    )
  }

  const together = (
    <ChipPicker label={t('form.payGroup')} kind="payGroup" none={t('form.alone')} top={3}
      hint={joins && t('form.paidWith', { names: joins.members.map((m) => m.name).join(t('comma')) })}
      choices={groups.map((g) => ({ value: g.value, count: g.members.length, hint: g.members.map((m) => m.name).join(t('comma')) }))}
      value={payGroup} onChange={pick('payGroup')} />
  )
  const financiers = listOptions('financier', others, options)

  return (
    <form onSubmit={submit} className="space-y-7 [&_.field]:bg-card" noValidate>
      {heading}
      {sms && <p dir="auto" className="card px-5 py-4 text-sm break-words whitespace-pre-line text-muted">{sms.redactedText}</p>}

      <div>
        <button type="button" aria-haspopup="dialog" onClick={() => setChoosing(true)}
          className="card flex min-h-20 w-full items-center gap-3 px-5 py-3 text-start">
          {bnpl && <Tile category={c.financier} />}
          <span className="min-w-0 flex-1">
            <span className="block text-sm text-muted">{t('form.financier')}</span>
            <span className={`block truncate text-lg ${payee ? 'font-semibold' : 'text-muted'}`}>{payee || t('form.pickFinancier')}</span>
          </span>
          <ChevronDown size={22} className="shrink-0 text-main" aria-hidden />
        </button>
        {choosing && (
          <ListSheet kind="financier" choices={financiers} value={c.financier} none={t('form.noFinancier')} onPick={setFinancier}
            onClose={() => setChoosing(false)} onRenamed={(from, to) => { if (from === c.financier) setFinancier(to) }} />
        )}
      </div>

      <div>
        <label className="card block px-5 py-4 focus-within:outline-2 focus-within:outline-main">
          <span className="text-sm text-muted">{t(whole ? 'form.wholeAmount' : 'form.amount')}</span>
          <span className="flex items-baseline gap-2">
            <input inputMode="decimal" value={amount} placeholder={f.num(0)} onChange={(e) => setAmount(e.target.value)}
              className="min-h-13 w-full min-w-0 bg-transparent text-4xl font-bold outline-none placeholder:text-muted/40" />
            <span className="text-muted">{f.currency}</span>
          </span>
        </label>
        {n !== null && n > 1 && (
          <div className="mt-2">
            <Segments label={t('form.amountIs')} value={whole ? 'whole' : 'each'} onChange={setAmountIs}
              options={[['whole', t('form.whole')], ['each', t('form.each')]]} />
          </div>
        )}
      </div>

      <div role="group" aria-label={t('form.installments')}>
        <p className="mb-2 px-1 text-sm text-muted">{t('form.installments')}</p>
        {plan && plan.count === null && count === '' && <p className="mb-3 px-1 text-sm text-warn">{t('form.countUnknown')}</p>}
        <div className="flex flex-wrap gap-2">
          {[...(bnpl ? [] : [ONGOING]), ...COUNTS].map((x) => (
            <button key={x} type="button" className="chip justify-center" aria-pressed={!otherCount && picked === x}
              onClick={() => { setCount(x); setOtherCount(false) }}>
              {x === ONGOING ? t('form.ongoing') : x === '1' ? t('form.oneTime') : f.num(Number(x))}
            </button>
          ))}
          <button type="button" className="chip" aria-pressed={otherCount} onClick={() => { setOtherCount(true); setCount('') }}>{t('form.otherCount')}</button>
        </div>
        {otherCount && (
          <input className="field mt-3" inputMode="numeric" value={picked} placeholder={t('form.countPlaceholder')} aria-label={t('form.countPlaceholder')}
            onChange={(e) => setCount(e.target.value)} />
        )}
        {each !== null && n !== null && n > 1 && countOk && (
          <p className="mt-3 px-1">{t('form.split', { count: n, n: f.num(n), amount: f.money(each) })}</p>
        )}
      </div>

      {!bnpl && (ongoing || (n !== null && n > 1)) && (
        <div role="group" aria-label={t('form.frequency')}>
          <p className="mb-2 px-1 text-sm text-muted">{t('form.frequency')}</p>
          <div className="flex flex-wrap gap-2">
            {FREQUENCIES.filter((x) => x !== 'one_time').map((x) => (
              <button key={x} type="button" className="chip" aria-pressed={x === (c.frequency === 'one_time' ? 'monthly' : c.frequency)}
                onClick={() => set({ frequency: x })}>{t(`frequency.${x}`)}</button>
            ))}
          </div>
        </div>
      )}

      <div role="group" aria-label={t('form.firstDueDate')}>
        <p className="mb-2 px-1 text-sm text-muted">{t(n === 1 ? 'form.dueDate' : 'form.firstDueDate')}</p>
        <div className="grid grid-cols-3 gap-2">
          {([['today', t(bought === today ? 'form.today' : 'form.purchaseDay'), f.date(bought)], ['salary', t('form.nextSalary'), f.weekday(salary.date)], ['date', t('form.otherDate'), date === 'date' && dateOk ? f.date(firstDueDate) : '']] as const)
            .map(([v, text, sub]) => (
              <button key={v} type="button" aria-pressed={v === date} onClick={() => { if (v === 'date') set({ firstDueDate }); setWhen(v) }}
                className={`min-h-16 rounded-2xl px-2 py-2 text-center ${v === date ? 'bg-main font-semibold text-on-main' : 'bg-card'}`}>
                <span className="block text-[0.9375rem]">{text}</span>
                {sub && <span className="block text-xs font-normal opacity-85">{sub}</span>}
              </button>
            ))}
        </div>
        {date === 'date' && (
          <input className="field mt-2 appearance-none" type="date" aria-label={t('form.firstDueDate')} value={c.firstDueDate}
            onChange={(e) => set({ firstDueDate: e.target.value })} />
        )}
      </div>

      <ChipPicker label={t('form.provider')} hint={c.provider ? undefined : t('form.providerHint')} kind="provider" top={5}
        choices={listOptions('provider', others, options, (x) => x.financier === c.financier)} value={c.provider}
        onChange={(provider) => set({ provider })} />
      <Field label={t('form.what')}>
        <input className="field" value={c.name} maxLength={200} placeholder={c.provider || payee || t('form.optional')}
          onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <ChipPicker label={t('form.spendType')} kind="spendType" value={spendType} onChange={pick('spendType')}
        choices={listOptions('spendType', others, options, (x) => x.category === category)} />
      {!bnpl && (
        <ChipPicker label={t('form.category')} kind="category" top={6} value={category} onChange={pick('category')}
          choices={listOptions('category', others, options, (x) => x.financier === c.financier)} />
      )}
      {!bnpl && together}

      <label className="card flex min-h-16 items-center justify-between gap-3 px-5 py-3">
        <span>
          <span className="block font-semibold">{t('form.byOther')}</span>
          <span className="block text-sm text-muted">{t('form.byOtherHint')}</span>
        </span>
        <input type="checkbox" className="size-6 shrink-0 accent-main" checked={c.paidByOther ?? false}
          onChange={(e) => { set({ paidByOther: e.target.checked }); setTouched({ ...touched, payGroup: false }) }} />
      </label>

      <More label={t('form.more')}>
        <ChipPicker label={t('form.account')} kind="account" choices={listOptions('account', others, options)}
          value={account} onChange={pick('account')} />
        {bnpl && together}
        <label className="flex min-h-13 items-center justify-between gap-3">
          <span>{t('form.autoDebit')}</span>
          <input type="checkbox" className="size-6 accent-main" checked={c.autoDebit} onChange={(e) => set({ autoDebit: e.target.checked })} />
        </label>
        <Field label={t('form.notes')}>
          <textarea className="field py-3" rows={3} value={c.notes} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
      </More>

      <div className="space-y-3">
        {overlapsBudget({ ...c, category, spendType }, budgets) && <p role="status" className="px-1 text-sm text-warn">{t('form.overlap')}</p>}
        {draft && <Impact draft={draft} />}
        {showMissing && missing.length > 0 && (
          <p role="alert" className="px-1 text-warn">{t('form.missing', { fields: missing.join(t('comma')) })}</p>
        )}
        {existing && (
          <button type="button" className="btn w-full text-warn"
            onClick={() => {
              if (!confirm(t('form.deleteConfirm', { name: existing.name }))) return
              navigate(`/commitments?view=${ongoing ? 'fixed' : 'temporary'}`)
              deleteCommitment(existing.id)
            }}>
            {t('form.delete')}
          </button>
        )}
      </div>
      {/* Always in reach, just above the tab bar */}
      <button className="btn-main sticky bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] z-10 w-full shadow-[0_0_0_6px_var(--color-bg)]">
        {t(existing ? 'save' : 'form.addDo')}
      </button>
    </form>
  )
}

/** Free money in the first cycle this commitment touches, with and without the change. */
function Impact({ draft }: { draft: Commitment }) {
  const { t } = useTranslation()
  const f = useFormat()
  const state = useStore()
  const { commitments, today, settings: { payday } } = state
  const cycle = unpaidCycles(draft, [], today, payday, 1)[0] ?? cycleIndex(today, payday)
  const before = summarize(state, cycle, today).freeMoney
  const after = summarize({ ...state, commitments: [...commitments.filter((x) => x.id !== draft.id), draft] }, cycle, today).freeMoney
  const total = totalCost(draft, payday)
  const last = lastDueDate(draft, payday)
  return (
    <section aria-live="polite" className="rounded-3xl bg-note p-5 text-note-ink">
      <h2 className="text-note-soft">{t('impact.title', { month: f.monthOnly(cycleRange(cycle, payday).start) })}</h2>
      <p className={`mt-1 text-2xl font-bold ${after < 0 ? 'text-gold' : ''}`}><Money value={after} /></p>
      <p className="mt-1 text-sm text-note-soft">{draft.paidByOther ? t('impact.byOther') : t('impact.before', { amount: f.money(before) })}</p>
      {draft.installments !== 1 && (
        <p className="mt-3 text-sm text-note-soft">
          {total === null ? t('impact.ongoing') : t('impact.total', { amount: f.money(total), date: last ? f.month(last) : '' })}
        </p>
      )}
    </section>
  )
}

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="block"><span className="mb-2 block px-1 text-sm text-muted">{label}</span>{children}</label>
)
