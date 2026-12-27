import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cycleIndex, nextSalary } from '../domain/cycle'
import { round2 } from '../domain/round'
import { changePart, changePosition, isScarcity, netAt, newScarcity, salaryAt } from '../domain/salary'
import { nearest, samePosition, type Position } from '../domain/scale'
import { summarize } from '../domain/summary'
import { useFormat } from '../lib/format'
import { parseAmount } from '../lib/number'
import { useStore } from '../store'
import { IncrementField, SalaryFooter, ScaleFields, StartField, TextField } from './SalaryFields'
import { Sheet } from './ui'

/** Changes the rank, level or step from a chosen month. Everything that counts from them follows. */
export default function ScaleSheet({ from: first, onClose }: { from?: number; onClose: () => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const state = useStore()
  const { salaries, today, settings: { payday }, setSalaries, showToast } = state
  const next = nextSalary(today, payday).cycle
  const [from, setFrom] = useState(first ?? next)
  const base = salaryAt(salaries, from)!
  const old = base.position ?? nearest('specialist', base.basic)
  const [picked, setPicked] = useState<Position | null>(null)
  const [typedReview, setReview] = useState<typeof base.review>()
  const [rate, setRate] = useState<string | null>(null)
  const [showProblem, setShowProblem] = useState(false)

  const position = picked ?? old
  const review = typedReview === undefined ? base.review : typedReview
  const newRank = position.rank !== old.rank
  const scarcity = newRank ? base.items.find(isScarcity) : undefined
  const suggested = scarcity && newScarcity(scarcity.value, old.rank, position.rank)
  const value = rate === null ? suggested : parseAmount(rate)
  const changed = !base.position || !samePosition(position, old) || review !== base.review
  const moved = changed ? changePosition(salaries, from, position, review) : salaries
  const list = scarcity && value && value !== scarcity.value ? changePart(moved, scarcity.name, from, value) : moved
  const net = netAt(list, from)

  function save(close: () => void) {
    if (scarcity && !value) return setShowProblem(true)
    if (changed) {
      setSalaries(list)
      showToast({ text: t('toast.saved', { name: t(`salary.rank.${position.rank}`) }), undo: () => setSalaries(salaries) })
    }
    close()
  }

  return (
    <Sheet title={t('salary.scale')} onClose={onClose}>
      {(close) => (
        <form noValidate className="space-y-6 [&_.chip]:bg-sunk [&_.chip[aria-pressed=true]]:bg-main" onSubmit={(e) => { e.preventDefault(); save(close) }}>
          <StartField suggested={[next, next + 1, ...(first ? [first] : [])]} value={from} onChange={setFrom} />
          <ScaleFields position={position} onChange={(p) => { if (p.rank !== position.rank) setRate(null); setPicked(samePosition(p, old) ? null : p) }}
            nearestTo={{ position: old, basic: base.basic }} />
          {newRank && <p className="-mt-3 px-1 text-sm text-muted">{t('salary.nearest')}</p>}
          {scarcity && (
            <div>
              <TextField label={`${scarcity.name} (٪)`} value={rate ?? String(suggested)} onChange={setRate} />
              <p className="mt-2 px-1 text-sm text-muted">{t('salary.scarcityHint', { rank: t(`salary.rank.${position.rank}`), n: f.num(suggested ?? 0) })}</p>
            </div>
          )}
          <IncrementField value={review} from={from} onChange={setReview} />
          <SalaryFooter net={net} change={round2(net - netAt(salaries, from))}
            free={summarize({ ...state, salaries: list }, Math.max(from, cycleIndex(today, payday)), today).freeMoney} problem={showProblem && !value && t('settings.invalid')} />
        </form>
      )}
    </Sheet>
  )
}
