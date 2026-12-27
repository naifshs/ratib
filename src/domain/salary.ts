import { cycleIndex } from './cycle'
import { round2 } from './round'

export const ITEM_KINDS = ['fixed', 'percent', 'daily'] as const
export const REASONS = ['increment', 'promotion', 'allowance', 'other'] as const

/** When a part of the salary is expected to change. A reminder only: the new amount is not known. */
export interface Review {
  /** the cycle of the first salary with the change */
  next: number
  everyYears: number
}

/** An allowance, or a deduction */
export interface SalaryItem {
  name: string
  /** a fixed amount, a percentage, or an amount for each day of the month */
  kind: (typeof ITEM_KINDS)[number]
  /** A percentage counts from the current basic salary, or from the first step of the level */
  of?: 'grade'
  /** With `of`, the name of an allowance added to the first step before taking the percentage */
  plus?: string
  value: number
  deduction: boolean
  review: Review | null
}

/** The salary from one cycle until the next update */
export interface Salary {
  fromCycle: number
  reason: (typeof REASONS)[number] | 'first'
  basic: number
  /** The first step of the level on the pay scale. An annual increment does not change it, a new level does. */
  grade?: number | null
  review: Review | null
  items: SalaryItem[]
}

/** The latest update that started in this cycle or before it. Cycles before the first one use the first. */
export function salaryAt(salaries: Salary[], cycle: number): Salary | null {
  const sorted = [...salaries].sort((a, b) => a.fromCycle - b.fromCycle)
  return sorted.filter((s) => s.fromCycle <= cycle).at(-1) ?? sorted[0] ?? null
}

/** Days of the month a cycle's salary arrives in */
export const daysInMonth = (cycle: number) => new Date(Math.floor((cycle - 1) / 12), ((cycle - 1) % 12) + 1, 0).getDate()

type Pay = Pick<Salary, 'basic' | 'grade' | 'items'>

export const usesGrade = (items: Pick<SalaryItem, 'kind' | 'of'>[]) => items.some((i) => i.kind === 'percent' && i.of === 'grade')
export const gradeOf = (s: Pick<Salary, 'basic' | 'grade'>) => s.grade ?? s.basic

/** What a percentage is taken of. Scarcity pay: the first step of the level plus the working hours allowance on that step. */
export function percentBase(item: Pick<SalaryItem, 'of' | 'plus'>, s: Pay, cycle: number): { from: number; plus: number } {
  if (item.of !== 'grade') return { from: s.basic, plus: 0 }
  const plus = item.plus ? s.items.find((i) => i.name === item.plus) : undefined
  return { from: gradeOf(s), plus: plus ? itemAmount({ ...plus, of: 'grade', plus: undefined }, s, cycle) : 0 }
}

/** Negative for a deduction */
export function itemAmount(item: Omit<SalaryItem, 'name' | 'review'>, s: Pay, cycle: number): number {
  const base = percentBase(item, s, cycle)
  const amount = item.kind === 'percent' ? ((base.from + base.plus) * item.value) / 100 : item.kind === 'daily' ? item.value * daysInMonth(cycle) : item.value
  return round2(item.deduction ? -amount : amount)
}

export const netSalary = (s: Pay, cycle: number) => round2(s.items.reduce((total, item) => total + itemAmount(item, s, cycle), s.basic))

export const netAt = (salaries: Salary[], cycle: number) => {
  const s = salaryAt(salaries, cycle)
  return s ? netSalary(s, cycle) : 0
}

/** The update before this cycle, for comparing */
export const salaryBefore = (salaries: Salary[], cycle: number) =>
  salaries.filter((s) => s.fromCycle < cycle).sort((a, b) => b.fromCycle - a.fromCycle)[0] ?? null

/** How much an update changes the salary, in its own first month. null for the first one. */
export function difference(salaries: Salary[], s: Salary): number | null {
  const before = salaryBefore(salaries, s.fromCycle)
  return before && round2(netSalary(s, s.fromCycle) - netSalary(before, s.fromCycle))
}

/** The first expected change in this cycle or later */
export function nextReview({ next, everyYears }: Review, cycle: number): number {
  const step = everyYears * 12
  return next >= cycle ? next : next + Math.ceil((cycle - next) / step) * step
}

/** Parts expected to change with this cycle's salary or the next one, and not updated yet. A null name is the basic salary. */
export function expectedChanges(salaries: Salary[], today: string, payday: number): { name: string | null; cycle: number }[] {
  const now = cycleIndex(today, payday)
  const s = salaryAt(salaries, now + 1)
  if (!s) return []
  return [{ name: null, review: s.review }, ...s.items].flatMap(({ name, review }) => {
    if (!review) return []
    const cycle = nextReview(review, now)
    return cycle <= now + 1 && s.fromCycle < cycle ? [{ name, cycle }] : []
  })
}

/** The basic salary (null) or an item, in one form */
export function partOf(s: Salary | null, name: string | null): SalaryItem | null {
  if (!s) return null
  return name === null ? { name: '', kind: 'fixed', value: s.basic, deduction: false, review: s.review } : s.items.find((i) => i.name === name) ?? null
}
function withPart(s: Salary, name: string | null, change: Partial<Pick<SalaryItem, 'value' | 'review'>>): Salary {
  if (name !== null) return { ...s, items: s.items.map((i) => (i.name === name ? { ...i, ...change } : i)) }
  // A raise within the level: what counts from its first step stays.
  const grade = change.value !== undefined && usesGrade(s.items) ? gradeOf(s) : s.grade
  return { ...s, grade, basic: change.value ?? s.basic, review: change.review === undefined ? s.review : change.review }
}

/** Changes one part from a cycle onward. Updates recorded for later follow, unless they changed that part themselves. */
export function changePart(salaries: Salary[], name: string | null, from: number, value: number): Salary[] {
  const base = salaryAt(salaries, from)
  const old = partOf(base, name)
  if (!base || !old) return salaries
  const start: Salary = base.fromCycle === from ? base : { ...base, fromCycle: from, reason: name === null ? 'increment' : 'allowance' }
  return [
    ...salaries.filter((s) => s.fromCycle < from), withPart(start, name, { value }),
    ...salaries.filter((s) => s.fromCycle > from).map((s) => (partOf(s, name)?.value === old.value ? withPart(s, name, { value }) : s)),
  ]
}

/** Sets when a part is expected to change. Not money, so every update gets it. */
export const reviewPart = (salaries: Salary[], name: string | null, review: Review | null) =>
  salaries.map((s) => (partOf(s, name) ? withPart(s, name, { review }) : s))
