import { useTranslation } from 'react-i18next'
import type { DueItem } from '../domain/cycle'
import { useStore } from '../store'

/** Records payments, with a message that can take them back. */
export function usePay() {
  const { t } = useTranslation()
  return {
    /** `onTime`: paid when it was due and only recorded now */
    pay: (items: DueItem[], name: string, onTime = false) => {
      const { pay, unpay, paymentIds, showToast } = useStore.getState()
      const entries = items.filter((d) => !d.paid)
        .map((d) => ({ commitmentId: d.commitment.id, cycleIndex: d.cycle, actualAmount: d.commitment.amount, ...(onTime ? { paidAt: d.dueDate } : {}) }))
      showToast({
        text: t('toast.paid', { name }),
        undo: () => unpay(paymentIds(entries)),
      })
      pay(entries)
    },
    undo: (items: DueItem[]) => {
      const { unpay, showToast } = useStore.getState()
      showToast(null)
      unpay(items.flatMap((d) => (d.payment ? [d.payment.id] : [])))
    },
  }
}
