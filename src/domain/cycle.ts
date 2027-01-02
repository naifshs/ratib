import { addDays, addMonths, differenceInCalendarDays, format, parseISO } from 'date-fns'
import type { Commitment, Frequency, Payment } from './types'

/** All dates are local calendar dates written as yyyy-MM-dd, so they compare as strings. */
export const toISO = (d: Date) => format(d, 'yyyy-MM-dd')

const INTERVAL: Record<Frequency, number> = {
  monthly: 1, bimonthly: 2, quarterly: 3, semiannual: 6, annual: 12, one_time: 1,
}

/** year*12 + month (1-12), minus one before payday. The SQL seed uses the same numbering. */
export function cycleIndex(date: string, payday: number): number {
  const [y = 0, m = 0, d = 0] = date.split('-').map(Number)
  return y * 12 + m - (d < payday ? 1 : 0)
}

export function cycleRange(cycle: number, payday: number) {
  const start = new Date(Math.floor((cycle - 1) / 12), (cycle - 1) % 12, payday)
  const nextPayday = addMonths(start, 1)
  return { start: toISO(start), end: toISO(addDays(nextPayday, -1)), nextPayday: toISO(nextPayday) }
}

/**
 * When the salary actually arrives. Saudi rule: a payday on Friday is paid on Thursday,
 * and one on Saturday is paid on Sunday. The cycle itself still starts on the fixed payday.
 */
export function salaryDate(cycle: number, payday: number): string {
  const start = parseISO(cycleRange(cycle, payday).start)
  const day = start.getDay()
  return toISO(addDays(start, day === 5 ? -1 : day === 6 ? 1 : 0))
}

/** The next salary after today. `payOn` is the date to schedule a payment that waits for it. */
export function nextSalary(today: string, payday: number) {
  let cycle = cycleIndex(today, payday)
  while (salaryDate(cycle, payday) <= today) cycle++
  const date = salaryDate(cycle, payday)
  const { start } = cycleRange(cycle, payday)
  // A salary paid on Thursday still belongs to the cycle that starts on Friday.
  return { cycle, date, payOn: date > start ? date : start }
}

export const daysBetween = (from: string, to: string) =>
  differenceInCalendarDays(parseISO(to), parseISO(from))

type Schedule = Pick<Commitment, 'frequency' | 'installments' | 'firstDueDate'>

export function schedule(c: Schedule, payday: number) {
  const n = c.frequency === 'one_time' ? 1 : (c.installments ?? Infinity)
  const interval = INTERVAL[c.frequency]
  const first = cycleIndex(c.firstDueDate, payday)
  return { n, interval, first, last: first + (n - 1) * interval }
}

export function isDue(c: Schedule, cycle: number, payday: number): boolean {
  const s = schedule(c, payday)
  return cycle >= s.first && cycle <= s.last && (cycle - s.first) % s.interval === 0
}

export function dueDate(c: Schedule, cycle: number, payday: number): string {
  return toISO(addMonths(parseISO(c.firstDueDate), cycle - schedule(c, payday).first))
}

/** null for an ongoing commitment */
export function lastDueDate(c: Schedule, payday: number): string | null {
  const s = schedule(c, payday)
  return Number.isFinite(s.last) ? dueDate(c, s.last, payday) : null
}

/** null for an ongoing commitment */
export const totalCost = (c: Schedule & Pick<Commitment, 'amount'>, payday: number) => {
  const { n } = schedule(c, payday)
  return Number.isFinite(n) ? n * c.amount : null
}

export type Status = 'not_started' | 'active' | 'last_payment' | 'finished'

export function status(c: Schedule, today: string, payday: number): Status {
  const now = cycleIndex(today, payday)
  const s = schedule(c, payday)
  if (now > s.last) return 'finished'
  if (now < s.first) return 'not_started'
  return now === s.last ? 'last_payment' : 'active'
}

