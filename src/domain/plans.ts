import { isValid, parseISO } from 'date-fns'
import { cycleIndex, cycleRange, daysBetween, nextSalary, salaryDate } from './cycle'
import { fold, mostCommon, usualFor } from './options'
import { merchantKey, messageDate, riyals, sameName } from './sms'
import { round2 } from './round'
import type { Commitment, MerchantRule, SmsMessage } from './types'

/** A new Tabby or Tamara purchase, as its confirmation message tells it. What the message leaves out stays null. */
export interface Plan {
  service: 'tabby' | 'tamara'
  /** the shop, as the message writes it */
  shop: string | null
  /** one payment */
  each: number | null
  /** the amount of the purchase. For long financing it can be the price before the service's profit. */
  total: number | null
  count: number | null
  /** when a single payment is due */
  due: string | null
}

/* The formats seen so far, with made-up values. The last one is Tamara's, though it does not say so:
 *   تم تأكيد طلبك للدفع الشهر القادم من FoodApp بمبلغ 50.00 SAR. تاريخ الشراء: 28/11/2026. المبلغ مستحق في 05/01/2027. لمزيد من التفاصيل، زر تطبيق تمارا.
 *   تم تأكيد عملية الشراء لدى Device Shop. نوع التمويل: تمويل طويل الأجل (مرابحة). إجمالي مبلغ التمويل: 2000 SAR. الدفعة الشهرية: 210 SAR. رقم العقد: **1111. التاريخ: 2026-11-28 08:00:00
 *   تم تأكيد طلبك 50.00 SAR من FoodApp وإضافته إلى فاتورة. تتبع المدفوعات على تطبيق تابي: https://example.com/x
 *   تأكيد دفعة مقسمة إلى 4 / المتجر: Device Shop / الطلب: 250.50 SAR / التاريخ: 28/12/2026
 * All patterns read folded text. */
const CONFIRMED = /تاكيد (?:دفعه مقسمه|طلبك|شرا[يئ]ك|(?:عمليه )?(?:ال)?شراء|مشترياتك)|\b(?:order|purchase)\b[^\n]*\bconfirmed|\bconfirmed\b[^\n]*\b(?:order|purchase)\b/
const TAMARA = /تمارا|tamara/, TABBY = /تابي|tabby/
/** Tabby does not name itself in the message about long financing. */
const TABBY_FINANCE = /نوع التمويل/
/** One order in equal payments without a profit: the first on the day of purchase, as the card was charged. */
const SPLIT = /دفعه مقسمه (?:الي|علي) ([2-4])(?!\d)/
const SHOP = /(?<!\p{L})(?:(?:لدي|من|عند|from|at) |المتجر ?: ?)(?=\S)(.+?)(?= ?(?:\n|[،,;]|\.(?: |$))| (?:واضافته|الطلب|ب?مبلغ|بقيمه|باجمالي|بمجموع|علي \d|for |is |has )|$)/u

const SAR = '(?:sar|sr|ريال|ر\\.? ?س\\.?)'
const NUMBER = '\\d[\\d,]*(?:\\.\\d{1,2})?'
const MONEY = `[^\\d\\n]{0,12}?(?:(${NUMBER}) ?${SAR}|${SAR} ?(${NUMBER}))(?![\\p{L}\\d])`
const EACH = new RegExp(`(?:الدفعه الشهريه|القسط الشهري|قيمه (?:كل )?(?:ال)?(?:دفعه|قسط)|monthly (?:payment|instal{1,2}ment))${MONEY}`, 'u')
const TOTAL = new RegExp(`(?:مبلغ التمويل|تاكيد طلبك|الطلب ?:|ب?مبلغ|بقيمه|باجمالي|بمجموع|(?:order|purchase) of|for)${MONEY}`, 'u')
const COUNT = /(?<![\d/.,-])(\d{1,2}) (?:دفعات|دفعه|اقساط|قسطا?|payments|instal{1,2}ments)(?!\p{L})|مقسمه (?:الي|علي) (\d{1,2})(?!\d)/gu
const ONCE = /للدفع (?:في )?الشهر (?:القادم|المقبل)|المبلغ مستحق|اضافته الي (?:ال)?فاتور|pay (?:it )?next month/
const DUE = /(?:مستحق\p{L}*|الاستحقاق|\bdue\b)[^\d\n]{0,12}(?:(\d{1,2})[/-](\d{1,2})[/-](\d{4})|(\d{4})-(\d{1,2})-(\d{1,2}))(?!\d)/u

const money = (s: string, re: RegExp) => {
  const m = re.exec(s)
  const value = m && Number((m[1] ?? m[2])!.replace(/,/g, ''))
  return value ? round2(value) : null
}

