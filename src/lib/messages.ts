import { useTranslation } from 'react-i18next'
import { accountOf, keyToLearn, otherHalf, ownTransfer } from '../domain/accounts'
import type { DueItem } from '../domain/cycle'
import { bestMatch, matchMessage, merchantKey, messageDate, riyals, suggestSpendType, type Match } from '../domain/sms'
import type { DailyExpense, Payment, SmsMessage } from '../domain/types'
import { useStore } from '../store'
import { useFormat } from './format'

export interface Reading {
  /** the other account, when it is a transfer between the user's own; '' = not known which */
  own: string | null
  matches: Match[]
  best: Match | null
  /** asks about the best match */
  question: string | null
  /** what one tap would do, when nothing is left to fill in */
  quick: { label: string; run: () => void } | null
}

/** What a bank message seems to be, and the actions that settle it. */
export function useMessages() {
  const { t } = useTranslation()
  const f = useFormat()
  const state = useStore()
  const { confirmMessage, ignoreMessage, reopenMessage, saveAccountKeys, showToast, rules, accountKeys, messages, commitments, payments, expenses, today } = state

  const done = (m: SmsMessage, text: string) => showToast({ text, undo: () => reopenMessage(m.id) })

  /** A negative amount is a refund. */
  function addExpense(m: SmsMessage, e: Pick<DailyExpense, 'date' | 'description' | 'spendType' | 'amount'>) {
    done(m, t(e.amount < 0 ? 'sms.didRefund' : 'sms.didExpense', { type: f.option('spendType', e.spendType) }))
    return confirmMessage(m.id, {
      expense: { ...e, id: crypto.randomUUID(), method: accountOf(m, accountKeys) ?? '', smsId: m.id },
      ...(m.merchant ? { rule: { merchantPattern: merchantKey(m.merchant), spendType: e.spendType } } : {}),
    })
  }
  /** Several items are paid at their planned amounts; one is paid at the message's own amount. */
  function payItems(m: SmsMessage, items: DueItem[], amount: number | null, name: string) {
    done(m, t('sms.didPay', { name }))
    const rows = items.filter((d) => !d.payment).map((d): Payment => ({
      id: crypto.randomUUID(), commitmentId: d.commitment.id, cycleIndex: d.cycle, paidAt: messageDate(m), smsId: m.id,
      actualAmount: items.length === 1 && amount !== null ? amount : d.commitment.amount,
    }))
    return confirmMessage(m.id, { payments: rows })
  }
  function settle(m: SmsMessage) {
    done(m, t('sms.didNothing'))
    return confirmMessage(m.id, {})
  }
  /** A transfer between the user's own accounts counts as nothing. With an account, the next ones like it are known. */
  function settleOwn(list: SmsMessage[], account = '') {
    showToast({ text: t('sms.didOwn'), undo: () => list.forEach((m) => reopenMessage(m.id)) })
    for (const m of list) confirmMessage(m.id, {})
    const key = account && list[0] ? keyToLearn(list[0]) : null
    if (key && !accountKeys.some((k) => k.key === key && k.account === account)) saveAccountKeys([{ key, account }])
  }
  function ignore(m: SmsMessage) {
    showToast({ text: t('sms.didIgnore'), undo: () => reopenMessage(m.id) })
    return ignoreMessage(m.id)
  }

  function read(m: SmsMessage): Reading {
    const known = ownTransfer(m, accountKeys)
    const other = otherHalf(m, messages, accountKeys)
    // Both messages of one known transfer are settled together
    const half = other && (!known || (other.status === 'pending' && ownTransfer(other, accountKeys))) ? other : null
    if (known || half) {
      const list = half?.status === 'pending' ? [m, half] : [m]
      const way = m.kind === 'transfer_in' ? 'sms.askOwnFrom' : 'sms.askOwn'
      return {
        own: known?.account ?? '', matches: [], best: null,
        question: half ? t('sms.askHalf') : known?.account ? t(way, { account: known.account }) : t('sms.askOwnPlain'),
        quick: { label: t('sms.yesOwn'), run: () => settleOwn(list) },
      }
    }
    const own = null
    const matches = matchMessage(m, state, today)
    const best = bestMatch(matches)
    const amount = riyals(m)
    const spendType = suggestSpendType(m, rules, commitments)
    if (best) {
      const run = best.recorded ? () => settle(m) : () => payItems(m, best.items, amount, best.name)
      return {
        own, matches, best,
        question: t(best.recorded ? 'sms.askRecorded' : 'sms.askMatch', { name: best.name }),
        // A foreign amount has to be entered in riyals first
        quick: m.amount !== null && amount === null ? null : { label: t(best.recorded ? 'sms.sameOne' : 'sms.markPaid'), run },
      }
    }
    if (matches.length) return { own, matches, best, question: t('sms.askMany'), quick: null }
    if ((m.kind === 'purchase' || m.kind === 'refund') && amount && spendType) {
      const e = { date: messageDate(m), description: m.merchant ?? '', spendType, amount: m.kind === 'refund' ? -amount : amount }
      return {
        own, matches, best, question: null,
        quick: { label: t(m.kind === 'refund' ? 'sms.confirmRefund' : 'sms.confirmAs', { type: f.option('spendType', spendType) }), run: () => addExpense(m, e) },
      }
    }
    return { own, matches, best, question: null, quick: null }
  }

  /** What became of a handled message */
  function outcome(m: SmsMessage) {
    if (m.kind === 'declined') return t('sms.wasDeclined')
    if (m.status === 'ignored') return t('sms.wasIgnored')
    const paid = payments.filter((p) => p.smsId === m.id)
      .map((p) => commitments.find((c) => c.id === p.commitmentId)?.name ?? '').filter(Boolean)
    if (paid.length) return t('sms.wasPayment', { name: paid.join(t('comma')) })
    const e = expenses.find((x) => x.smsId === m.id)
    if (e) return t(e.amount < 0 ? 'sms.wasRefund' : 'sms.wasExpense', { type: f.option('spendType', e.spendType) })
    const known = ownTransfer(m, accountKeys)
    if (known) return known.account ? t(m.kind === 'transfer_in' ? 'sms.wasOwnFrom' : 'sms.wasOwn', { account: known.account }) : t('sms.wasOwnPlain')
    return t('sms.wasConfirmed')
  }

  return { read, addExpense, payItems, settle, settleOwn, ignore, outcome, accountOf: (m: SmsMessage) => accountOf(m, accountKeys), reopen: (m: SmsMessage) => reopenMessage(m.id) }
}
