import { toISO } from './cycle'
import { fold } from './options'
import { merchantKey, riyals } from './sms'
import type { AccountKey, SmsKind, SmsMessage } from './types'

/** Wallets that banks show as a shop when money is added to them, with the names they go by. Offered, never assumed. */
export const WALLETS: { name: string; keys: string[] }[] = [
  { name: 'برق', keys: ['barq', 'برق'] },
  { name: 'STC Bank', keys: ['stc bank', 'stcbank', 'stc pay', 'stcpay'] },
  { name: 'urpay', keys: ['urpay', 'ur pay'] },
]

export const isNumber = (key: string) => /^\d+$/.test(key)
/** A typed key in the form messages are compared with: 3 or 4 last digits, or a name. */
export function toKey(text: string): string | null {
  const digits = text.replace(/[*•\s]/g, '')
  if (/^\d+$/.test(digits)) return digits.length >= 3 ? digits.slice(-4) : null
  return /\p{L}/u.test(text) ? merchantKey(text).slice(0, 100) : null
}

// Card and account numbers as they look after masking, in folded text
const NUMBERS = new RegExp([
  '(?:[*•]+|(?<![a-z\\d])x{2,}) ?(?<a>\\d{3,4})(?![\\d*•])',
  '(?<![\\d.,/:*•-])(?<b>\\d{3,4})(?:[*•]+|x{2,})(?!\\d)',
  '(?:^|\\n)(?:من|الي|ل|عبر) ?:? ?(?<c>\\d{4}) ?(?=;|\\n|$)',
  '(?:حساب|بطاق|مدي|فيزا|ماستر|account|acct|card|visa|mada)[^\\d\\n]{0,15}(?<d>\\d{4})(?![\\d.,/:-]| ?(?:sar|sr|ر\\.?س|ريال))',
].join('|'), 'g')
/** Numbers that look like an account but are not: a contract, and an account shown as its first and last 3 digits */
const NOT_ACCOUNT = /(?<!\p{L})(?:ال)?(?:عقد|طلب|مرجع\p{L}*|order|contract|ref\p{L}*)[^\d\n]{0,6}\d+|(?<!\d)\d{3}\*\d{3}(?!\d)/gu
const TO = /(?<!\p{L})(?:الي|ل|لحساب\p{L}{0,3}|المستفيد|المحول اليه|beneficiary|to)(?!\p{L})/gu
const FROM = /(?<!\p{L})(?:من|المرسل|المحول منه|from|sender)(?!\p{L})/gu
const lastAt = (s: string, re: RegExp) => Math.max(-1, ...[...s.matchAll(re)].map((m) => m.index))

const ONE_SIDED: SmsKind[] = ['purchase', 'refund', 'declined']

/** The numbers of the account the message is about, and of the one on the other side of a transfer. */
export function numbersIn(m: Pick<SmsMessage, 'kind' | 'redactedText'>): { own: string[]; other: string[] } {
  const own = new Set<string>(), other = new Set<string>()
  const text = fold(m.redactedText).replace(NOT_ACCOUNT, ' ')
  for (const x of text.matchAll(NUMBERS)) {
    const { a, b, c, d } = x.groups!
    const n = (a ?? b ?? c ?? d)!
    const end = x.index + x[0].length
    const line = text.slice(text.lastIndexOf('\n', end - n.length - 1) + 1, end - n.length)
    const to = lastAt(line, TO), from = lastAt(line, FROM)
    const role = to > from ? 'to' : from >= 0 ? 'from' : null
    if (ONE_SIDED.includes(m.kind)) own.add(n)
    // The number of a bill is not an account
    else if (m.kind === 'bill_payment') { if (role === 'from') own.add(n) }
    else if (m.kind === 'transfer_out') (role === 'to' ? other : own).add(n)
    else if (m.kind === 'transfer_in') (role === 'from' ? other : own).add(n)
  }
  return { own: [...own], other: [...other].filter((n) => !own.has(n)) }
}

