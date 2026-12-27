import type { DueItem } from './cycle'
import { listOptions } from './options'
import { round2 } from './round'
import type { Commitment } from './types'

/** Where the salary arrives: the chosen account, or the one most commitments are paid from. */
export function mainAccount(commitments: Commitment[], chosen: string): string {
  const used = listOptions('account', commitments, [])
  return used.find((o) => o.value === chosen)?.value ?? used[0]?.value ?? ''
}

export interface Transfer {
  account: string
  items: DueItem[]
  /** everything due from this account in the cycle, paid or not */
  total: number
  paid: number
}

/** What to move from the main account to each other one, for the commitments of a cycle. Items without an account count as the main one. */
export function transfers(due: DueItem[], main: string): Transfer[] {
  const accounts = [...new Set(due.map((d) => d.commitment.account))].filter((a) => a && a !== main)
  return accounts.map((account) => {
    const items = due.filter((d) => d.commitment.account === account && d.amount > 0)
    const sum = (list: DueItem[]) => round2(list.reduce((x, d) => x + d.amount, 0))
    return { account, items, total: sum(items), paid: sum(items.filter((d) => d.paid)) }
  }).filter((x) => x.total > 0).sort((a, b) => b.total - a.total)
}
