import { describe, expect, it } from 'vitest'
import { forecast } from './forecast'
import {
  addItem, changePart, changePosition, difference, expectedChanges, itemAmount, netAt, onScale, partOf, recordedAt, salaryAt, stopItem, upcomingRaises, type Salary, type SalaryItem,
} from './salary'
import { advance, LEVELS, levelPay, nearest, RANKS, stepPay, stepsLeft, STEPS, type Position } from './scale'

// The scale is the published one. The person is fictional. 24323 = November 2026.
const NOV = 2026 * 12 + 11
const JAN = NOV + 2
const at = (rank: Position['rank'], level: number, step: number): Position => ({ rank, level, step })
const item = (name: string, value: number, o: Partial<SalaryItem> = {}): SalaryItem => ({ name, kind: 'percent', value, deduction: false, review: null, ...o })
const start: Salary = {
  fromCycle: NOV, reason: 'first', ...onScale(at('specialist', 2, 3)), review: { next: JAN, everyYears: 1 },
  items: [item('Hours', 20, { of: 'grade' }), item('Scarcity', 10, { of: 'grade', plus: 'Hours' }), item('Pension', 9, { deduction: true })],
}
const place = (list: Salary[], cycle: number) => { const { level, step } = salaryAt(list, cycle)!.position!; return [level, step] }

describe('the pay scale', () => {
  it('leads from the last step of a level to the next one', () => {
    for (const rank of RANKS) {
      for (const level of LEVELS.slice(rank === 'specialist' ? 1 : 0, -1)) {
        const raise = stepPay(at(rank, level, 2)) - stepPay(at(rank, level, 1))
        expect(stepPay(at(rank, level, 4)) + raise, `${rank} ${level}`).toBe(levelPay(at(rank, level + 1, 1)))
      }
    }
    expect(RANKS.map((r) => STEPS.map((s) => stepPay(at(r, 7, s))))).toEqual([[22615, 23410, 24205, 25000], [25800, 26665, 27530, 28395], [29255, 30190, 31125, 32060]])
    expect(STEPS.map((s) => stepPay(at('specialist', 1, s)))).toEqual([8515, 9000, 9485, 9970])
  })
  it('goes up by steps until the last one', () => {
    expect([1, 2, 6].map((n) => advance(at('senior', 1, 3), n))).toEqual([at('senior', 1, 4), at('senior', 2, 1), at('senior', 3, 1)])
    expect(advance(at('senior', 7, 3), 5)).toEqual(at('senior', 7, 4))
    expect(stepsLeft(at('senior', 7, 4))).toBe(0)
  })
  it('finds the step of another rank that does not pay less', () => {
    expect(nearest('senior', 11395)).toEqual(at('senior', 1, 3))
    expect(nearest('consultant', 11395)).toEqual(at('consultant', 1, 1))
    expect(nearest('specialist', 99999)).toEqual(at('specialist', 7, 4))
  })
})

