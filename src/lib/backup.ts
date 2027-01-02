import type { TFunction } from 'i18next'
import { cycleIndex, cycleRange, progress, status } from '../domain/cycle'
import { gradeOf, itemAmount, netSalary, usesGrade } from '../domain/salary'
import type { Backup } from '../store'
import type { useFormat } from './format'

type Value = string | number | boolean | null
/** Dates become real Excel dates; its day 1 is 1900-01-01, shifted by its leap year bug. */
class Day {
  constructor(readonly iso: string) {}
  get serial() { return Date.parse(`${this.iso.slice(0, 10)}T00:00:00Z`) / 86_400_000 + 25_569 }
}
type Row = (Value | Day)[]

/** The rows of every sheet, the first one being its headings */
export function backupSheets(d: Backup, today: string, t: TFunction, option: ReturnType<typeof useFormat>['option']): [string, Row[]][] {
  const { payday } = d.settings
  const day = (iso: string | null) => (iso ? new Day(iso) : null)
  const head = (...keys: string[]) => keys.map((k) => t(k))
  const id = t('backup.id')
  const byId = new Map(d.commitments.map((c) => [c.id, c]))
  return [
    [t('tabs.commitments'), [
      [...head('form.name', 'form.category', 'form.financier', 'form.provider', 'form.spendType', 'form.frequency', 'form.amount', 'form.installments', 'form.firstDueDate',
        'form.autoDebit', 'form.byOther', 'form.account', 'form.payGroup', 'form.notes', 'backup.status', 'sheet.remaining'), id],
      ...[...d.commitments].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)).map((c): Row => [
        c.name, option('category', c.category), option('financier', c.financier), c.provider, option('spendType', c.spendType), t(`frequency.${c.frequency}`), c.amount,
        c.installments ?? t('form.ongoing'), day(c.firstDueDate), t(c.autoDebit ? 'backup.yes' : 'backup.no'), t(c.paidByOther ? 'backup.yes' : 'backup.no'), c.account, c.payGroup, c.notes,
        t(c.archivedAt ? 'status.archived' : `status.${status(c, today, payday)}`), progress(c, d.payments, today, payday)?.remainingAmount ?? null, c.id,
      ]),
    ]],
    [t('backup.payments'), [
      [...head('form.name', 'backup.cycleStart', 'backup.paidAt', 'form.amount'), id],
      ...[...d.payments].sort((a, b) => a.cycleIndex - b.cycleIndex).map((p): Row =>
        [byId.get(p.commitmentId)?.name ?? '', day(cycleRange(p.cycleIndex, payday).start), day(p.paidAt), p.actualAmount, p.commitmentId]),
    ]],
    [t('spending.title'), [
      head('sms.date', 'sms.description', 'form.spendType', 'form.amount', 'spending.method', 'backup.fromSms'),
      ...d.expenses.map((e): Row => [day(e.date), e.description, option('spendType', e.spendType), e.amount, e.method, t(e.smsId ? 'backup.yes' : 'backup.no')]),
    ]],
    [t('spending.budgets'), [
      head('form.spendType', 'spending.monthly'),
      ...d.budgets.map((b): Row => [option('spendType', b.spendType), b.monthlyAmount]),
    ]],
    [t('sms.title'), [
      head('sms.date', 'form.kind', 'form.amount', 'backup.currency', 'form.financier', 'backup.status', 'backup.text'),
      ...d.messages.map((m): Row => [day(m.receivedAt), t(`sms.kind.${m.kind}`), m.amount, m.currency, m.merchant, t(`backup.sms_${m.status}`), m.redactedText]),
    ]],
    [t('settings.lists'), [
      head('backup.list', 'form.name', 'form.spendType'),
      ...d.options.filter((o) => !o.hidden).map((o): Row => [t(`lists.${o.kind}`), option(o.kind, o.value), null]),
      ...d.accountKeys.map((k): Row => [t('accounts.title'), k.account, k.key]),
      ...d.rules.map((r): Row => [t('backup.rules'), r.merchantPattern, option('spendType', r.spendType)]),
    ]],
    [t('salary.title'), [
      head('salary.starts', 'salary.why', 'form.name', 'salary.how', 'salary.valueOf', 'form.amount'),
      ...d.salaries.flatMap((s): Row[] => {
        const row = (name: string, kind: string, value: number, amount: number): Row =>
          [day(cycleRange(s.fromCycle, payday).start), t(`salary.reason.${s.reason}`), name, kind, value, amount]
        return [
          ...(s.position ? [row(t('salary.scale'), t(`salary.rank.${s.position.rank}`), s.position.level, s.position.step)] : []),
          row(t('salary.basic'), t('salary.kind.fixed'), s.basic, s.basic),
          ...(usesGrade(s.items) ? [row(t('salary.grade'), '', gradeOf(s), gradeOf(s))] : []),
          ...s.items.map((i) => row(i.name, t(`salary.kind.${i.kind}`), i.value, itemAmount(i, s, s.fromCycle))),
          row(t('salary.net'), '', netSalary(s, s.fromCycle), netSalary(s, s.fromCycle)),
        ]
      }),
    ]],
    [t('tabs.settings'), [
      [t('settings.payday'), payday], [t('settings.savings'), d.settings.savingsTargetPct],
      [t('backup.madeOn'), day(today)], [t('home.cycle', { month: '' }).trim(), day(cycleRange(cycleIndex(today, payday), payday).start)],
    ]],
  ]
}

/** An Excel file with everything in the account. SheetJS is loaded only here, and only writes. */
export async function backupFile(sheets: [string, Row[]][], today: string, rtl: boolean): Promise<File> {
  const { utils, write } = await import('xlsx')
  const book = utils.book_new()
  for (const [name, rows] of sheets) {
    const sheet = utils.aoa_to_sheet(rows.map((r) => r.map((v) => (v instanceof Day ? { t: 'n', v: v.serial, z: 'yyyy-mm-dd' } : v))))
    const width = (v: Row[number] | undefined) => (v instanceof Day ? 10 : String(v ?? '').length)
    sheet['!cols'] = (rows[0] ?? []).map((_, i) => ({ wch: Math.min(50, Math.max(8, ...rows.map((r) => width(r[i]))) + 2) }))
    utils.book_append_sheet(book, sheet, name)
  }
  book.Workbook = { Views: [{ RTL: rtl }] }
  const bytes = write(book, { type: 'array', bookType: 'xlsx', compression: true }) as ArrayBuffer
  return new File([bytes], `ratib-${today}.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
