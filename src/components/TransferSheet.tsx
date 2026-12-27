import { useTranslation } from 'react-i18next'
import { round2 } from '../domain/round'
import type { Transfer } from '../domain/transfers'
import { useFormat } from '../lib/format'
import { useStore } from '../store'
import { Tile } from './look'
import { Money, Sheet } from './ui'

/** What a transfer covers, and which account the salary arrives in */
export default function TransferSheet({ transfer, main, accounts, onClose }: { transfer: Transfer; main: string; accounts: string[]; onClose: () => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const { settings, saveSettings } = useStore()
  const { account, items, total, paid } = transfer
  return (
    <Sheet title={account} onClose={onClose}>
      {(close) => (
        <>
          <p className="text-muted">{t('transfer.total')}</p>
          <p className="text-3xl font-bold"><Money value={total} /></p>
          {paid > 0 && <p className="mt-1 text-sm text-muted">{t('transfer.paid', { paid: f.money(paid), left: f.money(round2(total - paid)) })}</p>}
          <ul className="mt-3">
            {items.map((d) => (
              <li key={d.commitment.id} className="flex min-h-15 items-center gap-3 border-b border-line py-2 last:border-0">
                <Tile category={d.commitment.category} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{d.commitment.name}</span>
                  <span className="block text-sm text-muted">{f.date(d.dueDate)}{d.paid && ` · ${t('sms.alreadyPaid')}`}</span>
                </span>
                <Money value={d.amount} />
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted">{t('transfer.hint')}</p>
          <div role="group" aria-label={t('transfer.main')} className="mt-6 [&_.chip]:bg-sunk [&_.chip[aria-pressed=true]]:bg-main">
            <p className="mb-2 text-sm text-muted">{t('transfer.main')}</p>
            <div className="flex flex-wrap gap-2">
              {accounts.map((a) => (
                <button key={a} type="button" className="chip" aria-pressed={a === main}
                  onClick={() => { if (a !== main) { void saveSettings({ ...settings, mainAccount: a }); close() } }}>{a}</button>
              ))}
            </div>
          </div>
        </>
      )}
    </Sheet>
  )
}
