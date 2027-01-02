import { describe, expect, it } from 'vitest'
import { cycleIndex } from './cycle'
import { forecast, upcomingChanges } from './forecast'
import { savings, summarize, type MoneyState } from './summary'
import type { Commitment } from './types'

// Fictional data only.
const TODAY = '2026-11-28'
const at = (date: string) => cycleIndex(date, 27)
const make = (id: string, o: Partial<Commitment>): Commitment => ({
  id, name: id, category: 'loan', financier: '', provider: '', spendType: 'loan', frequency: 'monthly', amount: 100, installments: null,
  firstDueDate: '2026-01-27', autoDebit: false, paidByOther: false, account: '', payGroup: '', notes: '', archivedAt: null, createdAt: '2026-11-28T09:00:00', ...o,
})
const A = make('A', { amount: 1000, installments: 60, firstDueDate: '2025-11-27' })
const B = make('B', { amount: 2000, installments: 36, firstDueDate: '2027-11-27' })
const C = make('C', { amount: 500, installments: 60, firstDueDate: '2024-06-27' })
const state = (o: Partial<MoneyState>): MoneyState => ({
  settings: { payday: 27 }, salaries: [{ fromCycle: 0, reason: 'first', basic: 5000, review: null, items: [] }], commitments: [], payments: [], budgets: [], expenses: [], ...o,
})

describe('forecast', () => {
  it('covers 60 cycles from the current one', () => {
    const f = forecast(state({ commitments: [A, B, C] }), TODAY)
    expect(f).toHaveLength(60)
    expect([f[0]!.start, f[59]!.start]).toEqual(['2026-11-27', '2031-10-27'])
    const committed = (date: string) => f.find((c) => c.cycle === at(date))!.committed
    expect(['2027-10-27', '2027-11-27', '2029-06-27', '2030-11-27'].map(committed)).toEqual([1500, 3500, 3000, 0])
  })
  it('is tight from exactly 90% of the salary', () => {
    const tight = (amount: number) => forecast(state({ commitments: [make('x', { amount })] }), TODAY, 1)[0]!.tight
    expect([tight(4499.99), tight(4500), tight(6000)]).toEqual([false, true, true])
    expect(forecast(state({ salaries: [], commitments: [A] }), TODAY, 1)[0]!.tight).toBe(false)
  })
  it('lists when commitments start and end', () => {
    const list = (...c: Commitment[]) => upcomingChanges(c, TODAY, 27).map((x) => [x.commitment.id, x.cycle, x.delta])
    expect(list(A, B, C)).toEqual([
      ['B', at('2027-11-27'), 2000], ['C', at('2029-06-27'), -500], ['B', at('2030-11-27'), -2000], ['A', at('2030-11-27'), -1000],
    ])
    // Its last payment is in this cycle, so the next one is lower
    expect(list(make('x', { installments: 2, firstDueDate: '2026-10-28' }))).toEqual([['x', at('2026-12-27'), -100]])
    // Two yearly payments: the difference shows when the third would have been due
    expect(list(make('y', { frequency: 'annual', installments: 2, firstDueDate: '2026-03-01' }))).toEqual([['y', at('2028-03-01'), -100]])
    expect(list(make('once', { frequency: 'one_time', installments: 1, firstDueDate: '2027-01-05' }), make('on', {}),
      { ...B, archivedAt: TODAY }, make('zero', { amount: 0, installments: 3 }))).toEqual([])
  })
})

describe('budgets', () => {
  const expense = (id: string, spendType: string, amount: number, date = TODAY) =>
    ({ id, date, spendType, amount, description: '', method: '', smsId: null })
  it('shows what each budget has left, with Tabby and Tamara in it, and the spending outside budgets', () => {
    const tabby = make('t', { category: 'tabby', spendType: 'groceries', amount: 200 })
    const s = summarize(state({
      commitments: [tabby],
      budgets: [{ spendType: 'groceries', monthlyAmount: 800 }, { spendType: 'fuel', monthlyAmount: 100 }, { spendType: 'gifts', monthlyAmount: 0 }],
      expenses: [expense('1', 'groceries', 350), expense('2', 'groceries', -50), expense('3', 'fuel', 130), expense('4', 'gifts', 40),
        expense('5', 'gifts', 99, '2026-11-01')],
    }), at(TODAY), TODAY)
    expect(s.budgets).toEqual([
      { spendType: 'groceries', amount: 800, bnpl: 200, spent: 300, cash: 600, left: 300 },
      { spendType: 'fuel', amount: 100, bnpl: 0, spent: 130, cash: 100, left: -30 },
    ])
    expect(s).toMatchObject({ others: [{ spendType: 'gifts', spent: 40 }], spent: 470, unbudgetedSpending: 70, cashAvailable: 700 })
  })
  it('counts savings commitments and what is left towards the target, without deducting it', () => {
    const run = (amount: number, spent = 0) => savings(summarize(state({
      commitments: [make('s', { category: 'savings', amount: 200 }), make('r', { category: 'housing', amount })],
      expenses: spent ? [expense('1', 'gifts', spent)] : [],
    }), at(TODAY), TODAY), 10)
    expect(run(4500)).toEqual({ target: 500, short: 0 })
    expect(run(4600)).toEqual({ target: 500, short: 100 })
    expect(run(4500, 50)).toEqual({ target: 500, short: 50 })
  })
})
