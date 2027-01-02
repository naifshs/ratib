import { describe, expect, it } from 'vitest'
import {
  cycleIndex, cycleRange, dueDate, dueInCycle, isDue, lastDueDate, missedItems, nextSalary, progress, salaryDate, status, unpaidCycles,
} from './cycle'
import { forecast } from './forecast'
import { overlapsBudget, summarize, type MoneyState } from './summary'
import type { Commitment, Payment } from './types'

// Fictional data only.
const PAYDAY = 27
const TODAY = '2026-11-28'
const NOW = cycleIndex(TODAY, PAYDAY)
const at = (date: string) => cycleIndex(date, PAYDAY)

const make = (o: Partial<Commitment>): Commitment => ({
  id: 'x', name: 'x', category: 'loan', financier: '', provider: '', spendType: 'loan', frequency: 'monthly', amount: 100,
  installments: null, firstDueDate: '2026-01-27', autoDebit: false, paidByOther: false, account: '', payGroup: '', notes: '',
  archivedAt: null, createdAt: '2026-11-28T09:00:00', ...o,
})
const pay = (commitmentId: string, cycle: number, actualAmount: number): Payment =>
  ({ id: `${commitmentId}-${cycle}`, commitmentId, cycleIndex: cycle, paidAt: TODAY, actualAmount, smsId: null })

const A = make({ id: 'A', amount: 1000, installments: 60, firstDueDate: '2025-11-27' })
const B = make({ id: 'B', amount: 2000, installments: 36, firstDueDate: '2027-11-27' })
const C = make({ id: 'C', amount: 500, installments: 60, firstDueDate: '2024-06-27' })

const state = (o: Partial<MoneyState>): MoneyState => ({
  settings: { payday: PAYDAY }, salaries: [{ fromCycle: 0, reason: 'first', basic: 10000, review: null, items: [] }], commitments: [], payments: [], budgets: [], expenses: [], ...o,
})

describe('cycle', () => {
  it('changes on payday, not on the first of the month', () => {
    expect(at('2026-11-26')).toBe(at('2026-10-27'))
    expect(at('2026-11-27')).toBe(at('2026-11-26') + 1)
    expect(at('2027-01-05')).toBe(at('2026-12-27'))
  })
  it('gives the date range, also across a year end', () => {
    expect(cycleRange(NOW, PAYDAY)).toEqual({ start: '2026-11-27', end: '2026-12-26', nextPayday: '2026-12-27' })
    expect(cycleRange(NOW + 1, PAYDAY)).toEqual({ start: '2026-12-27', end: '2027-01-26', nextPayday: '2027-01-27' })
  })
})

describe('salary date', () => {
  it('Friday is paid on Thursday and Saturday on Sunday', () => {
    expect(salaryDate(at('2026-11-27'), PAYDAY)).toBe('2026-11-26') // Friday
    expect(salaryDate(at('2027-02-27'), PAYDAY)).toBe('2027-02-28') // Saturday
    expect(salaryDate(at('2026-12-27'), PAYDAY)).toBe('2026-12-27') // Sunday
  })
  it('next salary, and a payment date that stays inside its cycle', () => {
    expect(nextSalary('2026-12-26', PAYDAY)).toMatchObject({ date: '2026-12-27', payOn: '2026-12-27' })
    expect(nextSalary('2026-11-20', PAYDAY)).toMatchObject({ date: '2026-11-26', payOn: '2026-11-27' })
    expect(nextSalary('2026-11-26', PAYDAY)).toMatchObject({ date: '2026-12-27' })
    expect(nextSalary('2027-02-27', PAYDAY)).toMatchObject({ date: '2027-02-28', payOn: '2027-02-28' })
    for (const d of ['2026-11-20', '2026-12-26', '2027-02-27']) {
      const n = nextSalary(d, PAYDAY)
      expect(at(n.payOn)).toBe(n.cycle)
    }
  })
  it('the daily allowance runs until the salary arrives', () => {
    expect(summarize(state({}), at('2026-10-27'), '2026-11-20').daysLeft).toBe(6)
    expect(summarize(state({}), at('2027-01-27'), '2027-02-20').daysLeft).toBe(8)
  })
})

