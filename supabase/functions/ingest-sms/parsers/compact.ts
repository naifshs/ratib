import { fold } from '../text.ts'
import { generic } from './generic.ts'
import type { Kind, Parser } from './types.ts'

/**
 * Banks that write one field on each line with its label stuck to the value:
 *   شراء-POS / ب12 SAR / منCORNER CAFE / مدى-ابل*1234
 * The same word comes before the user's own account (من9876*) and before the shop (منCORNER CAFE).
 */
const AMOUNT_LINE = /^ب ?\d[\d,]*(?:\.\d+)? ?(?:[a-z]{2,3}|ريال|ر\.? ?س\.?)$/m
/** An account or card: its digits, then a mask, a separator or nothing */
const OWN_NUMBER = /^\d{3,6}(?:[*xX•;]|$)/
const LABEL: Partial<Record<Kind, string>> = { purchase: 'من', refund: 'من', declined: 'من', transfer_in: 'من', transfer_out: 'الي' }

export const compact: Parser = {
  name: 'compact',
  parse: (text, sender, receivedAt) => {
    if (!AMOUNT_LINE.test(fold(text))) return null
    const base = generic.parse(text, sender, receivedAt)!
    const label = LABEL[base.kind]
    if (!label) return base
    const values = text.split('\n').filter((line) => fold(line).startsWith(label)).map((line) => line.slice(label.length).trim())
    const party = values.find((v) => /\p{L}/u.test(v) && !OWN_NUMBER.test(v))
    return { ...base, merchant: party?.slice(0, 100) ?? base.merchant }
  },
}
