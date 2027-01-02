import { fold } from '../text.ts'
import type { Kind } from './types.ts'

/** Building blocks shared by the parsers. All of them expect normalized text. */

const NOT_LETTER_BEFORE = '(?<![\\p{L}\\d])'
const NOT_LETTER_AFTER = '(?!\\p{L})'
const word = (alternatives: string) => new RegExp(`${NOT_LETTER_BEFORE}(?:${alternatives})${NOT_LETTER_AFTER}`, 'u')

/** In order: a declined purchase is declined, and a refunded purchase is a refund. */
const KINDS: [Kind, RegExp][] = [
  ['declined', word('(?:ال)?مرفوض[هة]?|رفض(?:ت)?|لم تتم|لم يتم|تعذر(?:ت)?|فشل(?:ت)?|غير (?:ناجح[هة]?|كاف[يه]?)|declined|rejected|unsuccessful|failed|not approved|insufficient')],
  ['refund', word('(?:ال)?استرداد|(?:ال)?استرجاع|مسترد(?:ه)?|(?:ال)?مرتجع|عكس (?:ال)?عمليه|اعاده مبلغ|refund(?:ed)?|revers(?:al|ed)')],
  ['purchase', word('سجل مصروف')],
  ['bill_payment', word('(?:ل|ال)?سداد|مدفوعات|(?:دفع )?(?:ال)?فاتوره|sadad|bill(?: payment)?')],
  ['transfer_in', word('(?:ال)?(?:حواله|تحويل)(?: [\\p{L}]+)? وارد[هة]?|ايداع|اضافه مبلغ|incoming|received|credited|deposit(?:ed)?')],
  ['transfer_out', word('(?:ال)?(?:حواله|تحويل)(?: [\\p{L}]+)? صادر[هة]?|(?:ال)?(?:حواله|تحويل)(?: داخلي[هة]?)? بين حسابا\\p{L}+|(?:transfer )?between your accounts|outgoing|transfer(?:red)? to|sent to')],
  ['purchase', word('(?:ال)?شراء|(?:ال)?مشتريات|نقاط (?:ال)?بيع|purchase[ds]?|pos|point of sale')],
]

export const findKind = (text: string): Kind => {
  const s = fold(text)
  return KINDS.find(([, re]) => re.test(s))?.[0] ?? 'unknown'
}

const CURRENCIES: [string, string][] = [
  ['SAR', 'sar|s\\.r\\.?|sr|ر\\.? ?س\\.?|ريالا?(?: سعودي)?|\\u20C1|\\uFDFC'],
  ['USD', 'usd|us\\$|\\$|دولار(?: امريكي)?'],
  ['EUR', 'eur|€|يورو'],
  ['GBP', 'gbp|£|جنيه استرليني'],
  ['AED', 'aed|درهم اماراتي'],
  ['KWD', 'kwd|دينار كويتي'],
  ['BHD', 'bhd|دينار بحريني'],
  ...['QAR', 'OMR', 'EGP', 'JOD', 'TRY', 'INR', 'PKR', 'PHP', 'IDR', 'CNY', 'JPY', 'CHF', 'CAD', 'AUD', 'MYR', 'THB']
    .map((c): [string, string] => [c, c.toLowerCase()]),
]
const ANY_CURRENCY = CURRENCIES.map(([, re]) => re).join('|')
const currencyCode = (s: string) => CURRENCIES.find(([, re]) => new RegExp(`^(?:${re})$`, 'u').test(s))?.[0] ?? null

const NUMBER = '(?<![\\d.,*])(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,3})?(?![\\d*]|[.,]\\d)'
const MONEY = new RegExp(
  // The currency may be stuck to "ب", as in بSAR 54
  `(?:(?<!\\p{L})|(?<=(?<!\\p{L})ب))(?<c1>${ANY_CURRENCY}) ?:? ?(?<n1>${NUMBER})|(?<n2>${NUMBER}) ?(?<c2>${ANY_CURRENCY})(?!\\p{L})`, 'gu')
const LABELLED = new RegExp(`(?:مبلغ|amount|قيمه)(?: العمليه)? ?[:=]? ?(?<n>${NUMBER})`, 'gu')
/** Amounts that are not the amount of the transaction */
const OTHER_AMOUNT = /(?<!\p{L})(?:و?(?:ال)?(?:رصيد|متاح|متبقي|باقي|رسوم|رسم|ضريبه|عموله|حد|سقف)|رصيدك|balance|available|avail|bal|remaining|limit|fees?|vat|charges?)(?!\p{L})[^\n\d]{0,25}$/u
const AMOUNT_LABEL = /(?:مبلغ|قيمه|amount|(?<!\p{L})ب|(?<!\p{L})for|(?<!\p{L})of)(?:\s?العمليه)?[ :=]*$/u

interface Money { value: number; currency: string | null; labelled: boolean }

