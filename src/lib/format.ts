import { parseISO } from 'date-fns'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { BUILT_IN } from '../domain/options'
import { daysInMonth, type SalaryItem } from '../domain/salary'
import type { Position } from '../domain/scale'
import type { OptionKind } from '../domain/types'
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
    const year = new Intl.DateTimeFormat(locale, { year: 'numeric' })
    const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' })
    const monthOnly = new Intl.DateTimeFormat(locale, { month: 'long' })
    const time = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
    const currency = language === 'ar' ? 'ر.س' : 'SAR'
    return {
      currency,
      num: (x: number) => num.format(x),
      money: (x: number) => `${num.format(x)} ${currency}`,
      pct: (x: number) => pct.format(x),
      date: (iso: string) => date.format(parseISO(iso)),
      fullDate: (iso: string) => full.format(parseISO(iso)),
      year: (iso: string) => year.format(parseISO(iso)),
      month: (iso: string) => month.format(parseISO(iso)),
      weekday: (iso: string) => weekday.format(parseISO(iso)),
      monthOnly: (iso: string) => monthOnly.format(parseISO(iso)),
      /** a moment, in the phone's own time zone */
      dateTime: (timestamp: string) => time.format(new Date(timestamp)),
      /** Built-in list values are translated; the user's own are shown as written. */
      option: (kind: OptionKind, value: string) =>
        kind === 'spendType' && BUILT_IN.spendType.includes(value) ? t(`spend.${value}`)
          : (kind === 'category' || kind === 'financier') && (BUILT_IN[kind].includes(value) || BUILT_IN.financier.includes(value)) ? t(`category.${value}`)
            : value,
    }
  }, [language, digits, t])
}

/** How a salary item is counted, in words. Empty for a fixed amount. */
export function useSalaryFormat() {
  const { t } = useTranslation()
  const f = useFormat()
  return ({ kind, value, of, plus }: Pick<SalaryItem, 'kind' | 'value' | 'of' | 'plus'>, cycle: number) =>
    kind === 'percent' ? t(of !== 'grade' ? 'salary.percentOf' : plus ? 'salary.percentOfPlus' : 'salary.percentOfGrade', { n: f.num(value), plus })
      : kind === 'daily' ? t('salary.perDay', { amount: f.money(value), n: f.num(daysInMonth(cycle)) }) : ''
}

/** The place on the pay scale in words */
export function usePositionFormat() {
  const { t } = useTranslation()
  const f = useFormat()
  return ({ rank, level, step }: Position) =>
    [t(`salary.rank.${rank}`), t('salary.levelN', { n: f.num(level) }), t('salary.stepN', { n: f.num(step) })].join(' · ')
}
