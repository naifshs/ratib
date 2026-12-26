import { Check } from 'lucide-react'

export default function PayButton({ paid, warn, disabled, label, onClick }: {
  paid: boolean; warn?: boolean; disabled?: boolean; label: string; onClick: () => void
}) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-pressed={paid} aria-label={label}
      className="grid min-h-16 w-14 shrink-0 place-items-center">
      <span className={`grid size-8 place-items-center rounded-full ${
        paid ? 'bg-main text-on-main' : `border-2 ${warn ? 'border-warn' : 'border-muted/50'} text-transparent`}`}>
        <Check size={17} strokeWidth={3} aria-hidden />
      </span>
    </button>
  )
}
