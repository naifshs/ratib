import { ArrowLeftRight, CalendarClock, ChevronDown, MessageSquareText, PencilLine } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import CommitmentSheet from '../components/CommitmentSheet'
import DueRow from '../components/DueRow'
import LateSheet from '../components/LateSheet'
import { ExpenseSheet } from '../components/ExpenseForm'
import Guilloche from '../components/Guilloche'
import { Tile } from '../components/look'
import PayButton from '../components/PayButton'
import SalarySplit from '../components/SalarySplit'
import TransferSheet from '../components/TransferSheet'
import { Heading, Money } from '../components/ui'
import { cycleIndex, cycleRange, daysBetween, missedItems, salaryDate, type DueItem } from '../domain/cycle'
import { expectedChanges } from '../domain/salary'
import { listOptions } from '../domain/options'
import { round2, savings, summarize } from '../domain/summary'
import { mainAccount, transfers } from '../domain/transfers'
import { useFormat } from '../lib/format'
import { usePay } from '../lib/pay'
import { useStore } from '../store'

/** Items paid together form one group; the rest stand alone. Order follows the first due date. */
function group(due: DueItem[]) {
  const groups = new Map<string, DueItem[]>()
  for (const d of due) {
    const key = d.commitment.payGroup || `id:${d.commitment.id}`
    groups.set(key, [...(groups.get(key) ?? []), d])
  }
  return [...groups]
}
const total = (items: DueItem[]) => items.reduce((x, d) => x + d.amount, 0)

