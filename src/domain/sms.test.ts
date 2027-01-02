import { describe, expect, it } from 'vitest'
import { cycleIndex } from './cycle'
import { autoSpendType, bestMatch, byPurchaseUse, matchMessage, merchantKey, messageDate, payableItems, riyals, suggestSpendType } from './sms'
import { summarize, type MoneyState } from './summary'
import { upgrade } from './options'
import type { Commitment, SmsMessage } from './types'

// Fictional data only.
const TODAY = '2026-11-28'
const NOW = cycleIndex(TODAY, 27)
const make = (id: string, o: Partial<Commitment>): Commitment => upgrade({
  id, name: id, category: 'bill', financier: '', provider: '', spendType: 'telecom', frequency: 'monthly', amount: 100, installments: null,
  firstDueDate: '2026-01-27', autoDebit: false, paidByOther: false, account: '', payGroup: '', notes: '', archivedAt: null, createdAt: '2026-11-28T09:00:00', ...o,
})
const sms = (o: Partial<SmsMessage>): SmsMessage => ({
  id: 'm', receivedAt: '2026-11-28T09:00:00Z', sender: '', redactedText: 'x', kind: 'purchase', amount: 45, currency: 'SAR',
  merchant: 'مقهى الركن', occurredOn: null, status: 'pending', ...o,
})
const paid = (commitmentId: string, smsId: string | null = null) =>
  ({ id: `p-${commitmentId}`, commitmentId, cycleIndex: NOW, paidAt: TODAY, actualAmount: 100, smsId })
const state = (commitments: Commitment[], o: Partial<MoneyState> = {}): MoneyState => ({
  settings: { payday: 27 }, salaries: [{ fromCycle: 0, reason: 'first', basic: 10000, review: null, items: [] }], commitments, payments: [], budgets: [], expenses: [], ...o,
})
const names = (m: SmsMessage, s: MoneyState) => matchMessage(m, s, TODAY).map((x) => `${x.name}${x.recorded ? ' (recorded)' : ''}:${x.score}`)

const net = make('نت', { financier: 'شبكة', amount: 290, payGroup: 'شبكة' })
const phone = make('جوال', { financier: 'شبكة', amount: 180, payGroup: 'شبكة' })
const rent = make('إيجار', { category: 'housing', amount: 2100 })
const dinner = make('عشاء', { category: 'tabby', provider: 'مطعم الركن', amount: 95, payGroup: 'تابي', firstDueDate: '2026-11-28', installments: 1 })
const lunch = make('غداء', { category: 'tabby', provider: 'مطعم الركن', amount: 62, payGroup: 'تابي', firstDueDate: '2026-11-28', installments: 1 })
const all = [net, phone, rent, dinner, lunch]

describe('bank messages', () => {
  it('knows a merchant in any branch', () => {
    expect(merchantKey('PANDA 102 ')).toBe(merchantKey('Panda-7'))
    expect(merchantKey('مقهى الرّكن')).toBe(merchantKey('مقهي الركن 3'))
    expect(merchantKey('360')).toBe('360')
  })
  it('lists everyday spend types before the ones of commitments', () => {
    const list = ['loan', 'fuel', 'restaurants', 'قهوة'].map((value) => ({ value }))
    expect(byPurchaseUse(list, [{ spendType: 'قهوة' }]).map((o) => o.value)).toEqual(['قهوة', 'restaurants', 'fuel', 'loan'])
  })
  it('uses the date in the message first', () => {
    expect(messageDate(sms({ occurredOn: '2026-11-26' }))).toBe('2026-11-26')
    expect(messageDate(sms({}))).toBe('2026-11-28')
  })
  it('does not read a foreign amount as riyals', () => {
    expect(riyals(sms({ currency: 'USD' }))).toBeNull()
    expect(riyals(sms({ currency: null }))).toBe(45)
  })
  it('suggests the confirmed type first, then the commitments\'', () => {
    const rules = [{ merchantPattern: merchantKey('شبكة'), spendType: 'gifts' }]
    expect(suggestSpendType(sms({ merchant: 'شبكة' }), [], all)).toBe('telecom')
    expect(suggestSpendType(sms({ merchant: 'شبكة 5' }), rules, all)).toBe('gifts')
    expect(suggestSpendType(sms({}), rules, all)).toBeNull()
  })
})

