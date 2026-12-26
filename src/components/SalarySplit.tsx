import { useTranslation } from 'react-i18next'
import type { DueItem } from '../domain/cycle'
import { TIGHT } from '../domain/forecast'
import { isBnpl } from '../domain/summary'
import { useFormat } from '../lib/format'
import { Money } from './ui'

const GROUPS = ['bnpl', 'loan', 'housing', 'family', 'bills', 'rest'] as const
const groupOf = (d: DueItem): (typeof GROUPS)[number] => {
  const { category } = d.commitment
  if (isBnpl(d.commitment)) return 'bnpl'
  if (category === 'loan' || category === 'housing' || category === 'family') return category
  return category === 'bill' || category === 'subscription' ? 'bills' : 'rest'
}
const FILL = {
  bnpl: 'bg-bnpl', loan: 'bg-loan', housing: 'bg-housing', family: 'bg-family', bills: 'bg-bills', rest: 'bg-rest',
  budget: 'bg-budget', free: 'bg-sunk',
}

/** One bar for the whole salary. The list under it carries the names and amounts. */
export default function SalarySplit({ due, budget, free, committedPct, savings }: {
  due: DueItem[]; budget: number; free: number; committedPct: number; savings: { target: number; short: number }
}) {
  const { t } = useTranslation()
  const f = useFormat()
  const parts = [
    ...GROUPS.map((key) => ({ key, value: due.filter((d) => groupOf(d) === key).reduce((x, d) => x + d.amount, 0) })),
    { key: 'budget' as const, value: budget },
    { key: 'free' as const, value: Math.max(0, free) },
  ].filter((p) => p.value > 0)

  return (
    <section className="card p-5">
      <div className="flex h-5 gap-0.5 overflow-hidden rounded-lg" aria-hidden>
        {parts.map((p) => <div key={p.key} className={`min-w-1 ${FILL[p.key]}`} style={{ flexGrow: p.value, flexBasis: 0 }} />)}
      </div>
      <ul className="mt-4 space-y-2.5">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-3">
            <span aria-hidden className={`size-3 shrink-0 rounded-full ${FILL[p.key]} ${p.key === 'free' ? 'ring-1 ring-muted/50 ring-inset' : ''}`} />
            <span className="flex-1">{t(`split.${p.key}`)}</span>
            <Money value={p.value} />
          </li>
        ))}
      </ul>
      <p className={`mt-4 text-sm ${committedPct >= TIGHT ? 'text-warn' : 'text-muted'}`}>{t('home.committedPct', { pct: f.pct(committedPct) })}</p>
      {savings.target > 0 && (
        <p className={`mt-1 text-sm ${savings.short ? 'text-warn' : 'text-muted'}`}>
          {t(savings.short ? 'home.savingsShort' : 'home.savingsOk', { target: f.money(savings.target), amount: f.money(savings.short) })}
        </p>
      )}
    </section>
  )
}
