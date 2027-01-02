import { describe, expect, it } from 'vitest'
import { canRecord, enteredByHand, planCommitment, readPlan, shopName } from './plans'
import { upgrade } from './options'
import type { Commitment, SmsMessage } from './types'

const sms = (redactedText: string, o: Partial<SmsMessage> = {}): SmsMessage => ({
  id: 'm1', receivedAt: '2026-11-28T09:00:00Z', sender: '', redactedText, kind: 'purchase', amount: null, currency: null,
  merchant: null, occurredOn: '2026-11-28', status: 'pending', ...o,
})
const make = (id: string, o: Partial<Commitment>): Commitment => upgrade({
  id, name: id, category: 'tabby', financier: '', provider: '', spendType: 'other', frequency: 'one_time', amount: 100, installments: 1,
  firstDueDate: '2026-12-27', autoDebit: false, paidByOther: false, account: '', payGroup: '', notes: '', archivedAt: null, createdAt: '2026-10-01T09:00:00Z', ...o,
})
const none = { commitments: [], messages: [], rules: [] }

const ONCE = sms('تم تأكيد طلبك للدفع الشهر القادم من FoodApp بمبلغ 50.00 SAR. تاريخ الشراء: 28/11/2026. المبلغ مستحق في 05/01/2027. لمزيد من التفاصيل، زر تطبيق تمارا.')
const LONG = sms('تم تأكيد عملية الشراء لدى Device Shop. نوع التمويل: تمويل طويل الأجل (مرابحة). إجمالي مبلغ التمويل: 2,000 SAR. الدفعة الشهرية: 210.5 SAR. رقم العقد: **1111. التاريخ: 2026-11-28 08:00:00')
const BILL = sms('تم تأكيد طلبك 50.00 SAR من FoodApp وإضافته إلى فاتورة. تتبع المدفوعات على تطبيق تابي: https://example.com/x', { kind: 'bill_payment', amount: 50 })
const SPLIT = sms('تأكيد دفعة مقسمة إلى 4\nالمتجر: Device Shop\nالطلب: 250.50 SAR\nالتاريخ: 28/12/2026', { kind: 'unknown', occurredOn: null })

describe('Tabby and Tamara purchases in messages', () => {
  it('reads a single payment due next month', () => {
    expect(readPlan(ONCE)).toEqual({ service: 'tamara', shop: 'FoodApp', each: 50, total: 50, count: 1, due: '2027-01-05' })
  })
  it('reads one monthly payment of long financing, and leaves out the number of payments it does not state', () => {
    expect(readPlan(LONG)).toEqual({ service: 'tabby', shop: 'Device Shop', each: 210.5, total: 2000, count: null, due: null })
  })
  it('reads a purchase added to the next bill', () => {
    expect(readPlan(BILL)).toEqual({ service: 'tabby', shop: 'FoodApp', each: 50, total: 50, count: 1, due: null })
  })
  it('reads an order split into equal payments, from a message that does not name Tamara', () => {
    expect(readPlan(SPLIT)).toEqual({ service: 'tamara', shop: 'Device Shop', each: 62.63, total: 250.5, count: 4, due: null })
    // Longer ones can include a profit, so one payment is not worked out
    expect(readPlan(sms(SPLIT.redactedText.replace('إلى 4', 'إلى 12')))).toMatchObject({ each: null, total: 250.5, count: 12 })
  })
  it('never splits an amount in other formats', () => {
    const p = readPlan(sms('تابي: تم تأكيد طلبك من متجر الأجهزة بقيمة 400 ريال على 4 دفعات'))!
    expect(p).toMatchObject({ service: 'tabby', shop: 'متجر الأجهزة', each: null, total: 400, count: 4 })
    expect(canRecord(p)).toBe(false)
    expect(readPlan(sms('Tamara: your order from DEVICE SHOP for SAR 400 is confirmed'))).toMatchObject({ service: 'tamara', shop: 'DEVICE SHOP', each: null, total: 400, count: null })
  })
  it.each([
    ['a reminder', 'تذكير من تابي: دفعتك 50 ريال مستحقة غدًا'],
    ['a payment received', 'تم استلام دفعتك 50 ريال. شكرًا من تمارا'],
    ['a payment confirmed', 'تم تأكيد دفعتك 50 ريال في تمارا'],
    ['an offer', 'عروض تمارا وصلت! خصم 50 ريال على طلبك من المتجر'],
    ['the bank about paying the service', 'شراء إنترنت\nمبلغ: 50 ر.س\nلدى: TABBY'],
    ['the bank confirming it', 'تم تأكيد عملية الشراء لدى TABBY بمبلغ 50 ريال'],
    ['an ordinary shop', 'تم تأكيد طلبك من المتجر بمبلغ 50 ريال'],
  ])('leaves alone %s', (_, text) => expect(readPlan(sms(text))).toBeNull())
  it('drops a due date that cannot be one', () => {
    expect(readPlan(sms(ONCE.redactedText.replace('05/01/2027', '31/02/2027')))!.due).toBeNull()
    expect(readPlan(sms(ONCE.redactedText.replace('05/01/2027', '05/01/2026')))!.due).toBeNull()
  })
})

