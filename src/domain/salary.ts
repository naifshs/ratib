import { cycleIndex } from './cycle'
import { round2 } from './round'
import { advance, levelPay, samePosition, SCARCITY, stepPay, stepsLeft, type Position, type Rank } from './scale'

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
  /** The place on the pay scale. It sets `basic` and `grade`, and goes up a step at every `review`. */
  position?: Position | null
  review: Review | null
  items: SalaryItem[]
}

/** The latest update recorded for this cycle or before it. Cycles before the first one use the first. */
export function recordedAt(salaries: Salary[], cycle: number): Salary | null {
  const sorted = [...salaries].sort((a, b) => a.fromCycle - b.fromCycle)
  return sorted.filter((s) => s.fromCycle <= cycle).at(-1) ?? sorted[0] ?? null
}

/** Annual increments usually come with the January salary. */
export const nextJanuary = (cycle: number) => cycle + 12 - ((cycle - 1) % 12)

/** What a place on the scale pays */
export const onScale = (position: Position) => ({ position, basic: stepPay(position), grade: levelPay(position) })

/** The salary of a cycle: the recorded one, with the annual increments of the pay scale since then */
export function salaryAt(salaries: Salary[], cycle: number): Salary | null {
  const s = recordedAt(salaries, cycle)
  if (!s?.position || !s.review) return s
  const first = nextReview(s.review, s.fromCycle + 1)
  const year = s.review.everyYears * 12
  const steps = Math.min(Math.floor((cycle - first) / year) + 1, stepsLeft(s.position))
  if (steps < 1) return s
  const position = advance(s.position, steps)
  return { ...s, ...onScale(position), fromCycle: first + (steps - 1) * year, reason: position.step === 1 ? 'promotion' : 'increment' }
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

/** The salary just before this cycle, for comparing. null when nothing was recorded earlier. */
export const salaryBefore = (salaries: Salary[], cycle: number) => salaryAt(salaries.filter((s) => s.fromCycle < cycle), cycle - 1)

/** How much an update changes the salary, in its own first month. null for the first one. */
export function difference(salaries: Salary[], s: Salary): number | null {
  const before = salaryBefore(salaries, s.fromCycle)
  return before && round2(netSalary(s, s.fromCycle) - netSalary(before, s.fromCycle))
}

/** Every change of the salary after this cycle, recorded or from the pay scale */
export function upcomingRaises(salaries: Salary[], now: number, count: number) {
  return Array.from({ length: count - 1 }, (_, i) => now + 1 + i).flatMap((cycle) => {
    const salary = salaryAt(salaries, cycle)
    if (!salary || salary.fromCycle !== cycle) return []
    return [{ cycle, salary, recorded: salaries.includes(salary), delta: difference(salaries, salary) ?? 0 }]
  })
}

/** The first expected change in this cycle or later */
export function nextReview({ next, everyYears }: Review, cycle: number): number {
  const step = everyYears * 12
  return next >= cycle ? next : next + Math.ceil((cycle - next) / step) * step
}

/** Parts expected to change with this cycle's salary or the next one, and not updated yet. A null name is the basic salary; on the pay scale it goes up by itself. */
export function expectedChanges(salaries: Salary[], today: string, payday: number): { name: string | null; cycle: number }[] {
  const now = cycleIndex(today, payday)
  const s = recordedAt(salaries, now + 1)
  if (!s) return []
  return [{ name: null, review: s.position ? null : s.review }, ...s.items].flatMap(({ name, review }) => {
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

/** Applies a change from a cycle onward, starting from the salary of that cycle. `later` is for updates recorded after it. */
function changeFrom(salaries: Salary[], from: number, reason: Salary['reason'], change: (s: Salary) => Salary, later = change): Salary[] {
  const base = salaryAt(salaries, from)
  if (!base) return salaries
  return [
    ...salaries.filter((s) => s.fromCycle < from), change(base.fromCycle === from ? base : { ...base, fromCycle: from, reason }),
    ...salaries.filter((s) => s.fromCycle > from).map(later),
  ]
}

/** Changes one part from a cycle onward. Updates recorded for later follow, unless they changed that part themselves. */
export function changePart(salaries: Salary[], name: string | null, from: number, value: number): Salary[] {
  const old = partOf(salaryAt(salaries, from), name)
  if (!old) return salaries
  return changeFrom(salaries, from, name === null ? 'increment' : 'allowance', (s) => withPart(s, name, { value }),
    (s) => (partOf(s, name)?.value === old.value ? withPart(s, name, { value }) : s))
}

export const addItem = (salaries: Salary[], from: number, item: SalaryItem) =>
  changeFrom(salaries, from, 'allowance', (s) => (partOf(s, item.name) ? s : { ...s, items: [...s.items, item] }))

/** Removes an item, also from what other percentages add to their base */
export const withoutItem = <T extends Pick<SalaryItem, 'name' | 'plus'>>(items: T[], name: string): T[] =>
  items.filter((i) => i.name !== name).map((i) => (i.plus === name ? { ...i, plus: undefined } : i))
export const stopItem = (salaries: Salary[], from: number, name: string) =>
  changeFrom(salaries, from, 'allowance', (s) => ({ ...s, items: withoutItem(s.items, name) }))

/** Moves to another place on the scale from a cycle onward. Updates recorded for later move along, unless they had moved themselves. */
export function changePosition(salaries: Salary[], from: number, position: Position, review: Review | null): Salary[] {
  const base = salaryAt(salaries, from)
  if (!base) return salaries
  const old = base.position
  const moved: Salary = { ...base, ...onScale(position), fromCycle: from, review }
  return changeFrom(salaries, from, 'other', (s) => ({
    ...s, ...onScale(position), review,
    reason: s.reason === 'first' ? 'first' : old?.rank === position.rank && old.level === position.level ? 'increment' : 'promotion',
  }), (s) => {
    const expected = salaryAt([{ ...base, fromCycle: from }], s.fromCycle)!
    const follows = expected.position && s.position ? samePosition(expected.position, s.position) : expected.basic === s.basic
    return follows ? { ...s, ...onScale(salaryAt([moved], s.fromCycle)!.position!), review } : s
  })
}

export const isScarcity = (i: Pick<SalaryItem, 'name' | 'kind' | 'deduction'>) => i.kind === 'percent' && !i.deduction && /ندرة|scarcity/i.test(i.name)
/** The usual scarcity percentage of a new rank, if the old one had its usual percentage */
export const newScarcity = (value: number, from: Rank, to: Rank) => (value === SCARCITY[from] ? SCARCITY[to] : value)

/** Sets when a part is expected to change. Not money, so every update gets it. */
export const reviewPart = (salaries: Salary[], name: string | null, review: Review | null) =>
  salaries.map((s) => (partOf(s, name) ? withPart(s, name, { review }) : s))
