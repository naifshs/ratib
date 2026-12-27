/** The published pay scale of military health specialists: seven levels with four steps, one step a year. */
export const RANKS = ['specialist', 'senior', 'consultant'] as const
export type Rank = (typeof RANKS)[number]
export const LEVELS = [1, 2, 3, 4, 5, 6, 7]
export const STEPS = [1, 2, 3, 4]

export interface Position {
  rank: Rank
  level: number
  step: number
}

/** The first step and the annual increment of each level. The specialist level 1 is as published, though it does not lead up to level 2. */
const SCALE: Record<Rank, [number, number][]> = {
  specialist: [[8515, 485], [10355, 520], [12435, 560], [14675, 595], [17055, 665], [19715, 725], [22615, 795]],
  senior: [[10360, 520], [12440, 560], [14680, 595], [17060, 665], [19720, 725], [22620, 795], [25800, 865]],
  consultant: [[12435, 560], [14675, 595], [17055, 665], [19715, 725], [22615, 795], [25795, 865], [29255, 935]],
}
/** Published scarcity pay percentages. An employer may use others, so they are only suggested. */
export const SCARCITY: Record<Rank, number> = { specialist: 10, senior: 15, consultant: 20 }

export const levelPay = ({ rank, level }: Pick<Position, 'rank' | 'level'>) => SCALE[rank][level - 1]![0]
export const stepPay = ({ rank, level, step }: Position) => levelPay({ rank, level }) + SCALE[rank][level - 1]![1] * (step - 1)
export const samePosition = (a: Position, b: Position) => a.rank === b.rank && a.level === b.level && a.step === b.step

const TOP = LEVELS.length * STEPS.length - 1
/** How many more steps there are up to the last one */
export const stepsLeft = ({ level, step }: Position) => TOP - ((level - 1) * STEPS.length + step - 1)
/** Goes up by steps, and after the last step of a level to the next level */
export function advance(p: Position, steps: number): Position {
  const at = TOP - stepsLeft(p) + Math.min(steps, stepsLeft(p))
  return { rank: p.rank, level: Math.floor(at / STEPS.length) + 1, step: (at % STEPS.length) + 1 }
}
/** The lowest step of a rank that does not pay less than this */
export function nearest(rank: Rank, basic: number): Position {
  const all = LEVELS.flatMap((level) => STEPS.map((step) => ({ rank, level, step })))
  return all.find((p) => stepPay(p) >= basic) ?? all.at(-1)!
}
