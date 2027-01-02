import { fold } from '../text.ts'
import { findStuck } from './fields.ts'
import { generic } from './generic.ts'
import type { Kind, Parser } from './types.ts'

/**
 * SNB and STC Bank purchases: one field on each line, with its label stuck to the value:
 *   شراء-POS / ب12 SAR / منCORNER CAFE / مدى-ابل*1234
 * The same word comes before the user's own account (من9876*) and before the shop (منCORNER CAFE).
 * A declined purchase names the shop after "في".
 */
const AMOUNT_LINE = /^ب ?:? ?\d[\d,]*(?:\.\d+)? ?(?:[a-z]{2,3}|ريال|ر\.? ?س\.?) ?$/m
const LABELS: Partial<Record<Kind, string[]>> = {
  purchase: ['من'], refund: ['من'], declined: ['من', 'في'], transfer_in: ['من'], transfer_out: ['الي'],
}

export const compact: Parser = {
  name: 'compact',
  parse: (text, sender, receivedAt) => {
    if (!AMOUNT_LINE.test(fold(text))) return null
    const base = generic.parse(text, sender, receivedAt)!
    const party = LABELS[base.kind]?.map((label) => findStuck(text, label)).find(Boolean)
    return { ...base, merchant: party ?? base.merchant }
  },
}
