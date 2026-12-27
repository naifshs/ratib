import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import ItemSheet from '../components/ItemSheet'
import PartSheet from '../components/PartSheet'
import SalarySheet from '../components/SalarySheet'
import ScaleSheet from '../components/ScaleSheet'
import { Heading, Money } from '../components/ui'
import { cycleIndex, cycleRange, nextSalary } from '../domain/cycle'
import { round2 } from '../domain/round'
import { difference, gradeOf, itemAmount, netAt, netSalary, nextReview, recordedAt, salaryAt, upcomingRaises, usesGrade, type Review, type Salary as Update } from '../domain/salary'
import { useFormat, usePositionFormat, useSalaryFormat } from '../lib/format'
import { useStore } from '../store'

/** What is open: a new update, a new item, a recorded update, one part of the salary, or the place on the scale from a cycle */
type Open = 'new' | 'item' | Update | { part: string | null } | { scaleFrom?: number }

const RAISES = 4

export default function Salary() {
  const { t } = useTranslation()
  const hasSalary = useStore((s) => s.salaries.length > 0)
  const [open, setOpen] = useState<Open | null>(null)
  return (
    <>
      <h1 className="mb-4 px-1 text-2xl font-bold">{t('salary.title')}</h1>
      {hasSalary ? <Details onOpen={setOpen} /> : (
        <section className="card space-y-4 p-5">
          <p>{t('salary.empty')}</p>
          <button type="button" className="btn-main w-full" onClick={() => setOpen('new')}>{t('salary.add')}</button>
        </section>
      )}
      {open && <OpenSheet open={open} onClose={() => setOpen(null)} />}
    </>
  )
}

function OpenSheet({ open, onClose }: { open: Open; onClose: () => void }) {
  if (open === 'item') return <ItemSheet onClose={onClose} />
  if (open === 'new') return <SalarySheet salary={null} onClose={onClose} />
  if ('part' in open) return <PartSheet name={open.part} onClose={onClose} />
  if ('fromCycle' in open) return <SalarySheet salary={open} onClose={onClose} />
  return <ScaleSheet from={open.scaleFrom} onClose={onClose} />
}

