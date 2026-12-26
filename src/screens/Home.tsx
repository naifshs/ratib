import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import CommitmentSheet from '../components/CommitmentSheet'
import DueRow from '../components/DueRow'
import { cycleIndex, daysBetween, missedItems, type DueItem } from '../domain/cycle'
import { summarize } from '../domain/summary'
import { useFormat } from '../lib/format'
import { useStore } from '../store'

/** Items paid together form one group; the rest stand alone. Order follows the first due date. */
function group(due: DueItem[]) {
  const groups = new Map<string, DueItem[]>()
  for (const d of due) {
    const key = d.commitment.payGroup.trim() || `id:${d.commitment.id}`
    groups.set(key, [...(groups.get(key) ?? []), d])
  }
  return [...groups]
}

export default function Home() {
  const { t } = useTranslation()
  const f = useFormat()
  const state = useStore()
  const { today, settings, pay, unpay } = state
  const [open, setOpen] = useState<string | null>(null)
  const cycle = cycleIndex(today, settings.payday)
  const s = summarize(state, cycle, today)
  const missed = missedItems(state.commitments, state.payments, today, settings.payday)
  const length = daysBetween(s.range.start, s.range.nextPayday)
  const paidCount = s.due.filter((d) => d.paid).length

  function toggleGroup(items: DueItem[]) {
    const unpaid = items.filter((d) => !d.paid)
    if (unpaid.length) {
      void pay(unpaid.map((d) => ({ commitmentId: d.commitment.id, cycleIndex: d.cycle, actualAmount: d.commitment.amount })))
    } else {
      void unpay(items.flatMap((d) => (d.payment ? [d.payment.id] : [])))
    }
  }

  return (
    <>
      <header className="mb-3 flex items-baseline justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('app')}</h1>
        <p className="text-sm text-muted">{f.date(s.range.start)} – {f.date(s.range.end)}</p>
      </header>

      {settings.netSalary === 0 && (
        <div className="card mb-3 p-4">
          <p className="text-warn">{t('home.setSalary')}</p>
          <Link to="/settings" className="flex min-h-11 items-center font-semibold text-teal">{t('home.openSettings')}</Link>
        </div>
      )}

      <section className="rounded-3xl bg-ink p-5 text-white">
        <p className="text-sm text-white/75">{t('home.free')}</p>
        <p className={`text-4xl font-bold ${s.freeMoney < 0 ? 'text-orange' : ''}`}>{f.money(s.freeMoney)}</p>
        <p className="mt-1">
          <span className="font-semibold text-orange">{f.money(s.dailyAllowance)}</span>{' '}
          <span className="text-white/75">{t('home.perDay')}</span>
        </p>
        {/* The cycle from payday to payday: the dot is today */}
        <div className="relative mt-5 h-1.5 rounded-full bg-white/20" aria-hidden>
          <div className="absolute inset-y-0 start-0 rounded-full bg-orange" style={{ width: `${((length - s.daysLeft) / length) * 100}%` }} />
          <div className="absolute top-1/2 size-4 -translate-y-1/2 rounded-full border-4 border-ink bg-orange"
            style={{ insetInlineStart: `calc(${((length - s.daysLeft) / length) * 100}% - 8px)` }} />
        </div>
        <p className="mt-3 text-sm text-white/75">{t('home.daysToPayday', { count: s.daysLeft, n: f.num(s.daysLeft) })}</p>
      </section>

      <section className="card mt-3 p-4">
        <dl className="space-y-2">
          <Line label={t('home.salary')} value={f.money(settings.netSalary)} />
          <Line label={t('home.commitments')} value={f.money(-s.committed)} />
          <Line label={t('home.budgets')} value={f.money(-s.cashAvailable)} />
          {s.unbudgetedSpending !== 0 && <Line label={t('home.unbudgeted')} value={f.money(-s.unbudgetedSpending)} />}
        </dl>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-line" aria-hidden>
          <div className={`h-full rounded-full ${s.committedPct >= 0.9 ? 'bg-warn' : 'bg-teal'}`} style={{ width: `${Math.min(100, s.committedPct * 100)}%` }} />
        </div>
        <p className={`mt-2 text-sm ${s.committedPct >= 0.9 ? 'text-warn' : 'text-muted'}`}>{t('home.committedPct', { pct: f.pct(s.committedPct) })}</p>
      </section>

      {missed.length > 0 && (
        <section className="mt-6">
          <h2 className="text-lg font-bold">{t('home.missed')}</h2>
          <p className="mb-2 text-sm text-muted">{t('home.missedHint')}</p>
          <ul className="card divide-y divide-line">
            {missed.map((d) => (
              <DueRow key={`${d.commitment.id}-${d.cycle}`} item={d} onOpen={() => setOpen(d.commitment.id)} />
            ))}
          </ul>
        </section>
      )}

      <div className="mt-6 mb-2 flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-bold">{t('home.due')}</h2>
        {s.due.length > 0 && <p className="text-sm text-muted">{t('home.paidOf', { paid: f.num(paidCount), total: f.num(s.due.length) })}</p>}
      </div>
      {s.due.length === 0 && <p className="card p-4 text-muted">{t('home.nothingDue')}</p>}
      <div className="space-y-2">
        {group(s.due).map(([key, items]) => {
          const allPaid = items.every((d) => d.paid)
          return (
            <div key={key} className="card">
              {items.length > 1 && (
                <div className="flex items-center justify-between gap-3 border-b border-line ps-4">
                  <p className="min-w-0 truncate text-sm font-semibold">
                    <bdi>{key}</bdi> · {f.money(items.reduce((x, d) => x + d.amount, 0))}
                  </p>
                  {!items.every((d) => d.autoPaid) && (
                    <button className="min-h-11 shrink-0 px-4 text-sm font-semibold text-teal" onClick={() => toggleGroup(items)}>
                      {t(allPaid ? 'home.undoAll' : 'home.payAll')}
                    </button>
                  )}
                </div>
              )}
              <ul className="divide-y divide-line">
                {items.map((d) => <DueRow key={d.commitment.id} item={d} onOpen={() => setOpen(d.commitment.id)} />)}
              </ul>
            </div>
          )
        })}
      </div>
      {open && <CommitmentSheet id={open} onClose={() => setOpen(null)} />}
    </>
  )
}

const Line = ({ label, value }: { label: string; value: string }) => (
  <div className="flex justify-between gap-3"><dt className="text-muted">{label}</dt><dd className="font-semibold">{value}</dd></div>
)
