import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { useFormat } from '../lib/format'

/** An amount with a quieter currency beside it */
export function Money({ value, className = '' }: { value: number; className?: string }) {
  const f = useFormat()
  return (
    <span className={`whitespace-nowrap ${className}`}>
      <bdi>{f.num(value)}</bdi> <span className="text-[0.7em] font-normal opacity-75">{f.currency}</span>
    </span>
  )
}

export function Segments<T extends string>({ options, value, onChange, label }: {
  options: [T, ReactNode][]; value: T | null; onChange: (v: T) => void; label: string
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-2xl bg-sunk p-1">
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}
          className={`min-h-11 flex-1 rounded-xl px-2 text-[0.9375rem] ${v === value ? 'bg-card font-semibold text-ink shadow-sm' : 'text-muted'}`}>
          {text}
        </button>
      ))}
    </div>
  )
}

/** Bottom sheet, outside the page's own form because forms cannot be nested. `children` gets a function that closes it. */
export function Sheet({ title, action, onClose, tall, children }: {
  title: ReactNode; action?: ReactNode; onClose: () => void; tall?: boolean; children: (close: () => void) => ReactNode
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  const close = () => ref.current?.close()
  return createPortal(
    <dialog ref={ref} onClose={(e) => { if (e.target === ref.current) onClose() /* not a sheet opened from this one */ }} onClick={(e) => { if (e.target === ref.current) close() }}
      className={`mx-auto mt-auto mb-0 w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-[2rem] bg-card text-ink backdrop:bg-[#0b1412]/55 ${
        tall ? 'h-[88dvh] max-h-[88dvh]' : 'max-h-[90dvh]'}`}>
      <div className="px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)]">
        <div className="sticky top-0 z-10 flex min-h-16 items-center justify-between gap-3 bg-card pt-2">
          <h2 className="min-w-0 text-lg font-bold break-words">{title}</h2>
          <div className="-me-2 flex shrink-0">
            {action}
            <button type="button" className="min-h-11 px-3 font-semibold text-main" onClick={close}>{t('close')}</button>
          </div>
        </div>
        {children(close)}
      </div>
    </dialog>,
    document.body,
  )
}

export const Heading = ({ children, end }: { children: ReactNode; end?: ReactNode }) => (
  <div className="mt-8 mb-3 flex items-baseline justify-between gap-3 px-1">
    <h2 className="text-lg font-bold">{children}</h2>
    {end && <p className="text-sm text-muted">{end}</p>}
  </div>
)