/** The one amount the message states for the transaction, or null if there is none or it is not clear which. */
export function findAmount(text: string): { amount: number; currency: string | null } | null {
  const s = fold(text)
  const found: Money[] = []
  const add = (at: number, number: string, currency: string | null) => {
    const before = s.slice(s.lastIndexOf('\n', at - 1) + 1, at)
    const value = Number(number.replace(/,/g, ''))
    if (value > 0 && value < 1e10 && !OTHER_AMOUNT.test(before)) {
      found.push({ value, currency, labelled: AMOUNT_LABEL.test(before) })
    }
  }
  for (const m of s.matchAll(MONEY)) {
    add(m.index, (m.groups!.n1 ?? m.groups!.n2)!, currencyCode((m.groups!.c1 ?? m.groups!.c2)!))
  }
  if (!found.length) {
    for (const m of s.matchAll(LABELLED)) add(m.index, m.groups!.n!, null)
  }
  const one = (list: Money[]) => (new Set(list.map((x) => `${x.value} ${x.currency}`)).size === 1 ? list[0]! : null)
  // A purchase abroad often adds its value in riyals. The foreign amount is the transaction; the user reviews it.
  const foreign = found.filter((x) => x.currency && x.currency !== 'SAR')
  const pick = one(foreign.length ? foreign : found) ?? one((foreign.length ? foreign : found).filter((x) => x.labelled))
  return pick && { amount: Math.round(pick.value * 100) / 100, currency: pick.currency }
}

const FIELD_END = new RegExp([
  '[;،؛]', ',(?= |$)', '\\.(?= |$)',
  ' (?:ب?مبلغ|بقيمه|ب?تاريخ|ب?بطاق|(?:من )?حساب|ال?رصيد|رسوم|الساعه|في \\d|يوم \\d|on \\d|at \\d)',
  ' (?:on|with|using) (?:your )?card', ` for (?:${ANY_CURRENCY}) ?\\d`,
  ' (?:date|time|card|amount|bal|balance|avail(?:able)?)[ :]+(?:is )?[\\d*]',
  `(?: |^)(?:${ANY_CURRENCY}) ?\\d`, `(?: |^)\\d[\\d,.]* ?(?:${ANY_CURRENCY})(?!\\p{L})`,
  '(?: |^)\\d{1,4}[-/]\\d{1,2}[-/]\\d{1,4}',
].join('|'), 'u')
/** The user's own account or card, not the other party */
const OWN = /^(?:حساب|بطاق|راتب|your |my |account|acct|a\/c|card)/

/** The text after one of these labels, up to the end of the line or the next field. */
export function findAfter(text: string, labels: string): string | null {
  const s = fold(text)
  for (const m of s.matchAll(new RegExp(`${NOT_LETTER_BEFORE}(?:${labels})(?: ?[:=] ?| )(?=\\S)`, 'gu'))) {
    const from = m.index + m[0].length
    const rest = s.slice(from).split('\n')[0]!
    const end = rest.search(FIELD_END)
    const length = end < 0 ? rest.length : end
    const value = text.slice(from, from + length).replace(/^[-:*.\s]+|[-:*\s]+$/g, '').slice(0, 100)
    if (/\p{L}/u.test(value) && !OWN.test(fold(value))) return value
  }
  return null
}

/** An account or card: its digits, then a mask, a separator or nothing */
const OWN_NUMBER = /^[*•]*\d{3,6}(?:[*xX•;]|$)/

/** The name on a line that starts with this label, even when the label is stuck to it: منCORNER CAFE */
export function findStuck(text: string, label: string): string | null {
  for (const line of text.split('\n')) {
    if (!fold(line).startsWith(label)) continue
    const value = line.slice(label.length).replace(/^[ :]+/, '').trim()
    if (/\p{L}/u.test(value) && !OWN_NUMBER.test(value)) return value.slice(0, 100)
  }
  return null
}

const DAY = 86400000

/** A date near the time of arrival. Two possible readings give null instead of a guess. */
export function findDate(text: string, receivedAt: Date): string | null {
  const readings = new Set<string>()
  const add = (y: string, m: string, d: string) => {
    const year = y.length === 2 ? 2000 + Number(y) : Number(y)
    const t = Date.UTC(year, Number(m) - 1, Number(d))
    const iso = new Date(t).toISOString().slice(0, 10)
    const real = iso === `${year}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
    const age = receivedAt.getTime() - t
    if (real && age > -2 * DAY && age < 8 * DAY) readings.add(iso)
  }
  for (const [, a, b, c] of text.matchAll(/(?<![\d/.-])(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})(?![\d/-])/g)) {
    if (a!.length === 4) add(a!, b!, c!)
    else if (c!.length === 4) { add(c!, b!, a!); add(c!, a!, b!) }
    else if (a!.length <= 2 && c!.length === 2) { add(c!, b!, a!); add(c!, a!, b!); if (a!.length === 2) add(a!, b!, c!) }
  }
  return readings.size === 1 ? [...readings][0]! : null
}