describe('commitments', () => {
  it('Loan A: last payment, and 47 left after paying this cycle', () => {
    expect(lastDueDate(A, PAYDAY)).toBe('2030-10-27')
    expect(progress(A, [], TODAY, PAYDAY)?.remaining).toBe(48)
    expect(progress(A, [pay('A', NOW, 1000)], TODAY, PAYDAY))
      .toEqual({ total: 60, done: 13, remaining: 47, remainingAmount: 47000 })
  })
  it('Loan B has not started', () => {
    expect(status(B, TODAY, PAYDAY)).toBe('not_started')
    expect(progress(B, [], TODAY, PAYDAY)?.remaining).toBe(36)
  })
  it('Loan C: last payment', () => {
    expect(lastDueDate(C, PAYDAY)).toBe('2029-05-27')
    expect(status(C, '2029-06-01', PAYDAY)).toBe('last_payment')
    expect(status(C, '2029-06-27', PAYDAY)).toBe('finished')
  })
  it('one-time purchase from the previous cycle is finished', () => {
    const p = make({ frequency: 'one_time', installments: 1, firstDueDate: '2026-11-09' })
    expect(status(p, TODAY, PAYDAY)).toBe('finished')
    expect(isDue(p, NOW - 1, PAYDAY)).toBe(true)
    expect(isDue(p, NOW, PAYDAY)).toBe(false)
  })
  it('annual is due only in cycles that contain March 1', () => {
    const y = make({ frequency: 'annual', amount: 2400, firstDueDate: '2026-03-01' })
    for (let c = NOW - 24; c < NOW + 60; c++) {
      const { start, end } = cycleRange(c, PAYDAY)
      const march1 = `${end.slice(0, 4)}-03-01`
      expect(isDue(y, c, PAYDAY)).toBe(start <= march1 && march1 <= end && march1 >= '2026-03-01')
    }
  })
  it('keeps the due day through short months', () => {
    const m = make({ firstDueDate: '2027-01-31' })
    const c0 = at('2027-01-31')
    expect([0, 1, 2].map((k) => dueDate(m, c0 + k, PAYDAY))).toEqual(['2027-01-31', '2027-02-28', '2027-03-31'])
  })
  it('prepaid cycles are skipped', () => {
    expect(unpaidCycles(A, [pay('A', NOW, 1000), pay('A', NOW + 2, 1000)], TODAY, PAYDAY, 2)).toEqual([NOW + 1, NOW + 3])
  })
})

describe('paid and overdue', () => {
  const one = (c: Commitment, payments: Payment[] = []) => dueInCycle([c], payments, NOW, TODAY, PAYDAY)[0]!
  it('unpaid and past its date is overdue; due today is not', () => {
    expect(one(A)).toMatchObject({ paid: false, overdue: true })
    expect(one({ ...A, firstDueDate: '2025-11-28' })).toMatchObject({ paid: false, overdue: false })
  })
  it('auto-debit counts as paid from its due date', () => {
    expect(one({ ...A, autoDebit: true })).toMatchObject({ paid: true, autoPaid: true, overdue: false })
    expect(one({ ...A, autoDebit: true, firstDueDate: '2025-12-05' }).paid).toBe(false)
  })
  it('archived is no longer due, but a recorded payment stays counted', () => {
    const z = { ...A, archivedAt: TODAY }
    expect(dueInCycle([z], [], NOW, TODAY, PAYDAY)).toHaveLength(0)
    expect(dueInCycle([z], [pay('A', NOW, 1000)], NOW, TODAY, PAYDAY)).toHaveLength(1)
  })
})

