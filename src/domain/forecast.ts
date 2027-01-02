import { cycleIndex, schedule } from './cycle'
import { summarize, type MoneyState } from './summary'
import type { Commitment } from './types'

/** A cycle is tight when commitments take this share of the salary or more. */
export const TIGHT = 0.9
export const FORECAST_CYCLES = 60

export function forecast(s: MoneyState, today: string, count = FORECAST_CYCLES) {
  const now = cycleIndex(today, s.settings.payday)
  return Array.from({ length: count }, (_, i) => {
    const { netSalary, mine, committed, cashAvailable, freeMoney, committedPct, range } = summarize(s, now + i, today)
    return { cycle: now + i, start: range.start, netSalary, due: mine, committed, cashAvailable, freeMoney, committedPct, tight: committedPct >= TIGHT }
  })
}
export type ForecastCycle = ReturnType<typeof forecast>[number]

export interface Change {
  /** the first cycle that is different */
  cycle: number
  commitment: Commitment
  /** positive when a commitment starts, negative when one has ended */
  delta: number
}

/** Commitments that start or end later on. Single payments are left out: they change one cycle, not the ones after it. */
export function upcomingChanges(commitments: Commitment[], today: string, payday: number, count = FORECAST_CYCLES): Change[] {
  const now = cycleIndex(today, payday)
  return commitments.flatMap((commitment): Change[] => {
    const { n, first, last, interval } = schedule(commitment, payday)
    if (commitment.archivedAt || commitment.paidByOther || commitment.amount === 0 || n === 1) return []
    return [
      { cycle: first, commitment, delta: commitment.amount },
      { cycle: last + interval, commitment, delta: -commitment.amount },
    ].filter((c) => c.cycle > now && c.cycle < now + count)
  }).sort((a, b) => a.cycle - b.cycle || Math.sign(b.delta) - Math.sign(a.delta) || Math.abs(b.delta) - Math.abs(a.delta))
}