const accountFor = (numbers: string[], keys: AccountKey[]) => keys.find((k) => numbers.includes(k.key))?.account ?? null
const accountNamed = (name: string, keys: AccountKey[]) =>
  (name ? keys.find((k) => !isNumber(k.key) && ` ${merchantKey(name)} `.includes(` ${k.key} `))?.account : null) ?? null

/** The user's account or card that the message is about, if it is known. A wallet may only be named as the sender. */
export const accountOf = (m: SmsMessage, keys: AccountKey[]) => accountFor(numbersIn(m).own, keys) ?? accountNamed(m.sender, keys)

const CAN_MOVE: SmsKind[] = ['purchase', 'bill_payment', 'transfer_out', 'transfer_in']
const SAYS_OWN = /بين حسابات|(?<![a-z])(?:between your|your own) accounts?/

/**
 * Money moved between the user's own accounts: a transfer to or from a known one, or a "purchase" that fills a wallet.
 * `account` is the other side, and '' when the bank only says that both are the user's.
 */
export function ownTransfer(m: SmsMessage, keys: AccountKey[]): { account: string } | null {
  if (!CAN_MOVE.includes(m.kind)) return null
  const account = accountFor(numbersIn(m).other, keys) ?? accountNamed(m.merchant ?? '', keys)
  // A wallet's own messages carry its name as well
  if (account && account !== accountOf(m, keys)) return { account }
  return m.kind.startsWith('transfer') && SAYS_OWN.test(fold(m.redactedText)) ? { account: '' } : null
}

/** What to remember when the user says that a message is a transfer to or from one of the accounts */
export const keyToLearn = (m: SmsMessage) => numbersIn(m).other[0] ?? (m.merchant ? toKey(m.merchant) : null)

const PAIR_MS = 10 * 60_000
/** The other half of a transfer: the same amount, in the other direction, within minutes. Only offered, as it can be a coincidence. */
export function otherHalf(m: SmsMessage, messages: SmsMessage[], keys: AccountKey[]): SmsMessage | null {
  const amount = riyals(m)
  if (!amount || !CAN_MOVE.includes(m.kind)) return null
  const gap = (x: SmsMessage) => Math.abs(Date.parse(x.receivedAt) - Date.parse(m.receivedAt))
  return messages.filter((x) => (x.status === 'pending' || (x.status === 'confirmed' && ownTransfer(x, keys))) && CAN_MOVE.includes(x.kind) && riyals(x) === amount
    && (x.kind === 'transfer_in') !== (m.kind === 'transfer_in') && gap(x) <= PAIR_MS).sort((a, b) => gap(a) - gap(b))[0] ?? null
}

export interface UnknownNumbers {
  /** numbers that came together in one message, such as a card and its account */
  numbers: string[]
  count: number
  /** the account of a known number they came with */
  suggested: string | null
  /** the latest message with one of them */
  latest: { merchant: string | null; date: string }
}

/** Cards and accounts that messages mention and that are not linked yet, most used first */
export function unknownNumbers(messages: SmsMessage[], keys: AccountKey[]): UnknownNumbers[] {
  const known = new Set(keys.map((k) => k.key))
  let groups: UnknownNumbers[] = []
  for (const m of [...messages].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))) {
    const { own } = numbersIn(m)
    const numbers = own.filter((n) => !known.has(n))
    if (!numbers.length) continue
    const same = groups.filter((g) => g.numbers.some((n) => numbers.includes(n)))
    groups = [...groups.filter((g) => !same.includes(g)), {
      numbers: [...new Set([...same.flatMap((g) => g.numbers), ...numbers])],
      count: same.reduce((x, g) => x + g.count, 1),
      suggested: same.find((g) => g.suggested)?.suggested ?? accountFor(own, keys),
      latest: same[0]?.latest ?? { merchant: m.merchant, date: m.occurredOn ?? toISO(new Date(m.receivedAt)) },
    }]
  }
  return groups.sort((a, b) => b.count - a.count)
}
