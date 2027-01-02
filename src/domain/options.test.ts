import { describe, expect, it } from 'vitest'
import { fold, listOptions, optionsToSave, payGroups, usualFor } from './options'
import type { Commitment } from './types'

const make = (id: string, o: Partial<Commitment>): Commitment => ({
  id, name: id, category: 'bill', provider: '', spendType: 'other', frequency: 'monthly', amount: 1,
  installments: null, firstDueDate: '2026-01-27', autoDebit: false, paidByOther: false, account: '', payGroup: '', notes: '',
  archivedAt: null, createdAt: '2026-11-28T09:00:00', ...o,
})
const items = [
  make('phone', { provider: 'Telco', payGroup: 'Telco', spendType: 'telecom' }),
  make('tv', { provider: 'Telco', payGroup: 'Telco', category: 'subscription', spendType: 'telecom' }),
  make('loan', { provider: 'Bank', category: 'loan' }),
  make('dinner', { provider: 'FoodApp', category: 'tabby', payGroup: 'Tabby', spendType: 'restaurants' }),
]
const values = (o: { value: string }[]) => o.map((x) => x.value)

describe('lists', () => {
  it('offers used and added values, most used first, without hidden ones', () => {
    expect(values(listOptions('provider', items, []))).toEqual(['Telco', 'Bank', 'FoodApp'])
    expect(values(listOptions('provider', items, [
      { kind: 'provider', value: 'Bank', hidden: true }, { kind: 'provider', value: 'Gym', hidden: false },
    ]))).toEqual(['Telco', 'FoodApp', 'Gym'])
    expect(values(listOptions('provider', items, [], (c) => c.category === 'tabby'))[0]).toBe('FoodApp')
  })
  it('never lists Tabby or Tamara as a category', () => {
    expect(values(listOptions('category', items, []))).not.toContain('tabby')
  })
  it('stores new values and brings hidden ones back', () => {
    const c = make('new', { provider: 'Cafe', spendType: 'restaurants', account: 'Main', category: 'tabby' })
    expect(optionsToSave(c, [{ kind: 'account', value: 'Main', hidden: true }])).toEqual([
      { kind: 'provider', value: 'Cafe', hidden: false }, { kind: 'account', value: 'Main', hidden: false },
    ])
    expect(optionsToSave(c, [{ kind: 'account', value: 'Main', hidden: false }, { kind: 'provider', value: 'Cafe', hidden: false }])).toEqual([])
  })
  it('groups: in use first, then providers that are not grouped yet', () => {
    expect(payGroups(items).map((g) => [g.value, g.members.length, g.exists])).toEqual([
      ['Telco', 2, true], ['Tabby', 1, true], ['Bank', 1, false],
    ])
  })
  it('suggests what the same provider usually has', () => {
    expect(usualFor('Telco', false, items)).toEqual({ spendType: 'telecom', account: undefined, payGroup: 'Telco' })
    expect(usualFor('FoodApp', true, items)).toEqual({ spendType: 'restaurants', account: undefined, payGroup: undefined })
  })
  it('search ignores Arabic spelling variants', () => expect(fold(' أهلي مكتبة ')).toBe('اهلي مكتبه'))
})