describe('missed in earlier cycles', () => {
  const later = '2027-01-28'
  const missed = (c: Partial<Commitment>, payments: Payment[] = [], today = later) =>
    missedItems([{ ...A, ...c }], payments, today, PAYDAY).map((d) => d.cycle)
  it('lists unpaid cycles since the commitment was added, not older ones', () => {
    expect(missed({})).toEqual([NOW, NOW + 1])
    expect(missed({}, [pay('A', NOW, 1000)])).toEqual([NOW + 1])
    expect(missed({}, [], TODAY)).toEqual([])
  })
  it('keeps an unpaid one-time purchase after it finishes', () => {
    expect(missed({ frequency: 'one_time', installments: 1, firstDueDate: '2026-12-09' })).toEqual([NOW])
  })
  it('ignores auto-debit, archived and zero amounts', () => {
    expect(missed({ autoDebit: true })).toEqual([])
    expect(missed({ archivedAt: TODAY })).toEqual([])
    expect(missed({ amount: 0 })).toEqual([])
  })
  it('keeps one paid today so it can be undone, and counts the rest as remaining', () => {
    const p = { ...pay('A', NOW, 1000), paidAt: later }
    expect(missed({}, [p])).toEqual([NOW, NOW + 1])
    expect(progress(A, [p], later, PAYDAY)?.remaining).toBe(47)
  })
})

