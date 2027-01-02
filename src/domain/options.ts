import { status } from './cycle'
import { isBnpl } from './summary'
import { CATEGORIES, SPEND_TYPES, type Commitment, type ListOption, type OptionKind } from './types'

/** Built-in values, stored as keys and shown translated */
export const BUILT_IN: Record<OptionKind, readonly string[]> = {
  financier: CATEGORIES.filter((category) => isBnpl({ category })),
  provider: [], account: [], payGroup: [],
  spendType: SPEND_TYPES,
  category: CATEGORIES.filter((category) => !isBnpl({ category })),
}

/** Older versions kept who is paid in the provider, except for Tabby and Tamara, where it was the shop. */
export function upgrade(c: Commitment): Commitment {
  if (isBnpl(c)) return c.financier === c.category ? c : { ...c, financier: c.category }
  return (c.financier as string | undefined) === undefined ? { ...c, financier: c.provider, provider: '' } : c
}

/** Who is paid and where it was bought, without Tabby and Tamara, which are shown by their colour. */
export const parties = (c: Commitment) => [isBnpl(c) ? '' : c.financier, c.provider].filter(Boolean)

export interface Option {
  value: string
  /** how many commitments use it */
  count: number
}

/** Built-in, used and added values without the hidden ones. Most used first, counting `like` matches before others. */
export function listOptions(
  kind: OptionKind, commitments: Commitment[], saved: ListOption[], like: (c: Commitment) => boolean = () => true,
): Option[] {
  const used = commitments.filter((c) => c[kind] && !(kind === 'category' && isBnpl(c)))
  const mine = saved.filter((o) => o.kind === kind)
  const hidden = new Set(mine.filter((o) => o.hidden).map((o) => o.value))
  const values = new Set([...BUILT_IN[kind], ...used.map((c) => c[kind]), ...mine.map((o) => o.value)])
  return [...values]
    .filter((v) => !hidden.has(v))
    .map((value) => {
      const uses = used.filter((c) => c[kind] === value)
      return { value, count: uses.length, near: uses.filter(like).length }
    })
    .sort((a, b) => b.near - a.near || b.count - a.count)
    .map(({ value, count }) => ({ value, count }))
}

/** Rows to store so that a commitment's new values stay in the lists, and hidden ones come back. */
export function optionsToSave(c: Commitment, saved: ListOption[]): ListOption[] {
  return (['financier', 'provider', 'spendType', 'category', 'account'] as const).flatMap((kind) => {
    const value = c[kind]
    if (!value || (kind === 'category' && isBnpl(c))) return []
    const row = saved.find((o) => o.kind === kind && o.value === value)
    return row ? (row.hidden ? [{ ...row, hidden: false }] : [])
      : BUILT_IN[kind].includes(value) ? [] : [{ kind, value, hidden: false }]
  })
}

export const isActive = (c: Commitment, today: string, payday: number) =>
  !c.archivedAt && status(c, today, payday) !== 'finished'

export interface PayGroup {
  value: string
  members: Commitment[]
  /** false = one who is paid for commitments that are not grouped yet */
  exists: boolean
}

/** What a commitment can be paid together with: groups in use now, then whoever is paid for ungrouped ones. */
export function payGroups(active: Commitment[]): PayGroup[] {
  const by = (key: 'payGroup' | 'financier', from: Commitment[]) => {
    const m = new Map<string, Commitment[]>()
    for (const c of from) if (c[key]) m.set(c[key], [...(m.get(c[key]) ?? []), c])
    return [...m].sort((a, b) => b[1].length - a[1].length)
  }
  const groups = by('payGroup', active)
  const taken = new Set(groups.map(([value]) => value))
  return [
    ...groups.map(([value, members]) => ({ value, members, exists: true })),
    ...by('financier', active.filter((c) => !c.payGroup && !isBnpl(c)))
      .filter(([value]) => !taken.has(value))
      .map(([value, members]) => ({ value, members, exists: false })),
  ]
}

/** Empty values do not count. */
export const mostCommon = (values: string[]) => {
  const counts = new Map<string, number>()
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0]
}

/** What earlier commitments usually had, to fill in a new one: the shop says what was bought, and who is paid says the rest. */
export function usualFor({ financier, provider }: Pick<Commitment, 'financier' | 'provider'>, commitments: Commitment[]) {
  const shop = commitments.filter((c) => provider && c.provider === provider)
  const payee = commitments.filter((c) => financier && c.financier === financier)
  const bnpl = isBnpl({ category: financier })
  return {
    spendType: mostCommon(shop.map((c) => c.spendType)) ?? (bnpl ? undefined : mostCommon(payee.map((c) => c.spendType))),
    account: mostCommon(payee.map((c) => c.account)) ?? mostCommon(shop.map((c) => c.account)),
    category: bnpl ? financier : mostCommon(payee.map((c) => c.category)),
    payGroup: mostCommon(payee.map((c) => c.payGroup)),
  }
}

/** For search: ignores letter case and the Arabic letters people write in different ways. */
export const fold = (s: string) =>
  s.trim().toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\u064B-\u0652]/g, '')
