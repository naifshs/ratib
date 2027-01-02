import { useTranslation } from 'react-i18next'
import type { DueItem } from '../domain/cycle'
import { parties } from '../domain/options'
import { useFormat } from '../lib/format'
import { usePay } from '../lib/pay'
import { Tile } from './look'
import PayButton from './PayButton'
import { Money } from './ui'

/** `inGroup`: inside an opened group, which already shows the tile. `onPay`: instead of paying at once. */
export default function DueRow({ item, onOpen, inGroup, onPay }: { item: DueItem; onOpen: () => void; inGroup?: boolean; onPay?: () => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const { pay, undo } = usePay()
  const { commitment: c, paid, autoPaid, overdue } = item

  return (
    <li className="flex items-center">
      <button type="button" onClick={onOpen} aria-label={t('item.details', { name: c.name })}
        className={`flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2 text-start ${inGroup ? 'ps-[4.75rem]' : 'ps-4'}`}>
        {!inGroup && <Tile category={c.category} />}
        <span className="min-w-0 flex-1">
          <span className={`block truncate ${inGroup ? '' : 'font-semibold'}`}>{c.name}</span>
          <span className={`block truncate text-sm ${overdue ? 'text-warn' : 'text-muted'}`}>
            {overdue && `${t('item.overdue')} · `}
            {f.date(item.dueDate)}
            {c.paidByOther ? ` · ${t('item.byOther')}` : autoPaid || (c.autoDebit && !paid) ? ` · ${t('item.auto')}` : parties(c).filter((x) => x !== c.name).map((x) => ` · ${x}`).join('')}
          </span>
        </span>
        <Money value={item.amount} className={inGroup ? '' : 'font-semibold'} />
      </button>
      <PayButton paid={paid} warn={overdue} disabled={autoPaid}
        label={t(paid ? 'item.undo' : 'item.pay', { name: c.name })}
        onClick={() => (paid ? undo([item]) : onPay ? onPay() : pay([item], c.name))} />
    </li>
  )
}
