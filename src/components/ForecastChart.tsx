import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { TIGHT, type ForecastCycle } from '../domain/forecast'
import { useFormat } from '../lib/format'

/** One bar for each cycle's commitments. Touch or arrow keys move along it, like a slider. */
export default function ForecastChart({ cycles, selected, onSelect }: {
  cycles: ForecastCycle[]; selected: number; onSelect: (index: number) => void
}) {
  const { t } = useTranslation()
  const f = useFormat()
  const plot = useRef<HTMLDivElement>(null)
  const top = Math.max(...cycles.flatMap((c) => [c.netSalary, c.committed])) * 1.04 || 1
  const pct = (x: number) => `${(x / top) * 100}%`
  const move = (i: number) => onSelect(Math.min(cycles.length - 1, Math.max(0, i)))

  function point(e: PointerEvent) {
    const box = plot.current!.getBoundingClientRect()
    const x = (e.clientX - box.left) / box.width
    move(Math.floor((document.documentElement.dir === 'rtl' ? 1 - x : x) * cycles.length))
  }
  function keys(e: KeyboardEvent) {
    const forward = document.documentElement.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight'
    const back = forward === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft'
    const to = { [forward]: selected + 1, [back]: selected - 1, ArrowUp: selected + 1, ArrowDown: selected - 1, Home: 0, End: cycles.length - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    move(to)
  }
  const current = cycles[selected]!

  return (
    <div className="select-none">
      <div ref={plot} role="slider" tabIndex={0} aria-label={t('forecast.chart')} aria-valuemin={1} aria-valuemax={cycles.length} aria-valuenow={selected + 1}
        aria-valuetext={`${f.month(current.start)}${t('comma')}${f.money(current.committed)}${t('comma')}${f.pct(current.committedPct)}`}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); point(e) }}
        onPointerMove={(e) => { if (e.pointerType === 'mouse' || e.currentTarget.hasPointerCapture(e.pointerId)) point(e) }}
        onKeyDown={keys} className="relative flex h-44 cursor-pointer touch-pan-y items-stretch border-b border-muted/40">
        {cycles.map((c, i) => (
          <div key={c.cycle} className={`relative flex flex-1 items-end justify-center ${i === selected ? 'bg-sunk' : ''}`}>
            <div className={`mx-px w-full max-w-6 rounded-t-xs ${c.tight ? 'bg-warn' : 'bg-bar'}`} style={{ height: pct(c.committed) }} />
            {/* Together these make a line that steps when the salary changes. */}
            {c.netSalary > 0 && <div className="absolute inset-x-0 border-t-[1.5px] border-muted" style={{ bottom: pct(c.netSalary) }} />}
          </div>
        ))}
        {current.netSalary > 0 && (
          <span className="pointer-events-none absolute end-0 mb-1 rounded bg-card/85 px-1 text-xs text-muted" style={{ bottom: pct(cycles.at(-1)!.netSalary) }}>
            {t('forecast.salaryLine', { amount: f.num(current.netSalary) })}
          </span>
        )}
      </div>
      <div className="relative mt-1.5 h-5 text-xs text-muted" aria-hidden>
        {cycles.map((c, i) => c.start.slice(5, 7) === '01' && i < cycles.length - 5 && (
          <span key={c.cycle} className="absolute border-s border-muted/50 ps-1" style={{ insetInlineStart: `${(i / cycles.length) * 100}%` }}>
            {f.year(c.start)}
          </span>
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
        <li className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-xs bg-bar" />{t('forecast.normal', { pct: f.pct(TIGHT) })}</li>
        <li className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-xs bg-warn" />{t('forecast.tight', { pct: f.pct(TIGHT) })}</li>
      </ul>
    </div>
  )
}
