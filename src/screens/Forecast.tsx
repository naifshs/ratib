import { ChevronDown, TrendingDown, TrendingUp } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import ForecastChart from '../components/ForecastChart'
import { Tile } from '../components/look'
import { Heading, Money, Sheet } from '../components/ui'
import { cycleIndex, cycleRange } from '../domain/cycle'
import { forecast, TIGHT, upcomingChanges, type ForecastCycle } from '../domain/forecast'
import { difference } from '../domain/salary'
import { round2 } from '../domain/summary'
import { useFormat } from '../lib/format'
import { useStore } from '../store'

const FIRST_CHANGES = 5

export default function Forecast() {
  const { t } = useTranslation()
  const f = useFormat()
  const { settings, salaries, commitments, payments, budgets, expenses, today } = useStore()
  const { payday } = settings
  const cycles = useMemo(() => forecast({ settings, salaries, commitments, payments, budgets, expenses }, today),
    [settings, salaries, commitments, payments, budgets, expenses, today])
  const [selected, setSelected] = useState(0)
  const [open, setOpen] = useState<ForecastCycle | null>(null)
  const [allChanges, setAllChanges] = useState(false)
  const at = cycles[selected]!
  const tight = cycles.filter((c) => c.tight)
  const years = [...new Set(cycles.map((c) => c.start.slice(0, 4)))]

  const changes = upcomingChanges(commitments, today, payday)
  const now = cycleIndex(today, payday)
  const raises = salaries.filter((s) => s.fromCycle > now && s.fromCycle < now + cycles.length).map((s) => ({ cycle: s.fromCycle, delta: difference(salaries, s) ?? 0 }))
  const months = [...new Set([...raises, ...changes].map((c) => c.cycle))].sort((a, b) => a - b).map((cycle) => ({
    cycle, raise: raises.find((r) => r.cycle === cycle)?.delta, list: changes.filter((c) => c.cycle === cycle),
  }))

  return (
    <>
      <h1 className="mb-4 px-1 text-2xl font-bold">{t('tabs.forecast')}</h1>

      <section className="card p-5">
        <div className="flex items-start justify-between gap-3" aria-live="polite">
          <div>
            <h2 className="font-semibold">{t('home.cycle', { month: f.month(at.start) })}</h2>
            <p className={`mt-1 text-3xl font-bold ${at.freeMoney < 0 ? 'text-warn' : ''}`}><Money value={Math.abs(at.freeMoney)} /></p>
            <p className={`text-sm ${at.freeMoney < 0 ? 'text-warn' : 'text-muted'}`}>{t(at.freeMoney < 0 ? 'forecast.short' : 'home.free')}</p>
          </div>
          <div className="text-end">
            <p className="text-sm text-muted">{t('forecast.committed')}</p>
            <p className="mt-1 text-lg font-semibold"><Money value={at.committed} /></p>
            {at.netSalary > 0 && <p className={`text-sm ${at.tight ? 'text-warn' : 'text-muted'}`}>{t('forecast.ofSalary', { pct: f.pct(at.committedPct) })}</p>}
          </div>
        </div>
        <div className="mt-5"><ForecastChart cycles={cycles} selected={selected} onSelect={setSelected} /></div>
        <button type="button" className="btn-soft mt-4 w-full" onClick={() => setOpen(at)}>{t('forecast.details', { month: f.month(at.start) })}</button>
      </section>
      {salaries.length > 0 && (
        <p className={`mt-3 px-1 ${tight.length ? 'text-warn' : 'text-muted'}`}>
          {tight.length
            ? t('forecast.tightCount', { count: tight.length, n: f.num(tight.length), pct: f.pct(TIGHT), month: f.month(tight[0]!.start) })
            : t('forecast.noTight', { pct: f.pct(TIGHT) })}
        </p>
      )}

      <Heading>{t('forecast.changes')}</Heading>
      {months.length === 0 && <p className="card p-5 text-muted">{t('forecast.noChanges')}</p>}
      {months.length > 0 && (
        <ul className="card py-2">
          {(allChanges ? months : months.slice(0, FIRST_CHANGES)).map(({ cycle, raise, list }) => (
            <li key={cycle} className="border-b border-line px-5 py-3 last:border-0">
              <p className="text-sm text-muted">{f.month(cycleRange(cycle, payday).start)}</p>
              {!!raise && (
                <p className="mt-1.5 flex items-center gap-3 font-semibold">
                  {raise > 0 ? <TrendingUp size={18} className="shrink-0 text-main" aria-hidden /> : <TrendingDown size={18} className="shrink-0 text-warn" aria-hidden />}
                  <span className="flex-1">{t('salary.title')}</span>
                  <span>{t(raise > 0 ? 'forecast.up' : 'forecast.down', { amount: f.money(Math.abs(raise)) })}</span>
                </p>
              )}
              {list.map(({ commitment: c, delta }) => {
                const Icon = delta > 0 ? TrendingUp : TrendingDown
                return (
                  <p key={c.id} className="mt-1.5 flex items-center gap-3">
                    <Icon size={18} strokeWidth={2} className={`shrink-0 ${delta > 0 ? 'text-warn' : 'text-main'}`} aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{c.name}</span>
                    <span className="shrink-0">
                      {t(delta > 0 ? 'forecast.up' : 'forecast.down', { amount: f.money(Math.abs(delta)) })}
                      {c.frequency !== 'monthly' && <span className="text-sm text-muted"> · {t(`frequency.${c.frequency}`)}</span>}
                    </span>
                  </p>
                )
              })}
            </li>
          ))}
        </ul>
      )}
      {months.length > FIRST_CHANGES && !allChanges && (
        <button type="button" className="btn-soft mt-3 w-full" onClick={() => setAllChanges(true)}>{t('forecast.allChanges')}</button>
      )}

      <Heading>{t('forecast.all')}</Heading>
      <div className="space-y-2">
        {years.map((year, i) => (
          <details key={year} className="card group" open={i === 0}>
            <summary className="flex min-h-14 cursor-pointer items-center px-5 font-semibold">
              <span className="flex-1">{f.year(`${year}-01-01`)}</span>
              <ChevronDown size={18} className="text-muted group-open:rotate-180" aria-hidden />
            </summary>
            <table className="w-full tabular-nums">
              <thead className="text-sm text-muted">
                <tr>
                  <th scope="col" className="py-1 ps-5 text-start font-normal">{t('forecast.cycle')}</th>
                  <th scope="col" className="py-1 text-end font-normal">{t('forecast.committed')}</th>
                  <th scope="col" className="py-1 pe-5 text-end font-normal">{t('home.free')}</th>
                </tr>
              </thead>
              <tbody>
                {cycles.filter((c) => c.start.startsWith(year)).map((c) => (
                  <tr key={c.cycle} className="border-t border-line">
                    <th scope="row" className="p-0 text-start font-normal">
                      <button type="button" className="min-h-12 w-full ps-5 text-start font-semibold text-main" onClick={() => setOpen(c)}>{f.monthOnly(c.start)}</button>
                    </th>
                    <td className={`text-end ${c.tight ? 'text-warn' : ''}`}>
                      {f.num(c.committed)}
                      {c.tight && <span className="block text-xs">{f.pct(c.committedPct)}</span>}
                    </td>
                    <td className={`pe-5 text-end ${c.freeMoney < 0 ? 'text-warn' : ''}`}>{f.num(c.freeMoney)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        ))}
      </div>
      {open && <CycleSheet at={open} onClose={() => setOpen(null)} />}
    </>
  )
}

/** Where the salary of one cycle goes */
function CycleSheet({ at, onClose }: { at: ForecastCycle; onClose: () => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const rows: [string, number][] = [
    [t('settings.salary'), at.netSalary], [t('forecast.committed'), at.committed], [t('split.budget'), at.cashAvailable], [t('home.free'), at.freeMoney],
  ]
  return (
    <Sheet title={t('home.cycle', { month: f.month(at.start) })} onClose={onClose}>
      {() => (
        <>
          <dl className="space-y-2.5 rounded-2xl bg-sunk p-4">
            {rows.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 last:font-semibold"><dt>{k}</dt><dd className={v < 0 ? 'text-warn' : ''}><Money value={round2(v)} /></dd></div>
            ))}
          </dl>
          <ul className="mt-4">
            {[...at.due].sort((a, b) => b.amount - a.amount).map((d) => (
              <li key={d.commitment.id} className="flex min-h-15 items-center gap-3 border-b border-line py-2 last:border-0">
                <Tile category={d.commitment.category} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{d.commitment.name}</span>
                  <span className="block text-sm text-muted">{f.date(d.dueDate)}{d.payment && ` · ${t('sms.alreadyPaid')}`}</span>
                </span>
                <Money value={d.amount} />
              </li>
            ))}
          </ul>
          {at.due.length === 0 && <p className="py-5 text-muted">{t('home.nothingDue')}</p>}
        </>
      )}
    </Sheet>
  )
}