/** A due date after the purchase and within the next two months or so; any other reading is dropped. */
function dueDate(s: string, bought: string): string | null {
  const m = DUE.exec(s)
  if (!m) return null
  const [y, mo, d] = m[3] ? [m[3], m[2]!, m[1]!] : [m[4]!, m[5]!, m[6]!]
  const day = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`
  return isValid(parseISO(day)) && day >= bought && daysBetween(bought, day) <= 75 ? day : null
}

/** null = not about a new Tabby or Tamara purchase. Payments, reminders and offers are not. */
export function readPlan(m: SmsMessage): Plan | null {
  const text = m.redactedText.trim()
  const s = fold(text)
  const start = s.search(CONFIRMED)
  if (start < 0 || m.kind === 'declined' || m.kind === 'refund') return null
  const from = `${fold(m.sender)} ${s}`
  const service = TAMARA.test(from) || /دفعه مقسمه/.test(s) ? 'tamara' : TABBY.test(from) || TABBY_FINANCE.test(s) ? 'tabby' : null
  if (!service) return null

  const found = SHOP.exec(s.slice(start))
  const at = found ? start + found.index + found[0].length - found[1]!.length : 0
  const shop = found ? (s.length === text.length ? text : s).slice(at, at + found[1]!.length).trim().slice(0, 200) : null
  // The bank's message about paying the service, not a purchase through it
  if (shop && (TAMARA.test(fold(shop)) || TABBY.test(fold(shop)))) return null

  const counts = new Set([...s.matchAll(COUNT)].map((x) => Number(x[1] ?? x[2])))
  const said = counts.size === 1 ? [...counts][0]! : null
  const once = said === null ? counts.size === 0 && ONCE.test(s) : said === 1
  const stated = money(s, EACH)
  const total = money(s, TOTAL) ?? (stated === null ? riyals(m) : null)
  const parts = SPLIT.exec(s)?.[1]
  const each = stated ?? (parts && total ? round2(total / Number(parts)) : null)
  return once && each === null
    ? { service, shop, each: total, total, count: 1, due: dueDate(s, messageDate(m)) }
    : { service, shop, each, total, count: said, due: null }
}

/** Enough to count it: the shop and what one payment is. The number of payments can be filled in later. */
export const canRecord = (p: Plan) => p.shop !== null && p.each !== null && p.each > 0

/** Shops whose messages use another name than people do */
const SHOPS = [
  ['hungerstation', 'هنقرستيشن', 'هنقر ستيشن'], ['jahez', 'جاهز'], ['keeta', 'كيتا'], ['toyou', 'تو يو'], ['ninja', 'نينجا'],
  ['jarir', 'جرير'], ['extra', 'اكسترا'], ['amazon', 'امازون'], ['noon', 'نون'],
  ['ikea', 'ايكيا'], ['shein', 'شي ان'], ['namshi', 'نمشي'], ['dominos', 'دومينوز'], ['mcdonalds', 'ماكدونالدز'],
]

interface Known {
  commitments: Commitment[]
  messages: SmsMessage[]
  rules: MerchantRule[]
}

/** The name the user already uses for this shop, or the message's own. */
export function shopName(shop: string, { commitments, messages }: Known): string {
  const key = merchantKey(shop)
  const names = [...new Set(commitments.map((c) => c.provider).filter(Boolean))]
  const same = names.find((n) => merchantKey(n) === key)
  if (same) return same
  // What the user called it when completing an earlier message. That purchase carries the message's id.
  for (const m of messages) {
    const provider = commitments.find((c) => c.id === m.id)?.provider
    const before = provider && readPlan(m)?.shop
    if (before && merchantKey(before) === key) return provider
  }
  const known = SHOPS.find((list) => list.some((n) => sameName(n, shop)))
  return (known && names.find((n) => known.some((k) => sameName(k, n)))) ?? shop
}

/** The salary that pays what is due on a date: later cycles start with their salary. */
function payDay(due: string, bought: string, payday: number): string {
  const cycle = cycleIndex(due, payday)
  if (cycle <= cycleIndex(bought, payday)) return due
  const { start } = cycleRange(cycle, payday)
  const salary = salaryDate(cycle, payday)
  return salary > start ? salary : start
}

/**
 * The purchase as a commitment. It takes the message's id, so it is never recorded twice and the message can find it.
 * While the message is waiting, the purchase still needs the user's look. An unknown number of payments counts as ongoing.
 */
export function planCommitment(m: SmsMessage, p: Plan, s: Known, payday: number, groupName: string): Commitment {
  const provider = p.shop ? shopName(p.shop, s) : ''
  const mine = s.commitments.filter((c) => c.category === p.service)
  const usual = usualFor(provider, true, provider ? s.commitments : [])
  const rule = p.shop && s.rules.find((r) => r.merchantPattern === merchantKey(p.shop!))
  const bought = messageDate(m)
  const once = p.count === 1
  return {
    id: m.id, name: provider, category: p.service, provider,
    spendType: (rule && rule.spendType) || usual.spendType || 'other',
    frequency: once ? 'one_time' : 'monthly', amount: p.each ?? p.total ?? 0, installments: p.count,
    // Several payments start on the day of purchase; a single one waits for the salary.
    firstDueDate: !once ? bought : p.due ? payDay(p.due, bought, payday) : nextSalary(bought, payday).payOn,
    autoDebit: false, paidByOther: false, account: usual.account ?? mostCommon(mine.map((c) => c.account)) ?? '',
    payGroup: mostCommon(mine.map((c) => c.payGroup)) ?? groupName, notes: '', archivedAt: null, createdAt: m.receivedAt,
  }
}

/** The same purchase entered by hand around the time of the message */
export function enteredByHand(m: SmsMessage, p: Plan, { commitments, messages }: Known): Commitment | null {
  const near = (c: Commitment) => Math.abs(Date.parse(c.createdAt) - Date.parse(m.receivedAt)) < 3 * 86400_000
  return commitments.find((c) => c.category === p.service && p.each !== null && c.amount === p.each
    && (c.installments === 1) === (p.count === 1) && near(c)
    && !messages.some((x) => x.id === c.id)) ?? null
}