export interface DueItem {
  commitment: Commitment
  cycle: number
  dueDate: string
  payment: Payment | undefined
  paid: boolean
  /** paid only because auto-debit reached its due date, with no recorded Payment */
  autoPaid: boolean
  overdue: boolean
  /** actual amount if recorded, otherwise the planned amount */
  amount: number
}

export function dueItem(
  c: Commitment, payments: Payment[], cycle: number, today: string, payday: number,
): DueItem | null {
  if (!isDue(c, cycle, payday)) return null
  const payment = payments.find((p) => p.commitmentId === c.id && p.cycleIndex === cycle)
  // Archiving stops a commitment, but money already paid stays counted.
  if (c.archivedAt && !payment) return null
  const due = dueDate(c, cycle, payday)
  const autoPaid = !payment && c.autoDebit && due <= today
  const paid = !!payment || autoPaid
  return {
    commitment: c, cycle, dueDate: due, payment, paid, autoPaid,
    overdue: !paid && due < today,
    amount: payment?.actualAmount ?? c.amount,
  }
}

export function dueInCycle(
  commitments: Commitment[], payments: Payment[], cycle: number, today: string, payday: number,
): DueItem[] {
  return commitments
    .map((c) => dueItem(c, payments, cycle, today, payday))
    .filter((x) => x !== null)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.commitment.name.localeCompare(b.commitment.name))
}

/**
 * Payments missed in earlier cycles, since the commitment was added to the app.
 * Ones paid today stay in the list so that the tap can be undone.
 * Nothing is taken out for them until they are paid: see paidLate.
 */
export function missedItems(
  commitments: Commitment[], payments: Payment[], today: string, payday: number,
): DueItem[] {
  const now = cycleIndex(today, payday)
  return commitments.flatMap((c) => {
    if (c.archivedAt || c.autoDebit || c.amount === 0) return []
    const s = schedule(c, payday)
    const added = cycleIndex(toISO(new Date(c.createdAt)), payday)
    const out: DueItem[] = []
    for (let cycle = Math.max(s.first, added); cycle < now && cycle <= s.last; cycle++) {
      const item = dueItem(c, payments, cycle, today, payday)
      if (item && (!item.paid || item.payment?.paidAt === today)) out.push(item)
    }
    return out
  }).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
}

/** Payments for earlier cycles that were made in this one. They came out of this cycle's salary. */
export function paidLate(
  commitments: Commitment[], payments: Payment[], cycle: number, today: string, payday: number,
): DueItem[] {
  return payments.filter((p) => p.cycleIndex < cycle && cycleIndex(p.paidAt, payday) === cycle).flatMap((p) => {
    const c = commitments.find((x) => x.id === p.commitmentId)
    const item = c && dueItem(c, payments, p.cycleIndex, today, payday)
    return item ? [item] : []
  }).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
}

/**
 * Due cycles from the current one onward that are not paid yet, at most `limit`.
 * Payments missed earlier are in missedItems.
 */
export function unpaidCycles(
  c: Commitment, payments: Payment[], today: string, payday: number, limit = Infinity,
): number[] {
  const s = schedule(c, payday)
  const now = cycleIndex(today, payday)
  const paid = new Set(payments.filter((p) => p.commitmentId === c.id).map((p) => p.cycleIndex))
  let k = Math.max(0, Math.ceil((now - s.first) / s.interval))
  const out: number[] = []
  for (; k < s.n && out.length < limit; k++) {
    const cycle = s.first + k * s.interval
    if (paid.has(cycle)) continue
    if (cycle === now && c.autoDebit && dueDate(c, cycle, payday) <= today) continue
    out.push(cycle)
  }
  return out
}

/** null for an ongoing commitment */
export function progress(c: Commitment, payments: Payment[], today: string, payday: number) {
  const { n } = schedule(c, payday)
  if (!Number.isFinite(n)) return null
  const missed = missedItems([c], payments, today, payday).filter((d) => !d.paid).length
  const remaining = missed + unpaidCycles(c, payments, today, payday).length
  return { total: n, done: n - remaining, remaining, remainingAmount: remaining * c.amount }
}
