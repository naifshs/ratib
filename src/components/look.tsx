import {
  House, Landmark, PiggyBank, ReceiptText, Repeat, ShoppingBag, Tag, Users, Wallet, type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

const LOOKS: Record<string, { Icon: LucideIcon; color: string }> = {
  loan: { Icon: Landmark, color: 'text-loan' },
  housing: { Icon: House, color: 'text-housing' },
  family: { Icon: Users, color: 'text-family' },
  bill: { Icon: ReceiptText, color: 'text-bills' },
  subscription: { Icon: Repeat, color: 'text-bills' },
  savings: { Icon: PiggyBank, color: 'text-main' },
  installment_purchase: { Icon: ShoppingBag, color: 'text-bnpl' },
  other: { Icon: Wallet, color: 'text-muted' },
}

export function CategoryIcon({ category, size = 20 }: { category: string; size?: number }) {
  const { Icon, color } = LOOKS[category] ?? { Icon: Tag, color: 'text-muted' }
  return <Icon size={size} className={color} strokeWidth={1.8} aria-hidden />
}

/** Tabby and Tamara show their name; other categories show an icon. */
export function Tile({ category }: { category: string }) {
  const { t } = useTranslation()
  if (category === 'tabby' || category === 'tamara') {
    return (
      <span aria-hidden className={`grid size-11 shrink-0 place-items-center rounded-2xl text-xs font-bold ${
        category === 'tabby' ? 'bg-tabby text-tabby-ink' : 'bg-tamara text-tamara-ink'}`}>
        {t(`category.${category}`)}
      </span>
    )
  }
  return <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-2xl bg-sunk"><CategoryIcon category={category} /></span>
}
