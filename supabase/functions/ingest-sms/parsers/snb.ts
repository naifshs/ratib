import { fold } from '../text.ts'
import { findStuck } from './fields.ts'
import { generic } from './generic.ts'
import type { Parser } from './types.ts'

/**
 * SNB messages that are not purchases:
 *   حوالة صادرة محلية ب700 SAR / ل*5555 محمد ع.
 *   خصم قسط تمويل / من 111*222 / القسط 900 SAR / المبلغ المتبقي 40000 SAR / ل تمويل شخصي
 */
const TO = /^ل ?\*\d{3,4} (?<name>.*\p{L}.*)$/mu
const LOAN = /^خصم قسط/m
const LOAN_AMOUNT = /^القسط ?:? ?(\d[\d,]*(?:\.\d{1,2})?) ?sar ?$/m

export const snb: Parser = {
  name: 'snb',
  parse: (text, sender, receivedAt) => {
    const s = fold(text)
    const base = generic.parse(text, sender, receivedAt)!
    if (LOAN.test(s)) {
      const amount = LOAN_AMOUNT.exec(s)?.[1]
      return {
        ...base, kind: 'bill_payment', merchant: findStuck(text, 'ل'),
        amount: amount ? Number(amount.replace(/,/g, '')) : null, currency: amount ? 'SAR' : null,
      }
    }
    const to = base.kind === 'transfer_out' ? TO.exec(text)?.groups!.name : undefined
    return to ? { ...base, merchant: to.trim().slice(0, 100) } : null
  },
}
