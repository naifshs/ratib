import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { cycleIndex, dueDate, dueItem, lastDueDate, unpaidCycles } from '../domain/cycle'
import type { Commitment } from '../domain/types'
import { useFormat } from '../lib/format'
import { parseAmount } from '../lib/number'
import { useStore } from '../store'

export default function CommitmentSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const commitment = useStore((s) => s.commitments.find((c) => c.id === id))
  return commitment ? <Sheet c={commitment} onClose={onClose} /> : null
}

function Sheet({ c, onClose }: { c: Commitment; onClose: () => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const navigate = useNavigate()
  const dialog = useRef<HTMLDialogElement>(null)
  const { payments, today, settings: { payday }, pay, unpay, saveCommitment } = useStore()
  const now = cycleIndex(today, payday)
  const item = dueItem(c, payments, now, today, payday)
  const [actual, setActual] = useState(String(item?.amount ?? c.amount))
  const [count, setCount] = useState('1')

  useEffect(() => { dialog.current?.showModal() }, [])

  const actualAmount = parseAmount(actual)
  const n = parseAmount(count)
  // Payments ahead start after the current cycle, which has its own button above.
  const ahead = c.archivedAt ? [] : unpaidCycles(c, payments, today, payday, 121).filter((x) => x !== now)
  const chosen = n !== null && Number.isInteger(n) && n >= 1 && n <= Math.min(120, ahead.length) ? ahead.slice(0, n) : []
  const prepaid = payments.filter((p) => p.commitmentId === c.id && p.cycleIndex > now)
  const left = c.installments === null && c.frequency !== 'one_time' ? [] : c.archivedAt ? [] : unpaidCycles(c, payments, today, payday)
  const next = unpaidCycles(c, payments, today, payday, 1)[0]
  const last = lastDueDate(c, payday)
  const payCycles = (cycles: number[]) =>
    pay(cycles.map((cycle) => ({ commitmentId: c.id, cycleIndex: cycle, actualAmount: c.amount })))

  return (
    <dialog ref={dialog} onClose={onClose} aria-label={c.name}
      onClick={(e) => { if (e.target === dialog.current) dialog.current.close() }}
      className="mx-auto mt-auto mb-0 max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-card text-ink backdrop:bg-ink/50">
      <div className="space-y-5 p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xl font-bold break-words">{c.name}</h2>
            <p className="text-sm text-muted">
              {[t(`category.${c.category}`), c.provider, t(`frequency.${c.frequency}`), c.account].filter(Boolean).join(' · ')}
            </p>
          </div>
          <button className="-me-2 -mt-2 min-h-11 px-2 font-semibold text-teal" onClick={() => dialog.current?.close()}>{t('close')}</button>
        </div>

        <dl className="grid grid-cols-2 gap-3 text-sm">
          {next !== undefined && !c.archivedAt && (
            <div><dt className="text-muted">{t('sheet.nextDue')}</dt><dd className="font-semibold">{f.fullDate(dueDate(c, next, payday))}</dd></div>
          )}
          {last && <div><dt className="text-muted">{t('sheet.lastDue')}</dt><dd className="font-semibold">{f.fullDate(last)}</dd></div>}
        </dl>
        {c.notes && <p className="text-sm whitespace-pre-wrap">{c.notes}</p>}

        {item && (
          <div className="space-y-2">
            <label className="block space-y-1">
              <span className="text-sm text-muted">{t('sheet.actual')}</span>
              <input className="field" inputMode="decimal" value={actual} onChange={(e) => setActual(e.target.value)} />
            </label>
            <div className="flex gap-2">
              <button className="btn-main flex-1" disabled={actualAmount === null}
                onClick={() => {
                  void pay([{ commitmentId: c.id, cycleIndex: now, actualAmount: actualAmount! }])
                  dialog.current?.close()
                }}>
                {t(item.paid ? 'sheet.update' : 'sheet.pay')}
              </button>
              {item.payment && <button className="btn-soft" onClick={() => void unpay([item.payment!.id])}>{t('sheet.undo')}</button>}
            </div>
          </div>
        )}

        {(ahead.length > 0 || prepaid.length > 0) && (
          <details className="rounded-xl border border-line">
            <summary className="flex min-h-12 cursor-pointer items-center px-3 font-semibold">{t('sheet.prepay')}</summary>
            <div className="space-y-2 p-3 pt-0">
              {ahead.length > 0 && (
                <>
                  <label className="block space-y-1">
                    <span className="text-sm text-muted">{t('sheet.prepayHint')}</span>
                    <input className="field" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} />
                  </label>
                  {chosen.length > 0 && (
                    <p className="text-sm text-muted">
                      {t('sheet.prepayUntil', { date: f.fullDate(dueDate(c, chosen.at(-1)!, payday)), amount: f.money(chosen.length * c.amount) })}
                    </p>
                  )}
                  <button className="btn-soft w-full" disabled={!chosen.length} onClick={() => void payCycles(chosen)}>{t('sheet.prepayDo')}</button>
                </>
              )}
              {left.length > 0 && (
                <button className="btn-soft w-full"
                  onClick={() => { if (confirm(t('sheet.settleConfirm', { n: f.num(left.length) }))) void payCycles(left) }}>
                  {t('sheet.settle')} · {f.money(left.length * c.amount)}
                </button>
              )}
              {prepaid.length > 0 && (
                <button className="btn-soft w-full" onClick={() => void unpay(prepaid.map((p) => p.id))}>
                  {t('sheet.undoPrepaid', { n: f.num(prepaid.length) })}
                </button>
              )}
            </div>
          </details>
        )}

        <div className="flex gap-2">
          <button className="btn-soft flex-1" onClick={() => navigate(`/edit/${c.id}`)}>{t('sheet.edit')}</button>
          <button className="btn-soft flex-1" onClick={() => {
            void saveCommitment({ ...c, archivedAt: c.archivedAt ? null : new Date().toISOString() })
            dialog.current?.close()
          }}>
            {t(c.archivedAt ? 'sheet.restore' : 'sheet.archive')}
          </button>
        </div>
      </div>
    </dialog>
  )
}
