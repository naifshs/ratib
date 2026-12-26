import { cycleIndex, cycleRange, daysBetween, dueInCycle } from './cycle'
import type { Budget, Commitment, DailyExpense, Payment, Settings } from './types'

export interface MoneyState {
  settings: Pick<Settings, 'payday' | 'netSalary'>
  commitments: Commitment[]
  payments: Payment[]
  budgets: Budget[]
  expenses: DailyExpense[]
}

export const isBnpl = (c: Pick<Commitment, 'category'>) => c.category === 'tabby' || c.category === 'tamara'

const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((t, x) => t + f(x), 0)
/** Halalas are the smallest unit; this drops floating point noise. */
export const round2 = (x: number) => Math.round(x * 100) / 100

export function summarize(s: MoneyState, cycle: number, today: string) {
  const { payday, netSalary } = s.settings
  const due = dueInCycle(s.commitments, s.payments, cycle, today, payday)
  const committed = round2(sum(due, (d) => d.amount))

  // Tabby/Tamara installments come out of the budget of the same spend type.
  const cashAvailable = round2(sum(s.budgets, (b) => {
    const bnpl = sum(due.filter((d) => isBnpl(d.commitment) && d.commitment.spendType === b.spendType), (d) => d.amount)
    return Math.max(0, b.monthlyAmount - bnpl)
  }))

  const freeMoney = round2(netSalary - committed - cashAvailable)
  // A budget of 0 sets nothing aside, so spending there still comes out of free money.
  const budgeted = new Set(s.budgets.filter((b) => b.monthlyAmount > 0).map((b) => b.spendType))
  const unbudgetedSpending = round2(sum(
    s.expenses.filter((e) => cycleIndex(e.date, payday) === cycle && !budgeted.has(e.spendType)),
    (e) => e.amount,
  ))
  const range = cycleRange(cycle, payday)
  const daysLeft = Math.max(1, daysBetween(today, range.nextPayday))
  return {
    due, committed, cashAvailable, freeMoney, unbudgetedSpending, range, daysLeft,
    dailyAllowance: round2((freeMoney - unbudgetedSpending) / daysLeft),
    committedPct: netSalary > 0 ? committed / netSalary : 0,
  }
}
export type Summary = ReturnType<typeof summarize>

/** The same money counted twice: a normal commitment whose spend type also has a budget. */
export const overlapsBudget = (c: Pick<Commitment, 'category' | 'spendType'>, budgets: Budget[]) =>
  !isBnpl(c) && budgets.some((b) => b.spendType === c.spendType && b.monthlyAmount > 0)
