import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import ChipPicker from '../components/ChipPicker'
import { More } from '../components/CommitmentSheet'
import ExpenseForm from '../components/ExpenseForm'
import { CategoryIcon } from '../components/look'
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
/** Purchases paid in installments. They end, so they are entered by price and number of payments. */
const TEMPORARY = ['tabby', 'tamara', 'installment_purchase']
const COUNTS = ['1', '3', '4', '6', '12']
const SPEND_FOR: Record<string, string> = {
  loan: 'loan', housing: 'housing', family: 'family', savings: 'savings', bill: 'telecom', subscription: 'subscriptions',
}

const blank = (today: string): Commitment => ({
  id: crypto.randomUUID(), name: '', category: 'tabby', provider: '', spendType: 'other', frequency: 'monthly',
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
  const bnpl = isBnpl(c)
  const temporary = TEMPORARY.includes(c.category)
  const [amount, setAmount] = useState(existing ? String(existing.amount) : String(plan?.each ?? plan?.total ?? ''))
  /** what the typed amount is: the whole purchase, or one payment */
  const [whole, setWhole] = useState(!existing && !plan?.each)
  const [count, setCount] = useState(existing ? String(existing.installments ?? '') : plan ? String(plan.count ?? '') : '1')
  const [otherCount, setOtherCount] = useState(count !== '' && !COUNTS.includes(count))
  const [ongoing, setOngoing] = useState(existing ? existing.installments === null : true)
  const [when, setWhen] = useState<When | null>(existing || plan?.count === 1 ? 'date' : null)
  const [touched, setTouched] = useState({
    spendType: !!existing && !(sms && c.spendType === 'other'), payGroup: !!existing && !sms, account: !!existing && !(sms && !c.account),
  })
  const [expense, setExpense] = useState(false)
  const [allCategories, setAllCategories] = useState(false)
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
  const pick = (key: 'spendType' | 'payGroup' | 'account') => (value: string) => {
    set({ [key]: value })
    setTouched({ ...touched, [key]: true })
  }
  function setCategory(category: string) {
    set({ category, ...(touched.spendType || !SPEND_FOR[category] ? {} : { spendType: SPEND_FOR[category] }) })
  }
  /** The type filled in for a bill says nothing about a purchase. */
  function switchTo(category: string) {
    if (!touched.spendType) set({ spendType: 'other' })
    setCategory(category)
  }
  /** A known provider fills in what its other commitments usually have. */
  function setProvider(provider: string) {
    const usual = usualFor(provider, bnpl, others)
    set({
      provider,
      ...(!touched.spendType && usual.spendType ? { spendType: usual.spendType } : {}),
      ...(!touched.account && usual.account ? { account: usual.account } : {}),
      ...(!touched.payGroup && !bnpl ? { payGroup: groups.some((g) => g.value === usual.payGroup) ? usual.payGroup! : '' } : {}),
    })
  }

  const once = !temporary && c.frequency === 'one_time'
  const typed = parseAmount(amount)
  const n = once ? 1 : !temporary && ongoing ? null : parseAmount(count)
  const countOk = n === null ? !temporary && ongoing : Number.isInteger(n) && n >= 1 && n <= 1200
  const each = typed !== null && temporary && whole && n && countOk ? round2(typed / n) : typed
  // One payment waits for the salary; several usually start on the day of purchase.
  const date: When = when ?? (temporary && n !== 1 ? 'today' : 'salary')
  const firstDueDate = date === 'today' ? bought : date === 'salary' ? salary.payOn : c.firstDueDate
  const name = c.name.trim() || (temporary ? c.provider : '')
  // Tabby and Tamara purchases are paid together, under the group already in use for them.
  const bnplGroup = active.find((x) => x.category === c.category && x.payGroup)?.payGroup ?? t(`category.${bnpl ? c.category : 'tabby'}`)
  // What someone else pays waits for their money, so it is not paid together with the rest.
  const group = touched.payGroup ? c.payGroup : c.paidByOther ? '' : bnpl ? bnplGroup : c.payGroup
  const amountOk = each !== null && each > 0
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(firstDueDate)

  const missing = [
    !name && t(temporary ? 'form.provider' : 'form.name'), !amountOk && t('form.amount'),
    !countOk && t('form.installments'), !dateOk && t('form.firstDueDate'),
  ].filter(Boolean)
  const draft: Commitment | null = amountOk && countOk && dateOk ? {
    ...c, name, amount: each, installments: n, firstDueDate, notes: c.notes.trim(),
    frequency: temporary ? (n === 1 ? 'one_time' : 'monthly') : c.frequency,
    payGroup: group,
  } : null
  const joins = groups.find((g) => g.value === c.payGroup)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!draft || missing.length) return setShowMissing(true)
    // Choosing a provider that has no group yet puts its other commitments in the new group.
    const joined = !bnpl && joins && !joins.exists ? joins.members.map((m) => ({ ...m, payGroup: joins.value })) : []
    saveCommitments([draft, ...joined])
    // The next purchase from this shop gets the same type.
    const rule = plan?.shop && draft.spendType !== 'other' ? { merchantPattern: merchantKey(plan.shop), spendType: draft.spendType } : undefined
    if (sms) confirmMessage(sms.id, { rule })
    showToast({ text: t(existing ? 'toast.saved' : 'toast.added', { name }) })
    navigate(`/commitments?view=${bnpl ? 'bnpl' : 'fixed'}`)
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

  const like = (x: Commitment) => x.category === c.category
  const categories = listOptions('category', others, options).filter((x) => !TEMPORARY.includes(x.value))
  // Built-in order, not usage order: the grid should look the same every time.
  const sorted = categories.map((x) => x.value).sort((a, b) => gridRank(a) - gridRank(b))
  const grid = sorted.slice(0, 7).includes(c.category) ? sorted.slice(0, 7) : [...sorted.slice(0, 6), c.category]

  const purchaseName = (
    <Field label={t(temporary ? 'form.what' : 'form.name')}>
      <input className="field" value={c.name} maxLength={200} onChange={(e) => set({ name: e.target.value })}
        placeholder={temporary ? c.provider || t('form.optional') : ''} />
    </Field>
  )
  const provider = (
    <ChipPicker label={t('form.provider')} hint={c.provider ? undefined : t('form.providerHint')} kind="provider" top={temporary ? 5 : 3}
      choices={listOptions('provider', others, options, like)} value={c.provider} onChange={setProvider} />
  )
  const spendType = (
    <ChipPicker label={t('form.spendType')} kind="spendType"
      choices={listOptions('spendType', others, options, like)} value={c.spendType} onChange={pick('spendType')} />
  )
  const account = (
    <ChipPicker label={t('form.account')} kind="account" choices={listOptions('account', others, options)}
      value={c.account} onChange={pick('account')} />
  )
  const payGroup = (
    <ChipPicker label={t('form.payGroup')} kind="payGroup" none={t('form.alone')} top={3}
      hint={joins && t('form.paidWith', { names: joins.members.map((m) => m.name).join(t('comma')) })}
      choices={groups.map((g) => ({ value: g.value, count: g.members.length, hint: g.members.map((m) => m.name).join(t('comma')) }))}
      value={group} onChange={pick('payGroup')} />
  )
  const notes = (
    <Field label={t('form.notes')}>
      <textarea className="field py-3" rows={3} value={c.notes} onChange={(e) => set({ notes: e.target.value })} />
    </Field>
  )

  return (
    <form onSubmit={submit} className="space-y-7 [&_.field]:bg-card" noValidate>
      {heading}
      {sms && <p dir="auto" className="card px-5 py-4 text-sm break-words whitespace-pre-line text-muted">{sms.redactedText}</p>}

      <div className="space-y-3">
        <div role="group" aria-label={t('form.lasts')} className="grid grid-cols-2 gap-2">
          {([['fixed', !temporary, 'bill'], ['temporary', temporary, 'tabby']] as const).map(([key, on, first]) => (
            <button key={key} type="button" aria-pressed={on} onClick={() => { if (!on) switchTo(first) }}
              className={`min-h-16 rounded-2xl px-2 py-2 text-center ${on ? 'bg-main font-semibold text-on-main' : 'bg-card'}`}>
              <span className="block">{t(`form.${key}`)}</span>
              <span className="block text-xs font-normal opacity-85">{t(`form.${key}Hint`)}</span>
            </button>
          ))}
        </div>
        <div role="group" aria-label={t('form.category')} className={`grid gap-2 ${temporary ? 'grid-cols-3' : 'grid-cols-4'}`}>
          {(temporary ? TEMPORARY : grid).map((value) => (
            <button key={value} type="button" aria-pressed={value === c.category} onClick={() => setCategory(value)}
              className={`flex min-h-20 min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl p-1 text-sm ${
                value === c.category ? 'font-semibold ring-2 ring-main' : ''} ${SERVICE[value] ?? 'bg-card'}`}>
              {!SERVICE[value] && <CategoryIcon category={value} />}
              <span className="line-clamp-2 text-center leading-tight">{f.option('category', value)}</span>
            </button>
          ))}
          {!temporary && <button type="button" className="min-h-20 rounded-2xl text-sm font-semibold text-main" onClick={() => setAllCategories(true)}>{t('lists.open')}</button>}
          {allCategories && (
            <ListSheet kind="category" choices={categories} value={c.category} onPick={setCategory} onClose={() => setAllCategories(false)}
              onRenamed={(from, to) => { if (from === c.category) setCategory(to) }} />
          )}
        </div>
      </div>

      {!temporary && purchaseName}

      <div>
        <label className="card block px-5 py-4 focus-within:outline-2 focus-within:outline-main">
          <span className="text-sm text-muted">{t(temporary && whole && n !== 1 ? 'form.wholeAmount' : 'form.amount')}</span>
          <span className="flex items-baseline gap-2">
            <input inputMode="decimal" value={amount} placeholder={f.num(0)} onChange={(e) => setAmount(e.target.value)}
              className="min-h-13 w-full min-w-0 bg-transparent text-4xl font-bold outline-none placeholder:text-muted/40" />
            <span className="text-muted">{f.currency}</span>
          </span>
        </label>
        {temporary && n !== 1 && (
          <div className="mt-2">
            <Segments label={t('form.amountIs')} value={whole ? 'whole' : 'each'} onChange={(v) => setWhole(v === 'whole')}
              options={[['whole', t('form.whole')], ['each', t('form.each')]]} />
          </div>
        )}
      </div>

      {temporary ? (
        <div role="group" aria-label={t('form.installments')}>
          <p className="mb-2 px-1 text-sm text-muted">{t('form.installments')}</p>
          {plan && plan.count === null && count === '' && <p className="mb-3 px-1 text-sm text-warn">{t('form.countUnknown')}</p>}
          <div className="flex flex-wrap gap-2">
            {COUNTS.map((x) => (
              <button key={x} type="button" className="chip justify-center" aria-pressed={!otherCount && count === x}
                onClick={() => { setCount(x); setOtherCount(false) }}>
                {x === '1' ? t('form.oneTime') : f.num(Number(x))}
              </button>
            ))}
            <button type="button" className="chip" aria-pressed={otherCount} onClick={() => { setOtherCount(true); setCount('') }}>{t('form.otherCount')}</button>
          </div>
          {otherCount && <div className="mt-3"><CountInput value={count} onChange={setCount} /></div>}
          {each !== null && n !== null && n > 1 && countOk && (
            <p className="mt-3 px-1">{t('form.split', { n: f.num(n), amount: f.money(each) })}</p>
          )}
        </div>
      ) : (
        <div role="group" aria-label={t('form.frequency')} className="space-y-3">
          <p className="mb-2 px-1 text-sm text-muted">{t('form.frequency')}</p>
          <div className="flex flex-wrap gap-2">
            {FREQUENCIES.map((x) => (
              <button key={x} type="button" className="chip" aria-pressed={x === c.frequency} onClick={() => set({ frequency: x })}>{t(`frequency.${x}`)}</button>
            ))}
          </div>
          {!once && (
            <Segments label={t('form.duration')} value={ongoing ? 'ongoing' : 'count'} onChange={(v) => setOngoing(v === 'ongoing')}
              options={[['ongoing', t('form.ongoing')], ['count', t('form.limited')]]} />
          )}
          {!once && !ongoing && <CountInput value={count} onChange={setCount} />}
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

      {provider}
      {spendType}
      {temporary ? purchaseName : payGroup}

      <label className="card flex min-h-16 items-center justify-between gap-3 px-5 py-3">
        <span>
          <span className="block font-semibold">{t('form.byOther')}</span>
          <span className="block text-sm text-muted">{t('form.byOtherHint')}</span>
        </span>
        <input type="checkbox" className="size-6 shrink-0 accent-main" checked={c.paidByOther ?? false}
          onChange={(e) => { set({ paidByOther: e.target.checked }); setTouched({ ...touched, payGroup: false }) }} />
      </label>

      <More label={t('form.more')}>
        {account}
        {temporary && payGroup}
        <label className="flex min-h-13 items-center justify-between gap-3">
          <span>{t('form.autoDebit')}</span>
          <input type="checkbox" className="size-6 accent-main" checked={c.autoDebit} onChange={(e) => set({ autoDebit: e.target.checked })} />
        </label>
        {notes}
      </More>

      <div className="space-y-3">
        {overlapsBudget(c, budgets) && <p role="status" className="px-1 text-sm text-warn">{t('form.overlap')}</p>}
        {draft && <Impact draft={draft} />}
        {showMissing && missing.length > 0 && (
          <p role="alert" className="px-1 text-warn">{t('form.missing', { fields: missing.join(t('comma')) })}</p>
        )}
        {existing && (
          <button type="button" className="btn w-full text-warn"
            onClick={() => {
              if (!confirm(t('form.deleteConfirm', { name: existing.name }))) return
              navigate(`/commitments?view=${bnpl ? 'bnpl' : 'fixed'}`)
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

/** Tabby and Tamara are known by their colours; other categories have an icon. */
const SERVICE: Record<string, string> = { tabby: 'bg-tabby text-tabby-ink text-base font-bold', tamara: 'bg-tamara text-tamara-ink text-base font-bold' }
const GRID = ['bill', 'subscription', 'loan', 'family', 'housing', 'savings', 'other']
const gridRank = (category: string) => GRID.indexOf(category) + 1 || 99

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

function CountInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useTranslation()
  return (
    <input className="field bg-card" inputMode="numeric" value={value} placeholder={t('form.countPlaceholder')} aria-label={t('form.countPlaceholder')}
      onChange={(e) => onChange(e.target.value)} />
  )
}

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="block"><span className="mb-2 block px-1 text-sm text-muted">{label}</span>{children}</label>
)
