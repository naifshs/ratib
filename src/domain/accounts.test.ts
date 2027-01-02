import { describe, expect, it } from 'vitest'
import { accountOf, keyToLearn, numbersIn, otherHalf, ownTransfer, toKey, unknownNumbers } from './accounts'
import type { AccountKey, SmsKind, SmsMessage } from './types'

// All messages, names and numbers here are made up.
let n = 0
const msg = (kind: SmsKind, redactedText: string, o: Partial<SmsMessage> = {}): SmsMessage => ({
  id: `m${++n}`, receivedAt: '2026-11-28T10:00:00Z', sender: '', redactedText, kind, amount: 100, currency: 'SAR', merchant: null,
  occurredOn: '2026-11-28', status: 'pending', ...o,
})
const KEYS: AccountKey[] = [
  { key: '9876', account: 'Main' }, { key: '1234', account: 'Main' }, { key: '5555', account: 'Bills' },
  { key: 'barq', account: 'Wallet' }, { key: 'stc pay', account: 'STC Bank' },
]
const online = 'شراء انترنت\nب100 SAR\nمن9876*\nمنBOOK SHOP\nمدى-ابل*1234\n28/11/26 11:05'

describe('numbers in a message', () => {
  it.each([
    ['purchase', online, ['9876', '1234'], []],
    ['purchase', 'شراء PoS\nمن4321;فيزا-Apple Pay\nب84.50SR\nمنSTATION\n28/11/26 20:15', ['4321'], []],
    ['purchase', 'شراء بمبلغ 1,250 ريال لدى متجر ببطاقة **1234 بتاريخ 2026-11-27 الرصيد 3000 ريال', ['1234'], []],
    ['purchase', 'POS Purchase of SAR 4800 at CAFE 2020 on 28-11-26. Card XX1234. Balance: SAR 9000', ['1234'], []],
    ['refund', 'استرداد 40 ريال إلى بطاقة **1234', ['1234'], []],
    ['transfer_out', 'حوالة صادرة\nمبلغ: 700 ريال\nمن: **9876\nإلى: محمد\nحساب المستفيد: **5555', ['9876'], ['5555']],
    ['transfer_out', 'حوالة داخلية صادرة\nب700 SAR\nمن9876*\nالى5555*', ['9876'], ['5555']],
    ['transfer_out', 'Outgoing transfer of SAR 700 from account **9876 to account **5555', ['9876'], ['5555']],
    ['transfer_in', 'حوالة واردة\nمبلغ: 700 ريال\nمن: محمد **5555\nإلى حسابك **9876', ['9876'], ['5555']],
    ['transfer_in', 'تم إيداع 700 ريال في حسابك **9876', ['9876'], []],
    ['transfer_out', 'Top up by transfer, total 700 SAR, card **9876', ['9876'], []],
    ['bill_payment', 'سداد فاتورة\nرقم الحساب: **7777\nمبلغ 290 ريال\nمن: **9876', ['9876'], []],
    ['unknown', 'رسالة **1234', [], []],
  ] as [SmsKind, string, string[], string[]][])('%s: %s', (kind, text, own, other) => {
    expect(numbersIn({ kind, redactedText: text })).toEqual({ own, other })
  })
})

it('knows the account by its card or its own number', () => {
  expect(accountOf(msg('purchase', online), KEYS)).toBe('Main')
  expect(accountOf(msg('purchase', online), [])).toBeNull()
})