export default function Home() {
  const { t } = useTranslation()
  const f = useFormat()
  const state = useStore()
  const { today, settings: { payday, savingsTargetPct, language, mainAccount: chosenAccount } } = state
  const [open, setOpen] = useState<string | null>(null)
  const [spending, setSpending] = useState(false)
  const [transferTo, setTransferTo] = useState<string | null>(null)
  const cycle = cycleIndex(today, payday)
  const s = summarize(state, cycle, today)
  const missed = missedItems(state.commitments, state.payments, today, payday).filter((d) => !d.paid)
  const [late, setLate] = useState<DueItem | null>(null)
  const unpaid = s.due.filter((d) => !d.paid)
  const paid = [...s.late, ...s.due.filter((d) => d.paid)]
  const waiting = state.messages.filter((m) => m.status === 'pending').length
  // On a Saturday payday the cycle has started but its own salary comes on Sunday.
  const nextPay = [cycle, cycle + 1].map((c) => salaryDate(c, payday)).find((d) => d >= today)!
  const days = daysBetween(today, nextPay)
  const length = daysBetween(s.range.start, s.range.nextPayday)
  const short = s.freeMoney < 0
  const main = mainAccount(state.commitments, chosenAccount)
  const moves = transfers(s.due, main)
  const move = moves.find((x) => x.account === transferTo)
  const expected = expectedChanges(state.salaries, today, payday)

  return (
    <>
      <h1 className="mb-4 px-1 text-2xl font-bold">{t('home.cycle', { month: f.monthOnly(s.range.start) })}</h1>

      {s.netSalary === 0 && (
        <div className="card mb-3 p-5">
          <p className="text-warn">{t('home.setSalary')}</p>
          <Link to="/salary" className="flex min-h-11 items-center font-semibold text-main">{t('salary.add')}</Link>
        </div>
      )}

      <section className="overflow-hidden rounded-[2rem] bg-note text-note-ink">
        <div className="px-6 pt-6">
          <p className="text-note-soft">{t(short ? 'home.short' : 'home.free')}</p>
          <p className="mt-1 text-[2.75rem] leading-tight font-bold"><Money value={Math.abs(s.freeMoney)} /></p>
          {!short && (
            <p className="mt-1 text-note-soft">
              <Money value={s.dailyAllowance} className="font-semibold text-gold" /> {t('home.perDay')}
            </p>
          )}
          {s.unbudgetedSpending > 0 && (
            <p className="mt-1 text-sm text-note-soft">{t('home.unbudgeted', { amount: f.money(s.unbudgetedSpending) })}</p>
          )}
        </div>
        <div className="mt-4"><Guilloche gone={daysBetween(s.range.start, today) / length} rtl={language === 'ar'} /></div>
        <div className="flex items-end justify-between gap-3 px-6 pt-2 pb-5 text-sm">
          <span className="text-note-soft">{f.date(s.range.start)}</span>
          <span className="text-end">
            <span className="block text-note-soft">{t('home.nextSalary')}</span>
            <span className="font-semibold">{f.weekday(nextPay)} · {t('days', { count: days, n: f.num(days) })}</span>
          </span>
        </div>
      </section>

      {moves.map((x) => (
        <button key={x.account} type="button" className="card mt-3 flex min-h-16 w-full items-center gap-3 px-5 py-3 text-start" onClick={() => setTransferTo(x.account)}>
          <ArrowLeftRight size={22} strokeWidth={1.8} className="shrink-0 text-main" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{t('transfer.to', { account: x.account })}</span>
            <span className="block text-sm text-muted">{t('home.items', { count: x.items.length, n: f.num(x.items.length) })}</span>
          </span>
          <Money value={x.total} className="text-lg font-semibold" />
          <ChevronDown size={18} className="-rotate-90 text-muted rtl:rotate-90" aria-hidden />
        </button>
      ))}

      <section className="card mt-3 flex items-center gap-2 pe-3">
        <Link to="/spending" className="min-w-0 flex-1 py-3 ps-5">
          <span className="block font-semibold">{t('spending.title')}</span>
          <span className="block text-sm text-muted">{t('spending.spentSoFar', { amount: f.money(s.spent) })}</span>
          {s.budgets.length > 0 && (
            <span className="block text-sm text-muted">{t('spending.left', { amount: f.money(round2(s.budgets.reduce((x, b) => x + Math.max(0, b.left), 0))) })}</span>
          )}
        </Link>
        <button type="button" className="btn-soft min-h-11! shrink-0" onClick={() => setSpending(true)}>
          <PencilLine size={18} aria-hidden />{t('spending.short')}
        </button>
      </section>

      {expected.length > 0 && (
        <Link to="/salary" className="card mt-3 flex min-h-16 items-center gap-3 px-5 py-3">
          <CalendarClock size={22} strokeWidth={1.8} className="shrink-0 text-main" aria-hidden />
          <span className="flex-1">
            <span className="block font-semibold">{t('salary.expected', { month: f.monthOnly(cycleRange(Math.min(...expected.map((e) => e.cycle)), payday).start) })}</span>
            <span className="block text-sm text-muted">{expected.map((e) => e.name ?? t('salary.basic')).join(t('comma'))}</span>
          </span>
          <ChevronDown size={18} className="-rotate-90 text-muted rtl:rotate-90" aria-hidden />
        </Link>
      )}

      {waiting > 0 && (
        <Link to="/messages" className="card mt-3 flex min-h-16 items-center gap-3 px-5">
          <MessageSquareText size={22} strokeWidth={1.8} className="text-main" aria-hidden />
          <span className="flex-1 font-semibold">{t('sms.title')}</span>
          <span className="text-muted">{t('sms.waiting', { count: waiting, n: f.num(waiting) })}</span>
          <ChevronDown size={18} className="-rotate-90 text-muted rtl:rotate-90" aria-hidden />
        </Link>
      )}

      {missed.length > 0 && (
        <>
          <Heading>{t('home.missed')}</Heading>
          <ul className="card py-1">
            {missed.map((d) => (
              <DueRow key={`${d.commitment.id}-${d.cycle}`} item={d} onOpen={() => setOpen(d.commitment.id)} 
                // When it was paid only matters for the salary it came out of.
                onPay={d.commitment.paidByOther ? undefined : () => setLate(d)} />
            ))}
          </ul>
          <p className="mt-2 px-1 text-sm text-muted">{t('home.missedHint')}</p>
        </>
      )}

      <Heading end={unpaid.length > 0 && f.money(total(unpaid))}>{t('home.left')}</Heading>
      {unpaid.length === 0 ? (
        <p className="card p-5 text-muted">{t(paid.length ? 'home.allPaid' : 'home.nothingDue')}</p>
      ) : (
        <ul className="card py-1">
          {group(unpaid).map(([key, items]) =>
            items.length === 1
              ? <DueRow key={key} item={items[0]!} onOpen={() => setOpen(items[0]!.commitment.id)} />
              : <Group key={key} name={key} items={items} onOpen={setOpen} />)}
        </ul>
      )}

      {paid.length > 0 && (
        <details className="card group mt-3">
          <summary className="flex min-h-14 cursor-pointer items-center gap-2 px-5">
            <span className="flex-1 font-semibold">{t('home.paid', { count: paid.length, n: f.num(paid.length) })}</span>
            <Money value={total(paid)} className="text-muted" />
            <ChevronDown size={18} className="text-muted group-open:rotate-180" aria-hidden />
          </summary>
          <ul className="pb-1">
            {paid.map((d) => <DueRow key={`${d.commitment.id}-${d.cycle}`} item={d} onOpen={() => setOpen(d.commitment.id)} />)}
          </ul>
        </details>
      )}

      {s.netSalary > 0 && (
        <>
          <Heading end={<Link to="/salary" className="-my-3 inline-flex min-h-11 items-center font-semibold text-main"><Money value={s.netSalary} /></Link>}>{t('home.split')}</Heading>
          <SalarySplit due={s.mine} budget={s.cashAvailable} free={s.freeMoney} committedPct={s.committedPct}
            savings={savings(s, savingsTargetPct)} />
        </>
      )}
      {spending && <ExpenseSheet onClose={() => setSpending(false)} />}
      {move && (
        <TransferSheet transfer={move} main={main} accounts={listOptions('account', state.commitments, state.options).filter((o) => o.count > 0).map((o) => o.value)}
          onClose={() => setTransferTo(null)} />
      )}
      {late && <LateSheet item={late} onClose={() => setLate(null)} />}
      {open && <CommitmentSheet id={open} onClose={() => setOpen(null)} />}
    </>
  )
}

function Group({ name, items, onOpen }: { name: string; items: DueItem[]; onOpen: (id: string) => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const { pay } = usePay()
  const [open, setOpen] = useState(false)
  const overdue = items.some((d) => d.overdue)
  return (
    <li>
      <div className="flex items-center">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
          className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2 ps-4 text-start">
          <Tile category={items[0]!.commitment.category} />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1 font-semibold">
              <span className="truncate">{name}</span>
              <ChevronDown size={17} className={`shrink-0 text-muted ${open ? 'rotate-180' : ''}`} aria-hidden />
            </span>
            <span className={`block text-sm ${overdue ? 'text-warn' : 'text-muted'}`}>
              {overdue && `${t('item.overdue')} · `}{f.date(items[0]!.dueDate)} · {t('home.items', { count: items.length, n: f.num(items.length) })}
            </span>
          </span>
          <Money value={total(items)} className="font-semibold" />
        </button>
        <PayButton paid={false} warn={overdue} label={t('home.payAll', { name })} onClick={() => pay(items, name)} />
      </div>
      {open && <ul>{items.map((d) => <DueRow key={d.commitment.id} item={d} inGroup onOpen={() => onOpen(d.commitment.id)} />)}</ul>}
    </li>
  )
}
