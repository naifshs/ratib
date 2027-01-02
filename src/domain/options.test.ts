import { describe, expect, it } from 'vitest'
import { fold, listOptions, optionsToSave, parties, payGroups, upgrade, usualFor } from './options'
import type { Commitment } from './types'

const make = (id: string, o: Partial<Commitment>): Commitment => upgrade({
  id, name: id, category: 'bill', financier: '', provider: '', spendType: 'other', frequency: 'monthly', amount: 1,
  installments: null, firstDueDate: '2026-01-27', autoDebit: false, paidByOther: false, account: '', payGroup: '', notes: '',
  archivedAt: null, createdAt: '2026-11-28T09:00:00', ...o,
})
const items = [
  make('phone', { financier: 'Telco', payGroup: 'Telco', spendType: 'telecom' }),
  make('tv', { financier: 'Telco', provider: 'Films', payGroup: 'Telco', category: 'subscription', spendType: 'entertainment' }),
  make('loan', { financier: 'Bank', category: 'loan', spendType: 'loan', account: 'Main' }),
  make('dinner', { provider: 'FoodApp', category: 'tabby', payGroup: 'Tabby', spendType: 'restaurants' }),
]
const values = (o: { value: string }[]) => o.map((x) => x.value)

describe('lists', () => {
  it('offers used and added values, most used first, without hidden ones', () => {
    expect(values(listOptions('financier', items, []))).toEqual(['Telco', 'tabby', 'Bank', 'tamara'])
    expect(values(listOptions('financier', items, [
      { kind: 'financier', value: 'Bank', hidden: true }, { kind: 'financier', value: 'Gym', hidden: false },
    ]))).toEqual(['Telco', 'tabby', 'tamara', 'Gym'])
    expect(values(listOptions('provider', items, []))).toEqual(['Films', 'FoodApp'])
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
  it('groups: in use first, then whoever is paid for ones that are not grouped yet', () => {
    expect(payGroups(items).map((g) => [g.value, g.members.length, g.exists])).toEqual([
      ['Telco', 2, true], ['Tabby', 1, true], ['Bank', 1, false],
    ])
  })
  it('suggests what the shop and who is paid usually have', () => {
    expect(usualFor({ financier: 'Bank', provider: '' }, items)).toEqual({ spendType: 'loan', account: 'Main', category: 'loan', payGroup: undefined })
    expect(usualFor({ financier: 'Telco', provider: 'Films' }, items)).toMatchObject({ spendType: 'entertainment', payGroup: 'Telco' })
    // What was bought through Tabby before says nothing about another shop
    expect(usualFor({ financier: 'tabby', provider: 'Shoes' }, items)).toMatchObject({ spendType: undefined, category: 'tabby', payGroup: 'Tabby' })
    expect(usualFor({ financier: 'tamara', provider: 'FoodApp' }, items)).toMatchObject({ spendType: 'restaurants', category: 'tamara' })
  })
  it('reads copies of an older version, where the provider was who is paid', () => {
    const { financier: _, ...old } = make('x', { provider: 'Bank' })
    expect(upgrade(old as Commitment)).toMatchObject({ financier: 'Bank', provider: '' })
    expect(upgrade({ ...old, category: 'tamara', provider: 'Shop' } as Commitment)).toMatchObject({ financier: 'tamara', provider: 'Shop' })
    const now = make('y', { provider: 'Shop' })
    expect(upgrade(now)).toBe(now)
  })
  it('names who is paid and the shop, without Tabby and Tamara', () => {
    expect(items.map(parties)).toEqual([['Telco'], ['Telco', 'Films'], ['Bank'], ['FoodApp']])
  })
  it('search ignores Arabic spelling variants', () => expect(fold(' أهلي مكتبة ')).toBe('اهلي مكتبه'))
})
