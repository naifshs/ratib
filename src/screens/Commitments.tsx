import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import CommitmentSheet from '../components/CommitmentSheet'
import { cycleIndex, dueInCycle, progress, status } from '../domain/cycle'
import type { Commitment } from '../domain/types'
import { useFormat } from '../lib/format'
import { useStore } from '../store'

const FILTERS = ['all', 'tabby', 'tamara', 'loan', 'bill', 'subscription', 'archive'] as const
type Filter = (typeof FILTERS)[number]

export default function Commitments() {
  const { t } = useTranslation()
  const f = useFormat()
  const { commitments, payments, today, settings: { payday } } = useStore()
  const [filter, setFilter] = useState<Filter>('all')
  const [open, setOpen] = useState<string | null>(null)

  const inArchive = (c: Commitment) => !!c.archivedAt || status(c, today, payday) === 'finished'
  const shown = commitments
    .filter((c) => (filter === 'archive' ? inArchive(c) : !inArchive(c) && (filter === 'all' || c.category === filter)))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  const dueNow = dueInCycle(shown, payments, cycleIndex(today, payday), today, payday).reduce((x, d) => x + d.amount, 0)

  return (
    <>
      <h1 className="mb-3 text-2xl font-bold">{t('tabs.commitments')}</h1>
      <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
        {FILTERS.map((x) => (
          <button key={x} onClick={() => setFilter(x)} aria-pressed={filter === x}
            className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-semibold ${
              filter === x ? 'border-ink bg-ink text-white' : 'border-line bg-card text-muted'}`}>
            {x === 'all' || x === 'archive' ? t(`list.${x}`) : t(`filter.${x}`)}
          </button>
        ))}
      </div>
      {shown.length === 0 ? <p className="card p-4 text-muted">{t('list.empty')}</p> : (
        <>
          {filter !== 'archive' && (
            <p className="mb-3 text-sm text-muted">{t('list.monthlyTotal')}: <span className="font-semibold text-ink">{f.money(dueNow)}</span></p>
          )}
          <ul className="space-y-2">
            {shown.map((c) => {
              const p = progress(c, payments, today, payday)
              const st = c.archivedAt ? 'archived' : status(c, today, payday)
              return (
                <li key={c.id}>
                  <button className="card block w-full p-4 text-start" onClick={() => setOpen(c.id)}>
                    <span className="flex justify-between gap-3 font-semibold">
                      <span className="min-w-0 truncate">{c.name}</span>
                      <span className="shrink-0">{f.money(c.amount)}</span>
                    </span>
                    <span className="mt-0.5 flex justify-between gap-3 text-sm text-muted">
                      <span className="min-w-0 truncate">{[c.provider || t(`category.${c.category}`), t(`frequency.${c.frequency}`)].join(' · ')}</span>
                      {st !== 'active' && <span className={`shrink-0 ${st === 'last_payment' ? 'font-semibold text-teal' : ''}`}>{t(`status.${st}`)}</span>}
                    </span>
                    {p && p.total > 1 && (
                      <>
                        <span className="mt-3 block h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
                          <span className="block h-full rounded-full bg-teal" style={{ width: `${(p.done / p.total) * 100}%` }} />
                        </span>
                        <span className="mt-1.5 flex justify-between gap-3 text-sm text-muted">
                          <span>{t('list.progress', { done: f.num(p.done), total: f.num(p.total) })}</span>
                          <span>{t('list.remaining', { amount: f.money(p.remainingAmount) })}</span>
                        </span>
                      </>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
      {open && <CommitmentSheet id={open} onClose={() => setOpen(null)} />}
    </>
  )
}
