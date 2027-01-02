import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { cycleIndex, dueDate, dueItem, lastDueDate, progress, unpaidCycles } from '../domain/cycle'
import type { Commitment } from '../domain/types'
import { useFormat } from '../lib/format'
import { parseAmount } from '../lib/number'
import { usePay } from '../lib/pay'
import { useStore } from '../store'
import { Tile } from './look'
import { Money, Sheet } from './ui'

export default function CommitmentSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const commitment = useStore((s) => s.commitments.find((c) => c.id === id))
  return commitment ? <Details c={commitment} onClose={onClose} /> : null
}

function Details({ c, onClose }: { c: Commitment; onClose: () => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const navigate = useNavigate()
  const { payments, today, settings: { payday }, pay, unpay, saveCommitments } = useStore()
  const quick = usePay()
  const now = cycleIndex(today, payday)
  const item = dueItem(c, payments, now, today, payday)
  const [actual, setActual] = useState(String(item?.amount ?? c.amount))
  const [count, setCount] = useState('1')

  const actualAmount = parseAmount(actual)
  const n = parseAmount(count)
  // Payments ahead start after the current cycle, which has its own button.
  const ahead = c.archivedAt ? [] : unpaidCycles(c, payments, today, payday, 121).filter((x) => x !== now)
  const chosen = n !== null && Number.isInteger(n) && n >= 1 && n <= Math.min(120, ahead.length) ? ahead.slice(0, n) : []
  const prepaid = payments.filter((p) => p.commitmentId === c.id && p.cycleIndex > now)
  const p = progress(c, payments, today, payday)
  const left = !p || c.archivedAt ? [] : unpaidCycles(c, payments, today, payday)
  const next = c.archivedAt ? undefined : unpaidCycles(c, payments, today, payday, 1)[0]
  const last = lastDueDate(c, payday)
  const payCycles = (cycles: number[]) =>
    pay(cycles.map((cycle) => ({ commitmentId: c.id, cycleIndex: cycle, actualAmount: c.amount })))

  const facts: [string, string][] = [
    ...(next !== undefined ? [[t('sheet.nextDue'), f.fullDate(dueDate(c, next, payday))] as [string, string]] : []),
    ...(last && p && p.total > 1 ? [[t('sheet.lastDue'), f.fullDate(last)] as [string, string]] : []),
    ...(p && p.total > 1 ? [
      [t('sheet.progress'), t('list.progress', { done: f.num(p.done), total: f.num(p.total) })] as [string, string],
      [t('sheet.remaining'), f.money(p.remainingAmount)] as [string, string],
    ] : []),
    ...(c.financier ? [[t('form.financier'), f.option('financier', c.financier)] as [string, string]] : []),
    ...(c.provider ? [[t('form.provider'), c.provider] as [string, string]] : []),
    [t('form.spendType'), f.option('spendType', c.spendType)],
    ...(c.payGroup ? [[t('form.payGroup'), c.payGroup] as [string, string]] : []),
    ...(c.account ? [[t('form.account'), c.account] as [string, string]] : []),
  ]

  return (
    <Sheet onClose={onClose} title={c.name}>
      {(close) => (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <Tile category={c.category} />
            <div>
              <p className="text-2xl font-bold"><Money value={c.amount} /></p>
              <p className="text-sm text-muted">{f.option('category', c.category)} · {t(`frequency.${c.frequency}`)}</p>
            </div>
          </div>

          {item && !item.paid && (
            <button className="btn-main w-full" onClick={() => { quick.pay([item], c.name); close() }}>{t('sheet.pay')}</button>
          )}
          {item?.payment && (
            <button className="btn-soft w-full" onClick={() => { quick.undo([item]); close() }}>{t('sheet.undo')}</button>
          )}

          <dl className="space-y-3">
            {facts.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4"><dt className="text-muted">{k}</dt><dd className="min-w-0 text-end break-words">{v}</dd></div>
            ))}
          </dl>
          {c.paidByOther && <p className="rounded-2xl bg-sunk p-4 text-sm">{t('item.byOther')}. {t('form.byOtherHint')}</p>}
          {c.notes && <p className="rounded-2xl bg-sunk p-4 text-sm whitespace-pre-wrap">{c.notes}</p>}

          {item && (
            <More label={t('sheet.different')}>
              <label className="block space-y-2">
                <span className="text-sm text-muted">{t('sheet.actual')}</span>
                <input className="field" inputMode="decimal" value={actual} onChange={(e) => setActual(e.target.value)} />
              </label>
              <button className="btn-soft w-full" disabled={actualAmount === null}
                onClick={() => {
                  pay([{ commitmentId: c.id, cycleIndex: now, actualAmount: actualAmount! }])
                  close()
                }}>
                {t(item.paid ? 'sheet.update' : 'sheet.payActual')}
              </button>
            </More>
          )}

          {(ahead.length > 0 || prepaid.length > 0) && (
            <More label={t('sheet.prepay')}>
              {ahead.length > 0 && (
                <>
                  <label className="block space-y-2">
                    <span className="text-sm text-muted">{t('sheet.prepayHint')}</span>
                    <input className="field" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} />
                  </label>
                  {chosen.length > 0 && (
                    <p className="text-sm text-muted">
                      {t('sheet.prepayUntil', { date: f.fullDate(dueDate(c, chosen.at(-1)!, payday)), amount: f.money(chosen.length * c.amount) })}
                    </p>
                  )}
                  <button className="btn-soft w-full" disabled={!chosen.length} onClick={() => payCycles(chosen)}>{t('sheet.prepayDo')}</button>
                </>
              )}
              {left.length > 0 && (
                <button className="btn-soft w-full"
                  onClick={() => { if (confirm(t('sheet.settleConfirm', { n: f.num(left.length) }))) payCycles(left) }}>
                  {t('sheet.settle')} · {f.money(left.length * c.amount)}
                </button>
              )}
              {prepaid.length > 0 && (
                <button className="btn-soft w-full" onClick={() => unpay(prepaid.map((x) => x.id))}>
                  {t('sheet.undoPrepaid', { n: f.num(prepaid.length) })}
                </button>
              )}
            </More>
          )}

          <div className="flex gap-2">
            <button className="btn-soft flex-1" onClick={() => navigate(`/edit/${c.id}`)}>{t('sheet.edit')}</button>
            <button className="btn-soft flex-1" onClick={() => {
              saveCommitments([{ ...c, archivedAt: c.archivedAt ? null : new Date().toISOString() }])
              close()
            }}>
              {t(c.archivedAt ? 'sheet.restore' : 'sheet.archive')}
            </button>
          </div>
        </div>
      )}
    </Sheet>
  )
}

export const More = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <details className="group rounded-2xl bg-sunk [&_.btn-soft]:bg-card [&_.chip]:bg-card [&_.chip[aria-pressed=true]]:bg-main [&_.field]:bg-card">
    <summary className="flex min-h-13 cursor-pointer items-center justify-between px-4 font-semibold">
      {label}<ChevronDown size={18} className="text-muted group-open:rotate-180" aria-hidden />
    </summary>
    <div className="space-y-4 p-4 pt-1">{children}</div>
  </details>
)