describe('a salary on the scale', () => {
  it('goes up every January, and earlier months stay', () => {
    expect([NOV, JAN - 1, JAN, JAN + 11, JAN + 12].map((c) => place([start], c))).toEqual([[2, 3], [2, 3], [2, 4], [2, 4], [3, 1]])
    expect(salaryAt([start], JAN)).toMatchObject({ basic: 11915, grade: 10355, fromCycle: JAN, reason: 'increment' })
    expect(salaryAt([start], JAN + 12)).toMatchObject({ basic: 12435, grade: 12435, reason: 'promotion' })
    expect(salaryAt([{ ...start, review: null }], JAN + 50)!.basic).toBe(11395)
  })
  it('keeps allowances of the first step within the level', () => {
    const pay = (cycle: number, name: string) => { const s = salaryAt([start], cycle)!; return itemAmount(partOf(s, name)!, s, cycle) }
    expect([NOV, JAN, JAN + 12].map((c) => pay(c, 'Hours'))).toEqual([2071, 2071, 2487])
    expect([NOV, JAN, JAN + 12].map((c) => pay(c, 'Scarcity'))).toEqual([1242.6, 1242.6, 1492.2])
  })
  it('lists the coming raises and counts them in the forecast', () => {
    const list = upcomingRaises([start], NOV, 60)
    expect(list.map((r) => r.cycle - JAN)).toEqual([0, 12, 24, 36, 48])
    // 520 more, less 9% pension
    expect(list[0]).toMatchObject({ delta: 473.2, recorded: false })
    const state = { settings: { payday: 27, savingsTargetPct: 10, language: 'en' as const, digits: 'latn' as const }, salaries: [start], commitments: [], payments: [], budgets: [], expenses: [] }
    const cycles = forecast(state as never, '2026-11-28')
    expect(cycles[2]!.netSalary - cycles[1]!.netSalary).toBeCloseTo(473.2)
    expect(expectedChanges([start], '2026-12-28', 27)).toEqual([])
  })
  it('stops at the last step', () => {
    const top = { ...start, ...onScale(at('specialist', 7, 3)) }
    expect(salaryAt([top], JAN + 48)).toMatchObject({ basic: 25000, fromCycle: JAN })
    expect(upcomingRaises([top], NOV, 60)).toHaveLength(1)
  })
  it('counts an increment once when an allowance changes between two of them', () => {
    const list = changePart([start], 'Scarcity', JAN + 5, 12)
    expect(list[1]).toMatchObject({ basic: 11915, fromCycle: JAN + 5, reason: 'allowance' })
    expect([JAN + 5, JAN + 11, JAN + 12].map((c) => place(list, c))).toEqual([[2, 4], [2, 4], [3, 1]])
    const inJanuary = changePart([start], 'Scarcity', JAN, 12)
    expect([JAN, JAN + 11, JAN + 12].map((c) => place(inJanuary, c))).toEqual([[2, 4], [2, 4], [3, 1]])
    expect(difference(inJanuary, inJanuary[1]!)).toBe(721.72)
  })
  it('moves to another rank from a month onward, with later updates', () => {
    const later = changePart([start], 'Scarcity', JAN + 5, 12)
    const list = changePosition(later, JAN + 1, at('senior', 2, 1), start.review)
    expect(list.map((s) => [s.fromCycle, s.reason, s.basic])).toEqual([[NOV, 'first', 11395], [JAN + 1, 'promotion', 12440], [JAN + 5, 'allowance', 12440]])
    expect(netAt(list, JAN)).toBe(netAt([start], JAN))
    expect(salaryAt(list, JAN + 12)).toMatchObject({ position: at('senior', 2, 2), basic: 13000, grade: 12440 })
    // one that had moved itself stays
    const own = changePosition([start], JAN + 5, at('consultant', 1, 1), start.review)
    expect(recordedAt(changePosition(own, JAN + 1, at('senior', 2, 1), start.review), JAN + 5)!.position!.rank).toBe('consultant')
  })
  it('corrects a late new level and keeps the first record a first one', () => {
    const list = changePosition([start], JAN + 12, at('specialist', 2, 4), start.review)
    expect([JAN + 12, JAN + 23, JAN + 24].map((c) => place(list, c))).toEqual([[2, 4], [2, 4], [3, 1]])
    expect(changePosition([start], NOV, at('specialist', 3, 1), start.review)[0]!.reason).toBe('first')
  })
})

describe('items', () => {
  it('are added and stopped from a month onward, also in later updates', () => {
    const housing = item('Housing', 1000, { kind: 'fixed' })
    const later = changePart([start], 'Scarcity', JAN + 5, 12)
    const names = (list: Salary[], c: number) => salaryAt(list, c)!.items.map((i) => i.name)
    const added = addItem(later, JAN + 1, housing)
    expect([JAN, JAN + 1, JAN + 5].map((c) => names(added, c).includes('Housing'))).toEqual([false, true, true])
    const stopped = stopItem(added, JAN + 5, 'Hours')
    expect(names(stopped, JAN + 5)).toEqual(['Scarcity', 'Pension', 'Housing'])
    expect(partOf(salaryAt(stopped, JAN + 5), 'Scarcity')!.plus).toBeUndefined()
    expect(names(stopped, JAN + 4)).toContain('Hours')
  })
})
