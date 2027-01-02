import { fold } from '../text.ts'
import { findStuck } from './fields.ts'
import { generic } from './generic.ts'
import type { Parser } from './types.ts'

/**
 * Al Rajhi purchases: شراء PoS / عبر:1234;مدى-ابل باي / بSAR 54 / لCORNER CAFE / 28/11/26 21:59
 * Its transfers and bills are read by the generic parser.
 */
const PURCHASE = /^عبر ?:? ?\d{4};/m
const RIYADH = 3 * 3600_000
const DAY = 86400_000
/** The bank's clock can be a little ahead of the iPhone's */
const AHEAD = 15 * 60_000

/** In the evening the bank dates a purchase to the next day, with the right time. A purchase cannot be later than its message. */
function realDate(text: string, date: string | null, receivedAt: Date): string | null {
  const time = /\d{1,2}\/\d{1,2}\/\d{2,4} (\d{2}:\d{2})/.exec(text)?.[1]
  const at = date && time ? Date.parse(`${date}T${time}:00Z`) : NaN
  return at - RIYADH > receivedAt.getTime() + AHEAD ? new Date(at - DAY).toISOString().slice(0, 10) : date
}

export const alrajhi: Parser = {
  name: 'alrajhi',
  parse: (text, sender, receivedAt) => {
    if (!PURCHASE.test(fold(text))) return null
    const base = generic.parse(text, sender, receivedAt)!
    return { ...base, merchant: findStuck(text, 'ل') ?? base.merchant, occurredOn: realDate(text, base.occurredOn, receivedAt) }
  },
}
