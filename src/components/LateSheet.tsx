import { useTranslation } from 'react-i18next'
import type { DueItem } from '../domain/cycle'
import { useFormat } from '../lib/format'
import { usePay } from '../lib/pay'
import { Sheet } from './ui'

/** A late payment comes out of the salary it was paid from, so the app has to know when it was made. */
export default function LateSheet({ item, onClose }: { item: DueItem; onClose: () => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const { pay } = usePay()
  const { name } = item.commitment
  return (
    <Sheet title={t('late.title', { name })} onClose={onClose}>
      {(close) => (
        <div className="space-y-3">
          {([['now', false], ['before', true]] as const).map(([key, onTime]) => (
            <button key={key} type="button" className="min-h-16 w-full rounded-2xl bg-sunk px-4 py-3 text-start"
              onClick={() => { pay([item], name, onTime); close() }}>
              <span className="block font-semibold">{t(`late.${key}`)}</span>
              <span className="block text-sm text-muted">{t(`late.${key}Hint`, { amount: f.money(item.amount) })}</span>
            </button>
          ))}
        </div>
      )}
    </Sheet>
  )
}
