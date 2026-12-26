import { findAfter, findAmount, findDate, findKind } from './fields.ts'
import type { Kind, Parser } from './types.ts'

const SHOP = 'لدي|لدا|من عند|عند|التاجر|المتجر|اسم التاجر|شراء من|merchant|at'
const PARTY: Partial<Record<Kind, string>> = {
  purchase: SHOP, refund: SHOP, declined: SHOP,
  bill_payment: 'المفوتر|الجهه|اسم الجهه|مفوتر|الخدمه|خدمه|لصالح|فاتوره|biller|service|to|for',
  transfer_out: 'المستفيد|اسم المستفيد|لصالح|الي|beneficiary|to',
  transfer_in: 'المرسل|اسم المرسل|المحول|من|sender|from',
}

/** For any bank: reads the words most banks share. An unknown kind keeps the text only. */
export const generic: Parser = {
  name: 'generic',
  parse: (text, _sender, receivedAt) => {
    const kind = findKind(text)
    const occurredOn = findDate(text, receivedAt)
    if (kind === 'unknown') return { kind, amount: null, currency: null, merchant: null, occurredOn }
    const money = findAmount(text)
    const labels = PARTY[kind]
    return {
      kind, occurredOn,
      amount: money?.amount ?? null,
      currency: money?.currency ?? null,
      merchant: labels ? findAfter(text, labels) : null,
    }
  },
}
