import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import CommitmentSheet from '../components/CommitmentSheet'
import { CategoryIcon, Tile } from '../components/look'
import { Heading, Money, Segments } from '../components/ui'
import { cycleIndex, dueInCycle, lastDueDate, progress, status, unpaidCycles, dueDate, toISO } from '../domain/cycle'
import { BUILT_IN, isActive } from '../domain/options'
import { isBnpl } from '../domain/summary'
import type { Commitment } from '../domain/types'
import { useFormat } from '../lib/format'
import { useStore } from '../store'

const VIEWS = ['fixed', 'bnpl', 'archive'] as const
type View = (typeof VIEWS)[number]

export default function Commitments() {
  const { t } = useTranslation()
  const f = useFormat()
  const { commitments, payments, today, settings: { payday } } = useStore()
  const [params, setParams] = useSearchParams()
  const [open, setOpen] = useState<string | null>(null)
  const view = VIEWS.find((v) => v === params.get('view')) ?? 'fixed'
  const cycle = cycleIndex(today, payday)

  const active = commitments.filter((c) => isActive(c, today, payday))
  const shown = view === 'archive' ? commitments.filter((c) => !isActive(c, today, payday))
    : active.filter((c) => isBnpl(c) === (view === 'bnpl'))
  const next = (c: Commitment) => {
    const n = unpaidCycles(c, payments, today, payday, 1)[0]
    return n === undefined ? '9999' : dueDate(c, n, payday)
  }
  const dueNow = (list: Commitment[]) => dueInCycle(list, payments, cycle, today, payday).reduce((x, d) => x + d.amount, 0)
  const order = view === 'bnpl' ? ['tabby', 'tamara'] : [...BUILT_IN.category]
  const rank = (category: string) => (order.indexOf(category) + 1 || 99)
  const sections = view === 'archive' ? [['', shown] as const]
    : [...new Set(shown.map((c) => c.category))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
      .map((category) => [category, shown.filter((c) => c.category === category)] as const)

  return (
    <>
      <h1 className="mb-4 px-1 text-2xl font-bold">{t('tabs.commitments')}</h1>
      <Segments label={t('tabs.commitments')} value={view} onChange={(v: View) => setParams({ view: v }, { replace: true })}
        options={VIEWS.map((v) => [v, t(`list.${v}`)])} />

      {view === 'bnpl' && shown.length > 0 && (
        <div className="mt-4 grid grid-cols-2 gap-3">
          {(['tabby', 'tamara'] as const).map((service) => {
            const list = shown.filter((c) => c.category === service)
            const remaining = list.reduce((x, c) => x + (progress(c, payments, today, payday)?.remainingAmount ?? 0), 0)
            return (
              <div key={service} className={`rounded-3xl p-4 ${service === 'tabby' ? 'bg-tabby text-tabby-ink' : 'bg-tamara text-tamara-ink'}`}>
                <p className="font-bold">{t(`category.${service}`)}</p>
                <p className="mt-3 text-sm">{t('list.remainingTotal')}</p>
                <Money value={remaining} className="text-xl font-bold" />
                <p className="mt-2 text-sm">{t('list.thisCycle')}</p>
                <Money value={dueNow(list)} className="font-semibold" />
              </div>
            )
          })}
        </div>
      )}

      {shown.length === 0 && <p className="card mt-4 p-5 text-muted">{t(`list.empty_${view}`)}</p>}
      {sections.map(([category, list]) => list.length > 0 && (
        <section key={category}>
          {category ? (
            <Heading end={<>{t('list.thisCycle')} <Money value={dueNow(list)} /></>}>
              <span className="flex items-center gap-2">
                {view === 'fixed' && <CategoryIcon category={category} size={19} />}{f.option('category', category)}
              </span>
            </Heading>
          ) : <div className="h-4" />}
          <ul className="card py-1">
            {[...list].sort((a, b) => (view === 'archive' ? endOf(b, payday).localeCompare(endOf(a, payday)) : next(a).localeCompare(next(b)))
              || a.name.localeCompare(b.name)).map((c) => (
              <li key={c.id}><Row c={c} tile={view === 'archive'} next={next(c)} onOpen={() => setOpen(c.id)} /></li>
            ))}
          </ul>
        </section>
      ))}
      {open && <CommitmentSheet id={open} onClose={() => setOpen(null)} />}
    </>
  )
}

/** When a commitment in the archive stopped */
const endOf = (c: Commitment, payday: number) => (c.archivedAt ? toISO(new Date(c.archivedAt)) : lastDueDate(c, payday) ?? '')

function Row({ c, tile, next, onOpen }: { c: Commitment; tile: boolean; next: string; onOpen: () => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const { payments, messages, today, settings: { payday } } = useStore()
  /** recorded from a message, and still to be completed by the user */
  const waits = messages.some((m) => m.id === c.id && m.status === 'pending')
  const p = progress(c, payments, today, payday)
  const st = status(c, today, payday)
  const sub = tile ? `${t(c.archivedAt ? 'status.archived' : 'status.finished')} · ${f.month(endOf(c, payday))}`
    : [
        st === 'not_started' ? t(c.installments === 1 ? 'list.payOn' : 'list.starts', { date: next.slice(0, 4) === today.slice(0, 4) ? f.date(next) : f.fullDate(next) })
          : next === '9999' ? t('list.settled') : t('list.next', { date: f.date(next) }),
        c.paidByOther && t('item.byOther'), c.provider !== c.name && c.provider,
      ].filter(Boolean).join(' · ')
  return (
    <button type="button" className="flex min-h-16 w-full items-center gap-3 px-5 py-3 text-start" onClick={onOpen}>
      {tile && <Tile category={c.category} />}
      <span className="min-w-0 flex-1">
        <span className="flex justify-between gap-3 font-semibold">
          <span className="min-w-0 truncate">{c.name}</span>
          <Money value={c.amount} />
        </span>
        <span className="flex justify-between gap-3 text-sm text-muted">
          <span className="min-w-0 truncate">{waits && <span className="font-semibold text-warn">{t('sms.complete')} · </span>}{sub}</span>
          {p && p.total > 1 && <span className="shrink-0">{t('list.progress', { done: f.num(p.done), total: f.num(p.total) })}</span>}
        </span>
        {p && p.total > 1 && !tile && (
          <span className="mt-2 block h-1 overflow-hidden rounded-full bg-sunk" aria-hidden>
            <span className="block h-full rounded-full bg-main" style={{ width: `${(p.done / p.total) * 100}%` }} />
          </span>
        )}
      </span>
    </button>
  )
}
