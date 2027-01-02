import { cycleIndex, dueInCycle, missedItems, salaryDate, toISO, type DueItem } from './cycle'
import { fold, parties } from './options'
import { isBnpl, round2, type MoneyState } from './summary'
import type { Commitment, MerchantRule, SmsKind, SmsMessage } from './types'

/** The same shop in different branches: letters only, so "Shop 102" and "SHOP-7" share one key. */
export const merchantKey = (name: string) => fold(name).replace(/[^\p{L}]+/gu, ' ').trim() || fold(name)

/** The transaction's date if the message states it, otherwise the day it arrived */
export const messageDate = (m: Pick<SmsMessage, 'occurredOn' | 'receivedAt'>) => m.occurredOn ?? toISO(new Date(m.receivedAt))

/** The amount in riyals, or null when it is missing or in another currency and the user must enter it */
export const riyals = (m: Pick<SmsMessage, 'amount' | 'currency'>) => (m.currency === null || m.currency === 'SAR' ? m.amount : null)

/** What a merchant's purchases are filed under: the user's own choice first, then what its commitments use. */
export function suggestSpendType(m: SmsMessage, rules: MerchantRule[], commitments: Commitment[]): string | null {
  if (!m.merchant) return null
  const key = merchantKey(m.merchant)
  return rules.find((r) => r.merchantPattern === key)?.spendType
    ?? commitments.find((c) => parties(c).some((name) => merchantKey(name) === key))?.spendType ?? null
}

/** One name is the other, or holds it as whole words. */
export const sameName = (a: string, b: string) => {
  const [x, y] = [merchantKey(a), merchantKey(b)]
  const holds = (long: string, short: string) => short.length >= 3 && ` ${long} `.includes(` ${short} `)
  return x !== '' && (x === y || holds(x, y) || holds(y, x))
}
const BNPL_NAMES: Record<string, string[]> = { tabby: ['tabby', 'تابي'], tamara: ['tamara', 'تمارا'] }

/** What a bank calls a biller, and what people call it. The last one is how a bank misspells سلام. */
const BILLERS = [['الاتصالات السعودية', 'stc'], ['السعودية للكهرباء', 'sec', 'الكهرباء'], ['سالم', 'سلام', 'salam']]

/** A Tabby purchase is paid to Tabby, not to the shop it came from. */
function isParty(c: Commitment, m: SmsMessage) {
  if (!m.merchant) return false
  const names = isBnpl(c) ? BNPL_NAMES[c.category]! : [c.financier || c.provider, c.name].filter(Boolean)
  const known = (name: string, list: string[]) => list.some((n) => sameName(name, n))
  return known(m.merchant, names)
    || (m.kind === 'bill_payment' && BILLERS.some((b) => known(m.merchant!, b) && names.some((n) => known(n, b))))
}

/** The items that add up to the amount, taken in order of their due dates: one payment covers what has come due, not always the whole cycle. */
function addingUp(items: DueItem[], amount: number): DueItem[] | null {
  const sorted = [...items].sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  const end = sorted.findIndex((d, i) => d.dueDate !== sorted[i + 1]?.dueDate
    && round2(sorted.slice(0, i + 1).reduce((x, y) => x + y.amount, 0)) === amount)
  return end > 0 ? sorted.slice(0, end + 1) : null
}

const itemKey = (d: DueItem) => `${d.commitment.id}:${d.cycle}`

/** Installments a message could be about: this cycle, the message's own cycle, a next cycle whose salary has come, and missed ones. */
export function payableItems(m: SmsMessage, s: MoneyState, today: string): DueItem[] {
  const { payday } = s.settings
  const date = messageDate(m)
  const cycles = new Set([cycleIndex(today, payday), cycleIndex(date, payday)])
  for (const c of [...cycles]) if (date >= salaryDate(c + 1, payday)) cycles.add(c + 1)
  const all = [
    ...[...cycles].flatMap((c) => dueInCycle(s.commitments, s.payments, c, today, payday)),
    ...missedItems(s.commitments, s.payments, today, payday),
  ]
  return [...new Map(all.map((d) => [itemKey(d), d])).values()]
}

