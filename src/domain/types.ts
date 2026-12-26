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

export const OPTION_KINDS = ['provider', 'spendType', 'category', 'account', 'payGroup'] as const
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
  netSalary: number
  savingsTargetPct: number
  language: Language
  digits: Digits
}

export interface Commitment {
  id: string
  name: string
  category: Category
  provider: string
  spendType: string
  frequency: Frequency
  amount: number
  /** null = ongoing */
  installments: number | null
  /** yyyy-MM-dd, the date the first installment is actually paid */
  firstDueDate: string
  autoDebit: boolean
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
