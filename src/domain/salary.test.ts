import { describe, expect, it } from 'vitest'
import { forecast } from './forecast'
import { changePart, daysInMonth, difference, expectedChanges, itemAmount, netAt, netSalary, nextReview, partOf, reviewPart, salaryAt, type Salary, type SalaryItem } from './salary'
import { summarize } from './summary'

// Fictional data. 24323 = November 2026.
const NOV = 2026 * 12 + 11
const TODAY = '2026-11-28'
const item = (name: string, kind: SalaryItem['kind'], value: number, o: Partial<SalaryItem> = {}): SalaryItem =>
  ({ name, kind, value, deduction: false, review: null, ...o })
const first: Salary = {
  fromCycle: NOV, reason: 'first', basic: 8000, review: null,
  items: [item('Transport', 'fixed', 600), item('Scarcity', 'percent', 10), item('Field', 'daily', 10), item('Pension', 'percent', 9, { deduction: true })],
}
const raise: Salary = { ...first, fromCycle: NOV + 2, reason: 'increment', basic: 8400 }

describe('salary parts', () => {
  it('counts percentages of the basic salary, days of the month and deductions', () => {
    expect(first.items.map((i) => itemAmount(i, first, NOV))).toEqual([600, 800, 300, -720])
    expect(netSalary(first, NOV)).toBe(8980)
  })
  it('pays a daily allowance for 28 to 31 days', () => {
    expect([NOV, NOV + 1, NOV + 3, 2028 * 12 + 2].map(daysInMonth)).toEqual([30, 31, 28, 29])
    expect(netSalary(first, NOV + 1)).toBe(8990)
  })
})

describe('salary updates', () => {
  it('change the cycles from their start onward and leave earlier ones alone', () => {
    const cycles = [NOV - 5, NOV, NOV + 1, NOV + 2, NOV + 40]
    expect(cycles.map((c) => salaryAt([raise, first], c)!.basic)).toEqual([8000, 8000, 8000, 8400, 8400])
    expect(netAt([first, raise], NOV + 1)).toBe(netAt([first], NOV + 1))
    expect(salaryAt([], NOV)).toBeNull()
    expect(netAt([], NOV)).toBe(0)
  })
  it('compare both salaries in the same month', () => {
    // 400 more basic: 40 more scarcity, 36 more pension
    expect(difference([first, raise], raise)).toBe(404)
    expect(difference([first, raise], first)).toBeNull()
  })
  it('reach the summary and the forecast', () => {
    const state = { settings: { payday: 27 }, salaries: [first, raise], commitments: [], payments: [], budgets: [], expenses: [] }
    expect(summarize(state, NOV, TODAY).freeMoney).toBe(8980)
    expect(forecast(state, TODAY, 3).map((c) => c.netSalary)).toEqual([8980, 8990, 9394])
  })
})

describe('expected changes', () => {
  const everyFour = { next: NOV - 47, everyYears: 4 }
  it('repeat', () => {
    expect(nextReview(everyFour, NOV)).toBe(NOV + 1)
    expect(nextReview(everyFour, NOV + 2)).toBe(NOV + 49)
    expect(nextReview({ next: NOV + 9, everyYears: 1 }, NOV)).toBe(NOV + 9)
  })
  it('are announced one cycle ahead, until the salary is updated', () => {
    const s = { ...first, review: { next: NOV + 2, everyYears: 1 }, items: [item('Scarcity', 'percent', 10, { review: everyFour })] }
    expect(expectedChanges([s], TODAY, 27)).toEqual([{ name: 'Scarcity', cycle: NOV + 1 }])
    expect(expectedChanges([s], '2026-12-28', 27)).toEqual([{ name: null, cycle: NOV + 2 }, { name: 'Scarcity', cycle: NOV + 1 }])
    expect(expectedChanges([s, { ...s, fromCycle: NOV + 1 }], TODAY, 27)).toEqual([])
    expect(expectedChanges([first], TODAY, 27)).toEqual([])
  })
})

describe('changing one part', () => {
  const value = (list: Salary[], cycle: number, name: string | null) => partOf(salaryAt(list, cycle), name)!.value
  it('starts in the chosen month and carries on through later updates', () => {
    const list = changePart([first, raise], 'Transport', NOV + 1, 700)
    expect(list.map((s) => [s.fromCycle, s.reason])).toEqual([[NOV, 'first'], [NOV + 1, 'allowance'], [NOV + 2, 'increment']])
    expect([NOV, NOV + 1, NOV + 2].map((c) => value(list, c, 'Transport'))).toEqual([600, 700, 700])
    expect(list[0]).toBe(first)
    expect(list[2]!.basic).toBe(8400)
  })
  it('joins an update of the same month, and leaves a later one that changed the part itself', () => {
    const same = changePart([first, raise], 'Scarcity', NOV + 2, 15)
    expect(same).toHaveLength(2)
    expect(netSalary(same[1]!, NOV + 2) - netSalary(raise, NOV + 2)).toBe(420)
    const basic = changePart([first, raise], null, NOV + 1, 8100)
    expect([NOV, NOV + 1, NOV + 2].map((c) => value(basic, c, null))).toEqual([8000, 8100, 8400])
    expect(changePart([first], 'Unknown', NOV, 1)).toEqual([first])
  })
  it('records when it is expected to change again, without touching money', () => {
    const review = { next: NOV + 48, everyYears: 4 }
    const list = reviewPart([first, raise], 'Scarcity', review)
    expect(list.map((s) => partOf(s, 'Scarcity')!.review)).toEqual([review, review])
    expect(reviewPart(list, null, review).map((s) => [s.review, s.basic])).toEqual([[review, 8000], [review, 8400]])
    expect(netAt(list, NOV)).toBe(8980)
  })
})

describe('scarcity pay', () => {
  // 10% of the first step of the level with the 20% working hours allowance on it
  const level: Salary = {
    ...first, basic: 10000, grade: 10000,
    items: [item('Hours', 'percent', 20), item('Scarcity', 'percent', 10, { of: 'grade', plus: 'Hours' })],
  }
  const pay = (s: Salary, name: string) => itemAmount(partOf(s, name)!, s, NOV)
  it('counts from the first step and the allowance added to it', () => {
    expect(pay(level, 'Scarcity')).toBe(1200)
    expect(netSalary(level, NOV)).toBe(13200)
    expect(itemAmount(item('Other', 'percent', 10, { of: 'grade' }), level, NOV)).toBe(1000)
    expect(itemAmount(item('Other', 'percent', 10, { of: 'grade', plus: 'Gone' }), level, NOV)).toBe(1000)
  })
  it('stays the same after an annual increment and changes with a new level', () => {
    const [, raised] = changePart([level], null, NOV + 2, 10500)
    expect([raised!.basic, raised!.grade, pay(raised!, 'Scarcity'), pay(raised!, 'Hours')]).toEqual([10500, 10000, 1200, 2100])
    // also when the first step was never typed
    expect(changePart([{ ...level, grade: null }], null, NOV + 2, 10500)[1]!.grade).toBe(10000)
    expect(pay({ ...level, basic: 12000, grade: 12000 }, 'Scarcity')).toBe(1440)
  })
  it('leaves salaries without such an allowance alone', () => {
    expect(changePart([first], null, NOV + 2, 8400)[1]!.grade).toBeUndefined()
  })
})