describe('transfers between own accounts', () => {
  const to = (number: string) => msg('transfer_out', `حوالة صادرة\nمن: **9876\nإلى: **${number}`, { merchant: 'سالم' })
  it('needs the other side to be known', () => {
    expect(ownTransfer(to('5555'), KEYS)).toEqual({ account: 'Bills' })
    expect(ownTransfer(to('6666'), KEYS)).toBeNull()
    expect(ownTransfer(msg('transfer_in', 'حوالة واردة\nمن: **9876\nإلى: **5555'), KEYS)).toEqual({ account: 'Main' })
  })
  it('sees a purchase that fills a wallet', () => {
    const buy = (merchant: string) => ownTransfer(msg('purchase', online, { merchant }), KEYS)
    expect(buy('BARQ FIN 12')).toEqual({ account: 'Wallet' })
    expect(buy('STC-PAY')).toEqual({ account: 'STC Bank' })
    // Names that only look similar
    expect(buy('BARQAN CAFE')).toBeNull()
    expect(buy('STC')).toBeNull()
  })
  it('never takes a refund, a declined or an unknown message for one', () => {
    for (const kind of ['refund', 'declined', 'unknown'] as const) expect(ownTransfer(msg(kind, online, { merchant: 'barq' }), KEYS)).toBeNull()
  })
  it('leaves messages of the wallet itself alone', () => {
    expect(ownTransfer(msg('purchase', 'barq purchase, card **3333', { merchant: 'barq' }), [...KEYS, { key: '3333', account: 'Wallet' }])).toBeNull()
  })
  it('believes the bank when it says so', () => {
    expect(ownTransfer(msg('transfer_out', 'تحويل بين حساباتك\nمبلغ: 700 ريال'), [])).toEqual({ account: '' })
  })
  it('learns the number first, then the name', () => {
    expect(keyToLearn(to('6666'))).toBe('6666')
    expect(keyToLearn(msg('purchase', online, { merchant: 'New Wallet 7' }))).toBe('new wallet')
    expect(keyToLearn(msg('transfer_out', 'حوالة صادرة 50 ريال'))).toBeNull()
  })
  it('offers the other half only for the same amount, the other direction and the same minutes', () => {
    const out = msg('transfer_out', 'حوالة صادرة 100 ريال')
    const into = (o: Partial<SmsMessage>) => msg('transfer_in', 'حوالة واردة 100 ريال', { receivedAt: '2026-11-28T10:03:00Z', ...o })
    const half = into({})
    expect(otherHalf(out, [out, half], [])).toBe(half)
    expect(otherHalf(half, [out, half], [])).toBe(out)
    for (const o of [{ amount: 99 }, { receivedAt: '2026-11-28T11:00:00Z' }, { status: 'confirmed' as const }, { kind: 'purchase' as const }]) {
      expect(otherHalf(out, [out, into(o)], [])).toBeNull()
    }
    const settled = { ...to('5555'), status: 'confirmed' as const }
    expect(otherHalf(half, [settled, half], KEYS)).toBe(settled)
  })
})

it('lists unlinked cards with the account they came with', () => {
  const pos = (card: string, receivedAt: string, merchant: string) => msg('purchase', `شراء-POS\nب5 SAR\nمن${merchant}\nمدى-ابل*${card}`, { receivedAt, merchant })
  const list = [pos('1234', '2026-11-28T12:00:00Z', 'CAFE'), msg('purchase', online), pos('4321', '2026-11-28T09:00:00Z', 'STATION'), pos('1234', '2026-11-27T12:00:00Z', 'OLD')]
  expect(unknownNumbers(list, []).map((g) => [g.numbers, g.count, g.suggested, g.latest.merchant])).toEqual([
    [['1234', '9876'], 3, null, 'CAFE'], [['4321'], 1, null, 'STATION'],
  ])
  expect(unknownNumbers(list, [{ key: '9876', account: 'Main' }])[0]).toMatchObject({ numbers: ['1234'], suggested: 'Main' })
  expect(unknownNumbers(list, [{ key: '9876', account: 'Main' }, { key: '1234', account: 'Main' }, { key: '4321', account: 'Visa' }])).toEqual([])
})

it('reads typed keys', () => {
  expect(['*1234', '5412 7512 3412 3456', 'Barq', '12', '*', 'محفظة برق'].map(toKey)).toEqual(['1234', '3456', 'barq', null, null, 'محفظه برق'])
})