/** The next salary with its parts, and every update of it */
function Details({ onOpen }: { onOpen: (o: Open) => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const how = useSalaryFormat()
  const place = usePositionFormat()
  const { salaries, today, settings: { payday } } = useStore()
  const month = (cycle: number) => f.month(cycleRange(cycle, payday).start)
  const now = cycleIndex(today, payday)
  const next = nextSalary(today, payday)
  const s = salaryAt(salaries, next.cycle)!
  const net = netSalary(s, next.cycle)
  const change = round2(net - netAt(salaries, next.cycle - 1))
  const current = recordedAt(salaries, now)
  const raises = upcomingRaises(salaries, next.cycle, 61).filter((r) => !r.recorded).slice(0, RAISES)
  const review = (r: Review | null) => r && t('salary.changesEvery', { every: t('salary.years', { count: r.everyYears, n: f.num(r.everyYears) }), month: month(nextReview(r, now)) })
  const parts = [
    { part: null, name: t('salary.basic'), amount: s.basic, note: [
      usesGrade(s.items) && gradeOf(s) !== s.basic && t('salary.gradeIs', { amount: f.money(gradeOf(s)) }), !s.position && review(s.review),
    ].filter(Boolean).join(' · ') },
    ...s.items.map((i) => ({
      part: i.name, name: i.name, note: [how(i, next.cycle), review(i.review)].filter(Boolean).join(' · '), amount: itemAmount(i, s, next.cycle),
    })),
  ]

  return (
    <>
      <section className="rounded-[2rem] bg-note p-6 text-note-ink">
        <p className="text-note-soft">{t('salary.month', { month: month(next.cycle) })}</p>
        <p className="mt-1 text-[2.75rem] leading-tight font-bold"><Money value={net} /></p>
        <p className="mt-1 text-note-soft">{t('salary.arrives', { date: f.weekday(next.date) })}</p>
        {change !== 0 && (
          <p className="mt-1 text-sm text-note-soft">
            {t(change > 0 ? 'salary.moreThan' : 'salary.lessThan', { amount: f.money(Math.abs(change)), month: month(next.cycle - 1) })}
          </p>
        )}
      </section>
      {s.position && (
        <button type="button" className="card mt-3 flex min-h-16 w-full items-center gap-3 px-5 py-3 text-start" onClick={() => onOpen({})}>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{place(s.position)}</span>
            <span className="block text-sm text-muted">{t('salary.scaleHint')}</span>
          </span>
          <ChevronDown size={18} className="-rotate-90 text-muted rtl:rotate-90" aria-hidden />
        </button>
      )}
      <button type="button" className="btn-main mt-3 w-full" onClick={() => onOpen('new')}>{t('salary.update')}</button>
      <p className="mt-2 px-1 text-sm text-muted">{t('salary.updateHint')}</p>

      <Heading>{t('salary.parts')}</Heading>
      <ul className="card py-1">
        {parts.map((p, i) => (
          <li key={i} className="border-b border-line">
            <button type="button" className="flex min-h-14 w-full items-center gap-3 px-5 py-2 text-start" onClick={() => onOpen(p.part === null && s.position ? {} : { part: p.part })}>
              <span className="min-w-0 flex-1">
                <span className="block">{p.name}</span>
                {p.note && <span className="block text-sm text-muted">{p.note}</span>}
              </span>
              <Money value={p.amount} className={p.amount < 0 ? 'text-warn' : ''} />
              <ChevronDown size={18} className="-rotate-90 text-muted rtl:rotate-90" aria-hidden />
            </button>
          </li>
        ))}
        <li className="flex min-h-14 items-center justify-between gap-4 px-5 font-bold"><span>{t('salary.net')}</span><Money value={net} /></li>
      </ul>
      <p className="mt-2 px-1 text-sm text-muted">{t('salary.partsHint')}</p>
      <button type="button" className="btn-soft mt-3 w-full bg-card" onClick={() => onOpen('item')}>{t('salary.addItem')}</button>

      {raises.length > 0 && (
        <>
          <Heading>{t('salary.raises')}</Heading>
          <ul className="card py-1">
            {raises.map(({ cycle, salary, delta }) => (
              <li key={cycle}>
                <button type="button" className="flex min-h-16 w-full items-center gap-3 px-5 py-2 text-start" onClick={() => onOpen({ scaleFrom: cycle })}>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{month(cycle)}</span>
                    <span className="block text-sm text-muted">
                      {[t('salary.levelN', { n: f.num(salary.position!.level) }), t('salary.stepN', { n: f.num(salary.position!.step) })].join(' · ')}
                    </span>
                  </span>
                  <span className="text-end">
                    <Money value={netSalary(salary, cycle)} className="block font-semibold" />
                    <span className="block text-sm text-main">{t('forecast.up', { amount: f.money(delta) })}</span>
                  </span>
                  <ChevronDown size={18} className="-rotate-90 text-muted rtl:rotate-90" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 px-1 text-sm text-muted">{t('salary.raisesHint')}</p>
        </>
      )}

      <Heading>{t('salary.history')}</Heading>
      <ul className="card py-1">
        {[...salaries].sort((a, b) => b.fromCycle - a.fromCycle).map((x) => {
          const diff = difference(salaries, x)
          return (
            <li key={x.fromCycle}>
              <button type="button" className="flex min-h-16 w-full items-center gap-3 px-5 py-2 text-start" onClick={() => onOpen(x)}>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{t('salary.from', { month: month(x.fromCycle) })}</span>
                  <span className="block text-sm text-muted">
                    {[t(`salary.reason.${x.reason}`), x === current ? t('salary.current') : x.fromCycle > now && t('salary.coming')].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="text-end">
                  <Money value={netSalary(x, x.fromCycle)} className="block font-semibold" />
                  {!!diff && (
                    <span className={`block text-sm ${diff > 0 ? 'text-main' : 'text-warn'}`}>
                      {t(diff > 0 ? 'forecast.up' : 'forecast.down', { amount: f.money(Math.abs(diff)) })}
                    </span>
                  )}
                </span>
                <ChevronDown size={18} className="-rotate-90 text-muted rtl:rotate-90" aria-hidden />
              </button>
            </li>
          )
        })}
      </ul>
    </>
  )
}