describe('matching a message to a due commitment', () => {
  it('matches by amount and by who is paid, best first', () => {
    expect(names(sms({ kind: 'bill_payment', merchant: 'شركة شبكة', amount: 290 }), state(all))).toEqual(['نت:5', 'جوال:2'])
    expect(names(sms({ kind: 'transfer_out', merchant: 'محمد', amount: 2100 }), state(all))).toEqual(['إيجار:3'])
    expect(names(sms({}), state(all))).toEqual([])
  })
  it('matches a whole group by its total', () => {
    const best = bestMatch(matchMessage(sms({ kind: 'bill_payment', merchant: 'شبكة', amount: 470 }), state(all), TODAY))
    expect(best).toMatchObject({ name: 'شبكة', score: 5 })
    expect(best!.items).toHaveLength(2)
  })
  it('matches Tabby by its own name, not by the shop', () => {
    expect(names(sms({ merchant: 'مطعم الركن', amount: 30 }), state(all))).toEqual([])
    expect(names(sms({ merchant: 'TABBY', amount: 157 }), state(all))[0]).toBe('تابي:5')
    expect(names(sms({ merchant: 'Tabby FZ', amount: 62 }), state(all))[0]).toBe('غداء:5')
  })
  it('matches a purchase financed by a bank by the bank, not by the shop', () => {
    const fridge = state([make('ثلاجة', { category: 'installment_purchase', financier: 'بنك الواحة', provider: 'متجر الأجهزة', amount: 300 })])
    expect(names(sms({ merchant: 'متجر الأجهزة', amount: 45 }), fridge)).toEqual([])
    expect(names(sms({ kind: 'bill_payment', merchant: 'بنك الواحة', amount: 300 }), fridge)).toEqual(['ثلاجة:5'])
  })
  it('matches what has come due of a group, paid in one go', () => {
    const later = make('سماعة', { category: 'tabby', amount: 210, payGroup: 'تابي', firstDueDate: '2026-12-15', installments: 3 })
    const group = state([...all, later])
    const best = bestMatch(matchMessage(sms({ merchant: 'Tabby', amount: 157 }), group, TODAY))
    expect(best).toMatchObject({ name: 'تابي', score: 5, recorded: false })
    expect(best!.items.map((d) => d.commitment.id).sort()).toEqual(['عشاء', 'غداء'].sort())
    expect(names(sms({ merchant: 'Tabby', amount: 367 }), group)[0]).toBe('تابي:5')
    // 95 + 210 would leave out the earlier 62
    expect(names(sms({ merchant: 'Tabby', amount: 305 }), group).some((n) => n.startsWith('تابي'))).toBe(false)
  })
  it('does not count a group twice when its items were marked by hand', () => {
    const byHand = state(all, { payments: [{ ...paid('عشاء'), actualAmount: 95 }, { ...paid('غداء'), actualAmount: 62 }] })
    expect(names(sms({ merchant: 'Tabby', amount: 157 }), byHand)).toEqual(['تابي (recorded):5'])
    expect(names(sms({ merchant: 'مقهى', amount: 157 }), byHand)).toEqual([])
  })
  it('knows a biller by the name the bank gives it', () => {
    const bills = state([make('كهرباء البيت', { financier: 'SEC', amount: 130 }), make('النت', { financier: 'سلام', amount: 240 })])
    expect(names(sms({ kind: 'bill_payment', merchant: 'الشركة السعودية للكهرباء', amount: 155 }), bills)).toEqual(['كهرباء البيت:2'])
    expect(names(sms({ kind: 'bill_payment', merchant: 'سالم', amount: 240 }), bills)).toEqual(['النت:5'])
    expect(names(sms({ merchant: 'سالم', amount: 15 }), bills)).toEqual([])
  })
  it('does not choose between equal matches', () => {
    const twins = [make('أ', { amount: 45 }), make('ب', { amount: 45 })]
    const matches = matchMessage(sms({}), state(twins), TODAY)
    expect(matches).toHaveLength(2)
    expect(bestMatch(matches)).toBeNull()
  })
  it('notices a commitment already marked as paid by hand, but not one paid by another message', () => {
    const m = sms({ kind: 'transfer_out', merchant: 'محمد', amount: 2100 })
    expect(names(m, state(all, { payments: [paid('إيجار')].map((p) => ({ ...p, actualAmount: 2100 })) }))).toEqual(['إيجار (recorded):3'])
    expect(names(m, state(all, { payments: [paid('إيجار', 'other')].map((p) => ({ ...p, actualAmount: 2100 })) }))).toEqual([])
  })
  it('never matches money coming in or a declined message', () => {
    for (const kind of ['transfer_in', 'refund', 'declined', 'unknown'] as const) expect(names(sms({ kind, amount: 2100 }), state(all))).toEqual([])
  })
  it('offers the next cycle once its salary has arrived', () => {
    // 27 Nov 2026 is a Friday, so the salary comes on Thursday the 26th
    const cycles = (occurredOn: string) => payableItems(sms({ occurredOn }), state([rent]), occurredOn).map((d) => d.cycle)
    expect(cycles('2026-11-25')).toEqual([NOW - 1])
    expect(cycles('2026-11-26')).toEqual([NOW - 1, NOW])
  })
})

describe('filing without asking', () => {
  const rules = [{ merchantPattern: merchantKey('مقهى الركن'), spendType: 'restaurants' }]
  const auto = (o: Partial<SmsMessage>, commitments = all) => autoSpendType(sms(o), state(commitments), rules, TODAY)
  it('only for a purchase in riyals from a confirmed merchant', () => {
    expect(auto({})).toBe('restaurants')
    expect(auto({ merchant: 'متجر جديد' })).toBeNull()
    expect(auto({ currency: 'USD' })).toBeNull()
    expect(auto({ currency: null })).toBeNull()
    expect(auto({ amount: null })).toBeNull()
    expect(auto({ status: 'ignored' })).toBeNull()
    for (const kind of ['transfer_out', 'refund', 'declined', 'unknown', 'bill_payment'] as const) expect(auto({ kind })).toBeNull()
  })
  it('not when it could be a commitment', () => {
    expect(auto({}, [make('اشتراك', { amount: 45 })])).toBeNull()
  })
})

it('a refund lowers spending', () => {
  const e = (amount: number) => ({ id: String(amount), date: TODAY, description: '', spendType: 'shopping', amount, method: '', smsId: null })
  expect(summarize(state([], { expenses: [e(200), e(-50)] }), NOW, TODAY).unbudgetedSpending).toBe(150)
})
