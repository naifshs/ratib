export const CATEGORIES = [
  'savings', 'family', 'loan', 'housing', 'bill', 'subscription',
  'installment_purchase', 'tabby', 'tamara', 'other',
] as const
/** 'tabby' and 'tamara' have their own rules. Any other text is allowed, so the user can add categories. */
export type Category = string

export const FREQUENCIES = ['monthly', 'bimonthly', 'quarterly', 'semiannual', 'annual', 'one_time'] as const
export type Frequency = (typeof FREQUENCIES)[number]

/** Suggested spend types. Any other text is allowed and is shown as written. */
export const SPEND_TYPES = [
  'housing', 'loan', 'family', 'savings', 'groceries', 'restaurants', 'shopping', 'fuel', 'car', 'telecom',
  'utilities', 'subscriptions', 'entertainment', 'health', 'education', 'travel', 'devices', 'gifts', 'other',
] as const

export const OPTION_KINDS = ['financier', 'provider', 'spendType', 'category', 'account', 'payGroup'] as const
export type OptionKind = (typeof OPTION_KINDS)[number]

/** A value the user added to a list, or hid from it */
export interface ListOption {
  kind: Exclude<OptionKind, 'payGroup'>
  value: string
  hidden: boolean
}

export type Language = 'ar' | 'en'
export type Digits = 'latn' | 'arab'

export interface Settings {
  payday: number
  savingsTargetPct: number
  language: Language
  digits: Digits
  /** file purchases from merchants the user already confirmed without asking */
  autoConfirm: boolean
  /** the account the salary arrives in; '' = the most used one */
  mainAccount: string
}

export interface Commitment {
  id: string
  name: string
  category: Category
  /** who is paid: a bank, a company, or 'tabby' / 'tamara', which are then the category too. '' = nobody in particular */
  financier: string
  /** the shop, app or service it was bought from, when that is not who is paid */
  provider: string
  spendType: string
  frequency: Frequency
  amount: number
  /** null = ongoing */
  installments: number | null
  /** yyyy-MM-dd, the date the first installment is actually paid */
  firstDueDate: string
  autoDebit: boolean
  /** The user pays it with money someone else sends: it is due, but takes nothing out of the salary. */
  paidByOther: boolean
  account: string
  /** commitments sharing a payGroup are paid together; '' = on its own */
  payGroup: string
  notes: string
  archivedAt: string | null
  /** When it was added to the app. Earlier cycles have no records and count as settled. */
  createdAt: string
}

export interface Payment {
  id: string
  commitmentId: string
  cycleIndex: number
  paidAt: string
  actualAmount: number
  /** the bank message that recorded it, if any */
  smsId: string | null
}

export interface DailyExpense {
  id: string
  date: string
  description: string
  spendType: string
  /** negative = refund */
  amount: number
  method: string
  smsId: string | null
}

export interface Budget {
  spendType: string
  monthlyAmount: number
}

export type SmsKind = 'purchase' | 'bill_payment' | 'transfer_out' | 'transfer_in' | 'refund' | 'declined' | 'unknown'

/** A bank message, already masked and parsed by the ingest-sms function */
export interface SmsMessage {
  id: string
  receivedAt: string
  sender: string
  redactedText: string
  kind: SmsKind
  amount: number | null
  currency: string | null
  merchant: string | null
  occurredOn: string | null
  status: 'pending' | 'confirmed' | 'ignored'
}

export interface MerchantRule {
  /** merchantKey() of the merchant's name */
  merchantPattern: string
  spendType: string
}

/** Something in a bank message that shows one of the user's accounts */
export interface AccountKey {
  /** the last digits of the account or of a card on it, or merchantKey() of a wallet's name */
  key: string
  account: string
}

export interface IngestToken {
  id: string
  createdAt: string
  lastUsedAt: string | null
}
