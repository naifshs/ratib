import { fold } from '../text.ts'
import { findStuck } from './fields.ts'
import { generic } from './generic.ts'
import type { Parser } from './types.ts'

/**
 * The barq wallet: شراء إنترنت / فيزا45.50 SAR / رصيد900.10 / لدىCORNER CAFE / 2026-11-28 13:55
 * It never states its own card or account, so the sender is how the app knows the wallet.
 */
const FORMAT = /^(?:رصيد|رسوم) ?\d[\d,]*\.\d{2} ?(?:sar)? ?$/m
const DATE_LINE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2} ?$/m

export const barq: Parser = {
  name: 'barq',
  parse: (text, sender, receivedAt) => {
    if (!FORMAT.test(fold(text)) || !DATE_LINE.test(text)) return null
    const base = generic.parse(text, sender, receivedAt)!
    return { ...base, merchant: findStuck(text, 'لدي') ?? base.merchant, sender: 'barq' }
  },
}
