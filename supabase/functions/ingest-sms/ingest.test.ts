import { describe, expect, it, vi } from 'vitest'
import { handle, sha256, type StoredMessage } from './handler.ts'
import { isCode, normalize, redact } from './text.ts'
import { parse } from './parsers/index.ts'

// All messages, names and numbers here are made up.
const NOW = new Date('2026-11-28T11:00:00Z')
const TOKEN = 'ratib_test-token-that-is-long-enough'
const read = (text: string) => parse(redact(normalize(text)), '', NOW)

const send = async (body: unknown, { token = TOKEN, store = vi.fn(async (_: string, m: StoredMessage | null): Promise<string> => (m ? 'saved' : 'ok')), method = 'POST' } = {}) => {
  const res = await handle(new Request('https://example.com', {
    method, headers: token ? { 'x-ingest-token': token } : {},
    ...(method === 'POST' ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  }), { store, now: () => NOW })
  return { code: res.status, ...(await res.json()) as { status: string; message: string }, store, saved: store.mock.calls[0]?.[1] }
}

describe('parsing', () => {
  it('reads an Arabic purchase', () => {
    expect(read('شراء عبر نقاط البيع\nبطاقة: **1234\nلدى: مقهى الركن\nمبلغ: ٢٥٫٥٠ ر.س\nالرصيد: 5,000.00 ر.س\nفي: 28/11/2026 13:55'))
      .toEqual({ kind: 'purchase', amount: 25.5, currency: 'SAR', merchant: 'مقهى الركن', occurredOn: '2026-11-28' })
    expect(read('شراء بمبلغ 1,250 ريال لدى متجر الأجهزة بتاريخ 2026-11-27 الرصيد المتاح 300 ريال'))
      .toEqual({ kind: 'purchase', amount: 1250, currency: 'SAR', merchant: 'متجر الأجهزة', occurredOn: '2026-11-27' })
  })
  it('reads an English purchase', () => {
    expect(read('POS Purchase of SAR 48.00 at CORNER CAFE on 28-11-26. Card **1234. Available balance: SAR 900.10'))
      .toEqual({ kind: 'purchase', amount: 48, currency: 'SAR', merchant: 'CORNER CAFE', occurredOn: '2026-11-28' })
  })
  it('reads the manual shortcut', () => {
    expect(read('سجّل مصروف: 25.5 ريال لدى قهوة الصباح')).toMatchObject({ kind: 'purchase', amount: 25.5, currency: 'SAR', merchant: 'قهوة الصباح' })
  })
  it.each([
    ['شراء-POS\nبـ12 SAR\nمنCORNER CA\nمدى-ابل*1234\n28/11/26 12:40', 12, 'CORNER CA'],
    ['شراء انترنت\nبـ73.25 SAR\nمن9876*\nمنBOOK Shop\nمدى-ابل*1234\n28/11/26 11:05', 73.25, 'BOOK Shop'],
    ['شراء PoS\nمن4321;فيزا-Apple Pay\nبـ1,084.50SR\nمنمحطة الوادي \n28/11/26 14:10', 1084.5, 'محطة الوادي'],
    ['شراء-POS\nبـ9 SAR\nمن7 DAYS\nمدى-ابل*1234\n28/11/26 12:40', 9, '7 DAYS'],
    ['شراء-POS\nبـ9 SAR\nمن9876*\nمدى-ابل*1234\n28/11/26 12:40', 9, null],
  ])('reads labels stuck to their values: %s', (text, amount, merchant) => {
    expect(read(text)).toEqual({ kind: 'purchase', amount, currency: 'SAR', merchant, occurredOn: '2026-11-28' })
  })
  it('reads a transfer with stuck labels, and one between own accounts', () => {
    expect(read('حوالة داخلية صادرة\nبـ700 SAR\nمن9876*\nالى5555*\nالىمحمد علي')).toMatchObject({ kind: 'transfer_out', amount: 700, merchant: 'محمد علي' })
    expect(read('حوالة واردة\nبـ700 SAR\nالى9876*\nمنمحمد علي')).toMatchObject({ kind: 'transfer_in', amount: 700, merchant: 'محمد علي' })
    expect(read('تحويل بين حساباتك\nمبلغ: 700 ريال')).toMatchObject({ kind: 'transfer_out', amount: 700, merchant: null })
  })
  it.each([
    ['سداد فاتورة\nالجهة: شركة الاتصالات\nالمبلغ: 290 ر.س', 'bill_payment', 290, 'شركة الاتصالات'],
    ['حوالة محلية صادرة\nالمبلغ: SAR 700\nإلى: محمد علي\nمن: **1234', 'transfer_out', 700, 'محمد علي'],
    ['حوالة واردة\nمبلغ: 700 ريال\nمن: محمد علي', 'transfer_in', 700, 'محمد علي'],
    ['Incoming transfer of SAR 700 from SAMI', 'transfer_in', 700, 'SAMI'],
    ['استرداد مبلغ شراء 40 ريال من عند متجر الكتب', 'refund', 40, 'متجر الكتب'],
    ['Refund: SAR 40 at BOOK SHOP', 'refund', 40, 'BOOK SHOP'],
    ['عملية شراء مرفوضة\nمبلغ: 90 ر.س\nلدى: متجر', 'declined', 90, 'متجر'],
    ['Purchase declined: insufficient funds. SAR 90 at SHOP', 'declined', 90, 'SHOP'],
  ])('%s', (text, kind, amount, merchant) => {
    expect(read(text)).toMatchObject({ kind, amount, merchant })
  })
  it.each([
    ['شراء PoS\nعبر:3141;مدى-ابل باي\nبـSAR 41\nلـCORNER CAFE\n\u061C28/11/26 13:55', { kind: 'purchase', amount: 41, currency: 'SAR', merchant: 'CORNER CAFE', occurredOn: '2026-11-28' }],
    ['سداد فاتورة\nمن:2718\nمبلغ:SAR 260\nمفوتر:099\nالخدمة:شركة الماء \nالفاتورة:**1618 \n28/11/26 13:02', { kind: 'bill_payment', amount: 260, merchant: 'شركة الماء' }],
    ['حوالة واردة بين حساباتك\nب:SR 45\nل:2718\nمن:1414\n28/11/26 13:01', { kind: 'transfer_in', amount: 45, merchant: null }],
    ['شراء إنترنت\nفيزا45.50 SAR\nرصيد900.10\nلدىCORNER CAFE\n2026-11-28 13:55', { kind: 'purchase', amount: 45.5, merchant: 'CORNER CAFE', sender: 'barq' }],
    ['حوالة صادرة محلية\nمبلغ310.00SAR\nرسوم0.00SAR\nلحساب2718\n2026-11-28 13:55', { kind: 'transfer_out', amount: 310, merchant: null, sender: 'barq' }],
    ['حوالة صادرة محلية ب820.25 SAR\nل*2718 محمد ع.\n28/11/26 13:32', { kind: 'transfer_out', amount: 820.25, merchant: 'محمد ع.' }],
    ['خصم قسط تمويل\nمن 111*222\nالقسط 1,910 SAR\nالمبلغ المتبقي 40000 SAR\nلـ تمويل شخصي\nفي 28/11/26 04:20', { kind: 'bill_payment', amount: 1910, merchant: 'تمويل شخصي' }],
    ['رصيد غير كافي-شراء عبر الإنترنت\nمن:3141;فيزا-Apple Pay\nب:72.10SR \nفي:BOOK SHOP\n28/11/26 12:12', { kind: 'declined', amount: 72.1, merchant: 'BOOK SHOP' }],
    ['ايداع رواتب\nمبلغ SAR 9000\nحساب9876*\nفي 28/11/26 01:50', { kind: 'transfer_in', amount: 9000 }],
    ['Local POS Purchase\nAmount: SAR 13.50\nCard: *3141 - mada (Apple Pay)\nAt: CORNER CAFE\nOn: 2026-11-28 13:55', { kind: 'purchase', amount: 13.5, currency: 'SAR', merchant: 'CORNER CAFE', occurredOn: '2026-11-28' }],
    ['Local Online Purchase\nAmount: SAR 88.25\nCard: *3141 - mada (Apple Pay)\nAt: BOOK*Shop\nAccount number: *2718\nOn: 2026-11-28 13:55', { kind: 'purchase', amount: 88.25, merchant: 'BOOK*Shop' }],
    ['حوالة بين حساباتك\nمبلغ:SR 45\nمن:1414\nالى:2718\n26/11/28 13:01', { kind: 'transfer_out', amount: 45, merchant: null, occurredOn: '2026-11-28' }],
  ])('reads each bank: %s', (text, want) => {
    expect(read(text)).toMatchObject(want)
  })
  it('corrects a purchase that the bank dates to the next day', () => {
    const on = (time: string, arrived: string) =>
      parse(redact(normalize(`شراء PoS\nعبر:3141;مدى-ابل باي\nبـSAR 41\nلـSHOP\n${time}`)), '', new Date(arrived)).occurredOn
    // 21:59 in Riyadh is 18:59 UTC
    expect(on('27/11/26 21:59', '2026-11-26T18:58:00Z')).toBe('2026-11-26')
    expect(on('27/11/26 21:59', '2026-11-27T06:00:00Z')).toBe('2026-11-26')
    expect(on('01/12/26 21:59', '2026-11-30T18:58:00Z')).toBe('2026-11-30')
    // The bank's clock is a minute ahead
    expect(on('26/11/26 12:53', '2026-11-26T09:52:00Z')).toBe('2026-11-26')
  })
  it('keeps the foreign amount of a purchase abroad', () => {
    expect(read('شراء إنترنت\nمبلغ: 10 USD\nالقيمة بالريال 37.50 SAR\nلدى: APP STORE')).toMatchObject({ amount: 10, currency: 'USD', merchant: 'APP STORE' })
  })
  it('never guesses an amount', () => {
    expect(read('عزيزي العميل، تم تحديث بياناتك 500 ريال')).toEqual({ kind: 'unknown', amount: null, currency: null, merchant: null, occurredOn: null })
    expect(read('شراء 50 ريال و 60 ريال').amount).toBeNull()
    expect(read('شراء جديد. الرصيد المتاح: 800 ريال').amount).toBeNull()
    expect(read('شراء جديد من البطاقة 4321').amount).toBeNull()
    expect(read('شراء مبلغ 1.234,56 ريال').amount).toBeNull()
  })
  it('does not guess between two readings of a date', () => {
    expect(parse('شراء 5 ريال 06-05-2026', '', new Date('2026-05-06T10:00:00Z')).occurredOn).toBe('2026-05-06')
    expect(parse('شراء 5 ريال 05-04-05', '', new Date('2005-04-05T10:00:00Z')).occurredOn).toBe('2005-04-05')
    expect(parse('شراء 5 ريال 02-03-2026', '', new Date('2026-09-01T10:00:00Z')).occurredOn).toBeNull()
    expect(parse('شراء 5 ريال 05-06-07', '', new Date('2007-06-06T10:00:00Z')).occurredOn).toBe('2007-06-05')
  })
})

describe('masking', () => {
  it.each([
    ['بطاقة 4000 1234 5678 9010', 'بطاقة **9010'],
    ['card 4000123456789010.', 'card **9010.'],
    ['card 4000-1234-5678-9010', 'card **9010'],
    ['4000 12******9010', '4000 12******9010'],
    ['400012******9010', '**9010'],
    ['IBAN SA0380000000608010167519 end', 'IBAN **7519 end'],
    ['آيبان SA03 8000 0000 6080 1016 7519', 'آيبان **7519'],
    ['حساب: 12345678901234', 'حساب: **1234'],
    ['من حسابك رقم 123456', 'من حسابك رقم **3456'],
    ['ref.1234567890', 'ref.**7890'],
    ['حساب 001-123456-001 في 28-11-2026', 'حساب **6001 في 28-11-2026'],
    ['حساب ١٢٣٤٥٦٧٨٩٠', 'حساب **7890'],
    ['مبلغ 1234567.50 ريال في 2026-11-28 13:55', 'مبلغ 1234567.50 ريال في 2026-11-28 13:55'],
    ['مبلغ 12500 ريال', 'مبلغ 12500 ريال'],
  ])('%s', (text, want) => expect(redact(normalize(text))).toBe(want))
})

describe('codes', () => {
  it.each(['رمز التحقق 1234', 'الرّمـز: 1234', 'ر\u200Fمز 1234', 'Your OTP is 1234', 'code: 1234', 'Passcode 1234', 'one-time password 12', 'كلمة المرور المؤقتة 12'])(
    '%s', (text) => expect(isCode(normalize(text))).toBe(true))
  it.each(['شراء 5 ريال لدى مقهى', 'Purchase at BARCODES SHOP'])('%s is not a code', (text) => expect(isCode(normalize(text))).toBe(false))
})

describe('request', () => {
  it('stores a masked and parsed message under the hash of the token', async () => {
    const r = await send({ text: 'شراء بمبلغ 30 ريال لدى مقهى\nبطاقة 4000123456789010', sender: 'TestBank' })
    expect(r).toMatchObject({ code: 200, status: 'saved' })
    expect(r.store.mock.calls[0]![0]).toBe(await sha256(TOKEN))
    expect(r.saved).toMatchObject({ redacted_text: 'شراء بمبلغ 30 ريال لدى مقهى\nبطاقة **9010', sender: 'TestBank', kind: 'purchase', amount: 30, received_at: NOW.toISOString() })
    expect(JSON.stringify(r.saved)).not.toContain('400012345678')
  })
  it('names the wallet when the iPhone does not say who sent the message', async () => {
    const text = 'شراء إنترنت\nفيزا45.50 SAR\nرصيد900.10\nلدىSHOP\n2026-11-28 13:55'
    expect((await send({ text })).saved!.sender).toBe('barq')
    expect((await send({ text, sender: 'Wallet' })).saved!.sender).toBe('Wallet')
    expect((await send({ text: 'شراء 5 ريال' })).saved!.sender).toBe('')
  })
  it('stores an unknown format without an amount', async () => {
    expect((await send({ text: 'رسالة بصيغة جديدة 75 ريال' })).saved).toMatchObject({ kind: 'unknown', amount: null })
  })
  it('gives the same message the same hash', async () => {
    const hash = async (text: string) => (await send({ text })).saved!.content_hash
    expect(await hash('شراء ٣٠ ريال')).toBe(await hash(' شراء  30 ريال '))
    expect(await hash('شراء 30 ريال')).not.toBe(await hash('شراء 31 ريال'))
  })
  it('never stores a code', async () => {
    const r = await send({ text: 'رمز التحقق 1234 لعملية شراء 30 ريال' })
    expect(r).toMatchObject({ code: 200, status: 'code' })
    expect(r.saved).toBeNull()
  })
  it('treats an empty message as a connection test', async () => {
    for (const body of [{ text: '' }, { Text: ' ' }, {}]) expect(await send(body)).toMatchObject({ code: 200, status: 'connected', saved: null })
    expect((await send({ Text: 'شراء 5 ريال' })).status).toBe('saved')
  })
  it('uses the time it is given only if it is believable', async () => {
    const at = async (receivedAt: string) => (await send({ text: 'x', receivedAt })).saved!.received_at
    expect(await at('2026-11-28T13:00:00+03:00')).toBe('2026-11-28T10:00:00.000Z')
    for (const bad of ['yesterday', '2020-01-01', '2027-01-01']) expect(await at(bad)).toBe(NOW.toISOString())
  })
  it('refuses bad requests without storing anything', async () => {
    const none = vi.fn()
    expect((await send({}, { method: 'GET', store: none })).code).toBe(405)
    for (const token of ['', 'short', 'a b'.repeat(20)]) expect((await send({ text: 'x' }, { token, store: none })).code).toBe(401)
    for (const body of ['not json', '[]', 'null', { text: 5 }, { text: 'x', sender: {} }]) expect((await send(body, { store: none })).code).toBe(400)
    expect((await send({ text: 'x'.repeat(2001) }, { store: none })).code).toBe(413)
    expect((await send('x'.repeat(9000), { store: none })).code).toBe(413)
    expect(none).not.toHaveBeenCalled()
  })
  it('passes on what the database says', async () => {
    for (const [status, code] of [['bad_token', 401], ['rate_limited', 429], ['duplicate', 200]] as const) {
      expect(await send({ text: 'x' }, { store: vi.fn(async () => status as string) })).toMatchObject({ status, code })
    }
    expect((await send({ text: 'x' }, { store: vi.fn(async () => { throw new Error('private text') }) }))).toMatchObject({ code: 500, message: 'تعذر الحفظ. حاول مرة أخرى.' })
  })
  it('stays fast on hostile text', async () => {
    const start = performance.now()
    for (const x of ['1 ', 'SA00 ', '1234 ', 'ريال 1,', 'رصيد ', 'حساب', '1-', 'at ', '**']) await send({ text: x.repeat(2000 / x.length) })
    expect(performance.now() - start).toBeLessThan(1500)
  })
})
