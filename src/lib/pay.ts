import { useTranslation } from 'react-i18next'
import type { DueItem } from '../domain/cycle'
import { useStore } from '../store'

/** Records payments, with a message that can take them back. */
export function usePay() {
  const { t } = useTranslation()
  return {
    pay: (items: DueItem[], name: string) => {
      const { pay, unpay, paymentIds, showToast } = useStore.getState()
      const entries = items.filter((d) => !d.paid)
        .map((d) => ({ commitmentId: d.commitment.id, cycleIndex: d.cycle, actualAmount: d.commitment.amount }))
      showToast({
        text: t('toast.paid', { name }),
        undo: () => void unpay(paymentIds(entries)),
      })
      void pay(entries)
    },
    undo: (items: DueItem[]) => {
      const { unpay, showToast } = useStore.getState()
      showToast(null)
      void unpay(items.flatMap((d) => (d.payment ? [d.payment.id] : [])))
    },
  }
}
