import { cycleIndex, cycleRange, daysBetween, dueInCycle, salaryDate } from './cycle'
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

export interface BudgetLine {
  spendType: string
  amount: number
  /** Tabby/Tamara installments due this cycle, which use up part of it */
  bnpl: number
  /** daily expenses this cycle; refunds lower it */
  spent: number
  /** set aside for daily spending */
  cash: number
  /** negative = over the budget */
  left: number
}

export function summarize(s: MoneyState, cycle: number, today: string) {
  const { payday, netSalary } = s.settings
  const due = dueInCycle(s.commitments, s.payments, cycle, today, payday)
  const committed = round2(sum(due, (d) => d.amount))

  const spent = s.expenses.filter((e) => cycleIndex(e.date, payday) === cycle)
  const spentOn = (type: string) => round2(sum(spent.filter((e) => e.spendType === type), (e) => e.amount))
  // A budget of 0 sets nothing aside, so spending there still comes out of free money.
  const budgets = s.budgets.filter((b) => b.monthlyAmount > 0).map((b): BudgetLine => {
    // Tabby/Tamara installments come out of the budget of the same spend type.
    const bnpl = round2(sum(due.filter((d) => isBnpl(d.commitment) && d.commitment.spendType === b.spendType), (d) => d.amount))
    const used = spentOn(b.spendType)
    return {
      spendType: b.spendType, amount: b.monthlyAmount, bnpl, spent: used,
      cash: Math.max(0, b.monthlyAmount - bnpl), left: round2(b.monthlyAmount - bnpl - used),
    }
  })
  const cashAvailable = round2(sum(budgets, (b) => b.cash))

  const freeMoney = round2(netSalary - committed - cashAvailable)
  const others = [...new Set(spent.map((e) => e.spendType))].filter((type) => !budgets.some((b) => b.spendType === type))
    .map((spendType) => ({ spendType, spent: spentOn(spendType) })).sort((a, b) => b.spent - a.spent)
  // Going over a budget also comes out of free money, but only the part above it.
  const unbudgetedSpending = round2(sum(others, (o) => o.spent) + sum(budgets, (b) => Math.max(0, b.spent - b.cash)))
  const range = cycleRange(cycle, payday)
  const daysLeft = Math.max(1, daysBetween(today, salaryDate(cycle + 1, payday)))
  return {
    due, committed, cashAvailable, freeMoney, unbudgetedSpending, range, daysLeft,
    budgets, others, spent: round2(sum(spent, (e) => e.amount)),
    dailyAllowance: round2((freeMoney - unbudgetedSpending) / daysLeft),
    committedPct: netSalary > 0 ? committed / netSalary : 0,
  }
}
export type Summary = ReturnType<typeof summarize>

/** What savings commitments and the money left over cover of the savings target. An indicator only: nothing is deducted. */
export function savings(s: Summary, netSalary: number, targetPct: number) {
  const target = round2((netSalary * targetPct) / 100)
  const kept = sum(s.due.filter((d) => d.commitment.category === 'savings'), (d) => d.amount) + s.freeMoney - s.unbudgetedSpending
  return { target, short: round2(Math.max(0, target - kept)) }
}

/** The same money counted twice: a normal commitment whose spend type also has a budget. */
export const overlapsBudget = (c: Pick<Commitment, 'category' | 'spendType'>, budgets: Budget[]) =>
  !isBnpl(c) && budgets.some((b) => b.spendType === c.spendType && b.monthlyAmount > 0)
