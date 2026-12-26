import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { cycleIndex, cycleRange, lastDueDate, totalCost, unpaidCycles } from '../domain/cycle'
import { overlapsBudget, summarize } from '../domain/summary'
import { CATEGORIES, FREQUENCIES, SPEND_TYPES, type Commitment } from '../domain/types'
import { useFormat } from '../lib/format'
import { parseAmount } from '../lib/number'
import { useStore } from '../store'

const blank = (today: string): Commitment => ({
  id: crypto.randomUUID(), name: '', category: 'bill', provider: '', spendType: 'other', frequency: 'monthly',
  amount: 0, installments: null, firstDueDate: today, autoDebit: false, account: '', payGroup: '', notes: '', archivedAt: null,
  createdAt: new Date().toISOString(),
})

export default function CommitmentForm() {
  const { id } = useParams()
  const { t } = useTranslation()
  const f = useFormat()
  const navigate = useNavigate()
  const state = useStore()
  const { commitments, budgets, today, saveCommitment, deleteCommitment } = state
  const existing = commitments.find((c) => c.id === id)
  const [c, setC] = useState(() => existing ?? blank(today))
  const [amount, setAmount] = useState(existing ? String(existing.amount) : '')
  const [count, setCount] = useState(String(existing?.installments ?? ''))
  const [ongoing, setOngoing] = useState(existing ? existing.installments === null : true)
  const [showInvalid, setShowInvalid] = useState(false)
  const [busy, setBusy] = useState(false)
  if (id && !existing) return <Navigate to="/commitments" replace />

  const set = (change: Partial<Commitment>) => setC({ ...c, ...change })
  const once = c.frequency === 'one_time'
  const value = parseAmount(amount)
  const n = once ? 1 : ongoing ? null : parseAmount(count)
  const countOk = n === null ? ongoing : Number.isInteger(n) && n >= 1 && n <= 1200
  const draft: Commitment | null =
    value !== null && value > 0 && /^\d{4}-\d{2}-\d{2}$/.test(c.firstDueDate) && countOk
      ? { ...c, name: c.name.trim(), payGroup: c.payGroup.trim(), amount: value, installments: n } : null

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!draft?.name) return setShowInvalid(true)
    setBusy(true)
    const ok = await saveCommitment(draft)
    setBusy(false)
    if (ok) navigate('/commitments')
  }

  const values = (key: 'provider' | 'account' | 'payGroup' | 'spendType') =>
    [...new Set(commitments.map((x) => x[key]).filter(Boolean))].sort()
  const spendTypes = [...new Set([...SPEND_TYPES, ...budgets.map((b) => b.spendType), ...values('spendType'), c.spendType])]

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <h1 className="text-2xl font-bold">{t(existing ? 'form.edit' : 'form.add')}</h1>
      <Field label={t('form.name')}>
        <input className="field" value={c.name} maxLength={200} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('form.amount')}>
          <input className="field" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label={t('form.firstDueDate')}>
          <input className="field min-w-0 appearance-none" type="date" value={c.firstDueDate} onChange={(e) => set({ firstDueDate: e.target.value })} />
        </Field>
        <Field label={t('form.category')}>
          <select className="field" value={c.category} onChange={(e) => set({ category: e.target.value as Commitment['category'] })}>
            {CATEGORIES.map((x) => <option key={x} value={x}>{t(`category.${x}`)}</option>)}
          </select>
        </Field>
        <Field label={t('form.spendType')}>
          <select className="field" value={c.spendType} onChange={(e) => set({ spendType: e.target.value })}>
            {spendTypes.map((x) => <option key={x} value={x}>{f.spend(x)}</option>)}
          </select>
        </Field>
        <Field label={t('form.frequency')}>
          <select className="field" value={c.frequency} onChange={(e) => set({ frequency: e.target.value as Commitment['frequency'] })}>
            {FREQUENCIES.map((x) => <option key={x} value={x}>{t(`frequency.${x}`)}</option>)}
          </select>
        </Field>
        {!once && !ongoing && (
          <Field label={t('form.installments')}>
            <input className="field" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} />
          </Field>
        )}
      </div>
      {!once && <Toggle label={t('form.ongoing')} checked={ongoing} onChange={setOngoing} />}
      <Toggle label={t('form.autoDebit')} checked={c.autoDebit} onChange={(autoDebit) => set({ autoDebit })} />

      <details className="card">
        <summary className="flex min-h-12 cursor-pointer items-center px-4 font-semibold">{t('form.more')}</summary>
        <div className="space-y-4 p-4 pt-0">
          {(['provider', 'account', 'payGroup'] as const).map((key) => (
            <Field key={key} label={t(`form.${key}`)} hint={key === 'payGroup' ? t('form.payGroupHint') : undefined}>
              <input className="field" list={`list-${key}`} value={c[key]} onChange={(e) => set({ [key]: e.target.value })} />
              <datalist id={`list-${key}`}>{values(key).map((x) => <option key={x} value={x} />)}</datalist>
            </Field>
          ))}
          <Field label={t('form.notes')}>
            <textarea className="field py-2" rows={3} value={c.notes} onChange={(e) => set({ notes: e.target.value })} />
          </Field>
        </div>
      </details>

      {overlapsBudget(c, budgets) && <p role="status" className="text-sm text-warn">{t('form.overlap')}</p>}
      {draft && <Impact draft={draft} />}
      {showInvalid && !draft?.name && <p role="alert" className="text-sm text-warn">{t('form.invalid')}</p>}
      <button className="btn-main w-full" disabled={busy}>{t('save')}</button>
      {existing && (
        <button type="button" className="btn w-full text-warn" disabled={busy}
          onClick={async () => {
            if (!confirm(t('form.deleteConfirm', { name: existing.name }))) return
            if (await deleteCommitment(existing.id)) navigate('/commitments')
          }}>
          {t('form.delete')}
        </button>
      )}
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
    <section aria-live="polite" className="rounded-2xl bg-ink p-4 text-white">
      <h2 className="text-sm text-white/75">{t('impact.title', { month: f.month(cycleRange(cycle, payday).start) })}</h2>
      <dl className="mt-3 grid grid-cols-2 gap-3">
        <Stat label={t('impact.before')} value={f.money(before)} />
        <Stat label={t('impact.after')} value={f.money(after)} strong />
        <Stat label={t('impact.total')} value={total === null ? t('impact.none') : f.money(total)} />
        <Stat label={t('impact.last')} value={last ? f.fullDate(last) : t('impact.none')} />
      </dl>
    </section>
  )
}

const Stat = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <div><dt className="text-sm text-white/75">{label}</dt><dd className={`text-lg font-semibold ${strong ? 'text-orange' : ''}`}>{value}</dd></div>
)

const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <label className="block min-w-0 space-y-1">
    <span className="text-sm text-muted">{label}</span>
    {children}
    {hint && <span className="block text-sm text-muted">{hint}</span>}
  </label>
)

const Toggle = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="card flex min-h-12 items-center justify-between gap-3 px-4">
    <span>{label}</span>
    <input type="checkbox" className="size-5 accent-teal" checked={checked} onChange={(e) => onChange(e.target.checked)} />
  </label>
)