export interface Match {
  items: DueItem[]
  /** the commitment's name, or the group's */
  name: string
  /** already marked as paid by hand, so the message adds nothing */
  recorded: boolean
  score: number
}

const CAN_PAY: SmsKind[] = ['purchase', 'bill_payment', 'transfer_out']

/** Due commitments with the message's amount or who it paid, best first. They are offered, never applied unasked. */
export function matchMessage(m: SmsMessage, s: MoneyState, today: string): Match[] {
  if (!CAN_PAY.includes(m.kind)) return []
  const amount = riyals(m)
  const party = (c: Commitment) => isParty(c, m)
  const score = (names: boolean, total: number) => (names ? 2 : 0) + (amount !== null && round2(total) === amount && amount > 0 ? 3 : 0)
  const items = payableItems(m, s, today)

  const single = items.flatMap((d): Match[] => {
    const points = score(party(d.commitment), d.amount)
    if (!d.payment) return points ? [{ items: [d], name: d.commitment.name, recorded: false, score: points }] : []
    // Marked by hand earlier. For a purchase the amount alone is too weak a sign.
    const same = d.payment.smsId === null && (points === 5 || (points === 3 && m.kind !== 'purchase'))
    return same ? [{ items: [d], name: d.commitment.name, recorded: true, score: points }] : []
  })

  const groups = new Map<string, DueItem[]>()
  for (const d of items) {
    if (d.payment?.smsId || !d.commitment.payGroup) continue
    const key = `${d.commitment.payGroup}:${d.cycle}`
    groups.set(key, [...(groups.get(key) ?? []), d])
  }
  const grouped = [...groups.values()].flatMap((g): Match[] => {
    if (!amount) return []
    const named = g.some((d) => party(d.commitment))
    const name = g[0]!.commitment.payGroup
    const unpaid = addingUp(g.filter((d) => !d.payment), amount)
    if (unpaid) return [{ items: unpaid, name, recorded: false, score: named ? 5 : 3 }]
    // All marked by hand earlier
    const byHand = named || m.kind !== 'purchase' ? addingUp(g.filter((d) => d.payment), amount) : null
    return byHand ? [{ items: byHand, name, recorded: true, score: named ? 5 : 3 }] : []
  })
  return [...single, ...grouped].sort((a, b) => b.score - a.score || Number(a.recorded) - Number(b.recorded))
}

/** The one match that stands out, or null when several are equally good */
export const bestMatch = (matches: Match[]) =>
  matches[0] && matches[0].score !== matches[1]?.score ? matches[0] : null

/** A purchase that can be filed without asking: a merchant confirmed before, in riyals, and no commitment it could be. */
export function autoSpendType(m: SmsMessage, s: MoneyState, rules: MerchantRule[], today: string): string | null {
  if (m.status !== 'pending' || m.kind !== 'purchase' || m.currency !== 'SAR' || !m.amount || !m.merchant) return null
  const rule = rules.find((r) => r.merchantPattern === merchantKey(m.merchant!))
  return rule && matchMessage(m, s, today).length === 0 ? rule.spendType : null
}

const EVERYDAY = ['restaurants', 'groceries', 'fuel', 'shopping', 'car', 'health', 'entertainment', 'travel', 'gifts', 'other']

/** Spend types for a purchase: the ones already used for purchases, then everyday ones, then the rest. */
export function byPurchaseUse<T extends { value: string }>(options: T[], used: { spendType: string }[]): T[] {
  const uses = (o: T) => used.filter((u) => u.spendType === o.value).length
  const rank = (o: T) => EVERYDAY.indexOf(o.value) + 1 || 99
  return [...options].sort((a, b) => uses(b) - uses(a) || rank(a) - rank(b))
}
