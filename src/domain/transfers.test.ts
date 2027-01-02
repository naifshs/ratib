import { expect, it } from 'vitest'
import { dueInCycle } from './cycle'
import { mainAccount, transfers } from './transfers'
import type { Commitment, Payment } from './types'

// Fictional data. 24323 = November 2026.
let n = 0
const c = (account: string, amount: number, o: Partial<Commitment> = {}): Commitment => ({
  id: `c${++n}`, name: `C${n}`, category: 'bill', financier: '', provider: '', spendType: 'other', frequency: 'monthly', amount, installments: null,
  firstDueDate: '2026-01-27', autoDebit: false, paidByOther: false, account, payGroup: '', notes: '', archivedAt: null, createdAt: '2026-01-01T00:00:00Z', ...o,
})
const list = [
  c('Main', 3000), c('Main', 100), c('Main', 50), c('Main', 40), c('Main', 30), c('Main', 20), c('Bills', 2000), c('Bills', 250.5), c('Bills', 0), c('', 80), c('Car', 400),
  c('Bills', 900, { firstDueDate: '2027-03-27' }), c('Bills', 700, { frequency: 'one_time', installments: 1, firstDueDate: '2026-10-27' }),
]
const pay = (x: Commitment, actualAmount: number): Payment => ({ id: 'p', commitmentId: x.id, cycleIndex: 24323, paidAt: '2026-11-28', actualAmount, smsId: null })
const due = (payments: Payment[] = []) => dueInCycle(list, payments, 24323, '2026-11-28', 27)

it('adds up what is due from every account but the main one', () => {
  expect(transfers(due(), 'Main').map((x) => [x.account, x.total, x.paid, x.items.length])).toEqual([['Bills', 2250.5, 0, 2], ['Car', 400, 0, 1]])
})
it('keeps the total when a part of it is paid, with the actual amount', () => {
  expect(transfers(due([pay(list[7]!, 260)]), 'Main')[0]).toMatchObject({ total: 2260, paid: 260 })
})
it('takes the chosen main account, or the most used one', () => {
  expect(mainAccount(list, '')).toBe('Main')
  expect(mainAccount(list, 'Car')).toBe('Car')
  expect(mainAccount(list, 'Renamed')).toBe('Main')
  expect(mainAccount([], '')).toBe('')
  expect(transfers(due(), 'Bills').map((x) => x.account)).toEqual(['Main', 'Car'])
})