describe('money', () => {
  it('A+B+C rise by exactly 2000 from the Oct-2027 to the Nov-2027 cycle', () => {
    const s = state({ commitments: [A, B, C] })
    const oct = summarize(s, at('2027-10-27'), TODAY).committed
    const nov = summarize(s, at('2027-11-27'), TODAY).committed
    expect(oct).toBe(1500)
    expect(nov - oct).toBe(2000)
  })
  it('takes Tabby/Tamara out of the matching budget, never below zero', () => {
    const tabby = make({ id: 'T', category: 'tabby', spendType: 'shopping', amount: 300, installments: 4, firstDueDate: '2026-11-30' })
    const budgets = [{ spendType: 'shopping', monthlyAmount: 500 }, { spendType: 'fuel', monthlyAmount: 400 }]
    const r = summarize(state({ commitments: [tabby], budgets }), NOW, TODAY)
    expect(r).toMatchObject({ committed: 300, cashAvailable: 600, freeMoney: 9100 })
    const big = summarize(state({ commitments: [{ ...tabby, amount: 900 }], budgets }), NOW, TODAY)
    expect(big).toMatchObject({ cashAvailable: 400, freeMoney: 8700 })
  })
  it('takes a late payment out of the cycle it was made in', () => {
    const before = { ...pay('A', NOW - 1, 940), paidAt: '2026-11-20' }
    const late = { ...before, paidAt: TODAY }
    const run = (payments: Payment[], cycle = NOW, budgets: MoneyState['budgets'] = []) => summarize(state({ commitments: [A], payments, budgets }), cycle, TODAY)
    expect(run([before])).toMatchObject({ late: [], committed: 1000, freeMoney: 9000 })
    expect(run([late])).toMatchObject({ late: [{ cycle: NOW - 1, amount: 940 }], committed: 1940, freeMoney: 8060 })
    expect(run([late], NOW + 1).freeMoney).toBe(9000)
    // Both months paid now, and one paid ahead
    expect(run([late, pay('A', NOW, 1000)]).freeMoney).toBe(8060)
    expect(run([pay('A', NOW + 1, 1000)]).freeMoney).toBe(9000)
    // A budget of the same type stays whole
    expect(run([late], NOW, [{ spendType: 'loan', monthlyAmount: 300 }])).toMatchObject({ cashAvailable: 300, freeMoney: 7760 })
    expect(forecast(state({ commitments: [A], payments: [late] }), TODAY, 2).map((x) => [x.due.length, x.committed])).toEqual([[2, 1940], [1, 1000]])
  })
  it('uses the actual amount once paid', () => {
    const s = state({ commitments: [A], payments: [pay('A', NOW, 950.5)] })
    expect(summarize(s, NOW, TODAY).freeMoney).toBe(9049.5)
  })
  it('daily allowance subtracts only unbudgeted spending in this cycle; refunds reduce it', () => {
    const e = (id: string, date: string, spendType: string, amount: number) =>
      ({ id, date, spendType, amount, description: '', method: '', smsId: null })
    const r = summarize(state({
      budgets: [{ spendType: 'fuel', monthlyAmount: 1300 }],
      expenses: [e('1', TODAY, 'gifts', 350), e('2', TODAY, 'gifts', -350), e('3', TODAY, 'fuel', 80), e('4', '2026-11-20', 'gifts', 99)],
    }), NOW, TODAY)
    expect(r).toMatchObject({ freeMoney: 8700, unbudgetedSpending: 0, daysLeft: 29, dailyAllowance: 300 })
  })
  it('spending under a zero budget counts as unbudgeted', () => {
    const r = summarize(state({
      budgets: [{ spendType: 'restaurants', monthlyAmount: 0 }],
      expenses: [{ id: '1', date: TODAY, spendType: 'restaurants', amount: 290, description: '', method: '', smsId: null }],
    }), NOW, TODAY)
    expect(r.unbudgetedSpending).toBe(290)
  })
  it('takes only the part above a budget out of free money', () => {
    const e = (id: string, amount: number) =>
      ({ id, date: TODAY, spendType: 'groceries', amount, description: '', method: '', smsId: null })
    const budgets = [{ spendType: 'groceries', monthlyAmount: 1000 }]
    const run = (o: Partial<MoneyState>) => summarize(state({ budgets, ...o }), NOW, TODAY).unbudgetedSpending
    expect(run({ expenses: [e('1', 900)] })).toBe(0)
    expect(run({ expenses: [e('1', 900), e('2', 300)] })).toBe(200)
    expect(run({ expenses: [e('1', 900), e('2', 300), e('3', -300)] })).toBe(0)
    // Tabby already used 400 of the budget
    const tabby = make({ category: 'tabby', spendType: 'groceries', amount: 400, firstDueDate: '2026-11-30' })
    expect(run({ commitments: [tabby], expenses: [e('1', 900)] })).toBe(300)
  })
  it('takes nothing out of the salary or a budget for what someone else pays, though it is still due', () => {
    const c = make({ category: 'tamara', spendType: 'groceries', amount: 400, installments: 4, firstDueDate: '2026-11-30', paidByOther: true })
    const budgets = [{ spendType: 'groceries', monthlyAmount: 1000 }]
    const without = summarize(state({ budgets }), NOW, TODAY)
    const payment = { id: 'p', commitmentId: c.id, cycleIndex: NOW, paidAt: TODAY, actualAmount: 400, smsId: null }
    for (const payments of [[], [payment]]) {
      const s = summarize(state({ budgets, commitments: [c], payments }), NOW, TODAY)
      expect(s.due).toHaveLength(1)
      expect(s).toMatchObject({ mine: [], committed: without.committed, cashAvailable: 1000, freeMoney: without.freeMoney, dailyAllowance: without.dailyAllowance })
    }
    // Nor when it is paid late, from a later cycle
    const late = summarize(state({ commitments: [c], payments: [{ ...payment, paidAt: '2026-12-28' }] }), NOW + 1, '2026-12-28')
    expect(late.late).toHaveLength(1)
    expect(late.committed).toBe(0)
  })
  it('flags a commitment that is also a budget, except Tabby/Tamara', () => {
    const budgets = [{ spendType: 'fuel', monthlyAmount: 400 }]
    expect(overlapsBudget({ category: 'bill', spendType: 'fuel', paidByOther: false }, budgets)).toBe(true)
    expect(overlapsBudget({ category: 'tabby', spendType: 'fuel', paidByOther: false }, budgets)).toBe(false)
  })
})