describe('recording them', () => {
  const plan = (m: SmsMessage, s = {}) => planCommitment(m, readPlan(m)!, { ...none, ...s }, 27, 'تمارا')

  it('puts a single payment on the salary of the cycle it is due in, under the id of the message', () => {
    // 27 December 2026 is a Sunday
    expect(plan(ONCE)).toMatchObject({
      id: 'm1', name: 'FoodApp', category: 'tamara', frequency: 'one_time', installments: 1, amount: 50, firstDueDate: '2026-12-27', payGroup: 'تمارا', spendType: 'other',
    })
    // Due before the next salary: it keeps its own date
    expect(plan(sms(ONCE.redactedText.replace('05/01/2027', '20/12/2026'))).firstDueDate).toBe('2026-12-20')
    // No due date: the next salary
    expect(plan(sms('تم تأكيد طلبك للدفع الشهر القادم من FoodApp بمبلغ 50 SAR عبر تمارا')).firstDueDate).toBe('2026-12-27')
  })
  it('starts several payments on the day of purchase, without a number of payments until the user gives it', () => {
    expect(plan(LONG)).toMatchObject({ frequency: 'monthly', installments: null, amount: 210.5, firstDueDate: '2026-11-28' })
  })
  it('puts a purchase on the bill of the next salary, and a split one on the day it was bought', () => {
    expect(plan(BILL)).toMatchObject({ category: 'tabby', frequency: 'one_time', amount: 50, firstDueDate: '2026-12-27' })
    // A date a month ahead is not the day of purchase
    expect(plan(SPLIT)).toMatchObject({ category: 'tamara', frequency: 'monthly', installments: 4, amount: 62.63, firstDueDate: '2026-11-28' })
  })
  it('fills in what the user usually has for the shop', () => {
    const before = make('عشاء', { category: 'tamara', provider: 'FoodApp', spendType: 'restaurants', account: 'الرئيسي', payGroup: 'تمارا ١' })
    expect(plan(ONCE, { commitments: [before] })).toMatchObject({ spendType: 'restaurants', account: 'الرئيسي', payGroup: 'تمارا ١' })
    expect(plan(ONCE, { commitments: [before], rules: [{ merchantPattern: 'foodapp', spendType: 'groceries' }] }).spendType).toBe('groceries')
  })
  it('uses the name the user gave the shop', () => {
    const s = { ...none, commitments: [make('x', { provider: 'معرض ايكيا' })] }
    expect(shopName('IKEA Store', s)).toBe('معرض ايكيا')
    expect(shopName('Another Shop', s)).toBe('Another Shop')
    // Learned from an earlier message that the user completed
    const earlier = { ...ONCE, id: 'm0', status: 'confirmed' as const }
    expect(shopName('FOODAPP', { ...none, messages: [earlier], commitments: [make('m0', { provider: 'تطبيق الأكل' })] })).toBe('تطبيق الأكل')
  })
  it('notices a purchase already entered by hand', () => {
    const mine = make('x', { category: 'tamara', amount: 50, createdAt: '2026-11-28T12:00:00Z' })
    const same = (c: Commitment, messages: SmsMessage[] = []) => enteredByHand(ONCE, readPlan(ONCE)!, { ...none, commitments: [c], messages })?.id
    expect(same(mine)).toBe('x')
    expect(same({ ...mine, amount: 51 })).toBeUndefined()
    expect(same({ ...mine, category: 'tabby' })).toBeUndefined()
    expect(same({ ...mine, installments: 4, frequency: 'monthly' })).toBeUndefined()
    expect(same({ ...mine, createdAt: '2026-11-01T12:00:00Z' })).toBeUndefined()
    // Another purchase with the same amount, from its own message
    expect(same(mine, [{ ...ONCE, id: 'x' }])).toBeUndefined()
  })
})
