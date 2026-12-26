import { parseISO } from 'date-fns'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { SPEND_TYPES } from '../domain/types'
import { useStore } from '../store'

export function useFormat() {
  const { t } = useTranslation()
  const { language, digits } = useStore((s) => s.settings)
  return useMemo(() => {
    const locale = `${language === 'ar' ? 'ar-SA' : 'en-GB'}-u-ca-gregory-nu-${digits}`
    const num = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 })
    const pct = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 })
    const date = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' })
    const full = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' })
    const month = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' })
    const currency = language === 'ar' ? 'ر.س' : 'SAR'
    return {
      num: (x: number) => num.format(x),
      money: (x: number) => `${num.format(x)} ${currency}`,
      pct: (x: number) => pct.format(x),
      date: (iso: string) => date.format(parseISO(iso)),
      fullDate: (iso: string) => full.format(parseISO(iso)),
      month: (iso: string) => month.format(parseISO(iso)),
      spend: (type: string) => ((SPEND_TYPES as readonly string[]).includes(type) ? t(`spend.${type}`) : type),
    }
  }, [language, digits, t])
}
