import type { TFunction } from 'i18next'
import { expect, it } from 'vitest'
import { read, utils } from 'xlsx'
import type { Backup } from '../store'
import { backupFile, backupSheets } from './backup'

// Fictional data only.
const commitment = {
  financier: 'بنك', provider: 'معرض', spendType: 'loan', frequency: 'monthly', amount: 1000.5, installments: 3, firstDueDate: '2026-10-27', autoDebit: false, paidByOther: false,
  account: '', payGroup: '', notes: '=1+1', archivedAt: null, createdAt: '2026-11-28T09:00:00',
} as const
const data: Backup = {
  settings: { payday: 27, savingsTargetPct: 10, language: 'ar', digits: 'latn', autoConfirm: false, mainAccount: '' },
  // The same name twice: the ID keeps their payments apart
  salaries: [{ fromCycle: 24323, reason: 'first', basic: 5000, review: null, items: [{ name: 'Pension', kind: 'percent', value: 9, deduction: true, review: null }] }],
  commitments: [{ ...commitment, id: 'c1', name: 'قرض', category: 'loan' }, { ...commitment, id: 'c2', name: 'قرض', category: 'loan', installments: null }],
  payments: [{ id: 'p1', commitmentId: 'c1', cycleIndex: 2026 * 12 + 11, paidAt: '2026-11-28', actualAmount: 990, smsId: null }],
  budgets: [{ spendType: 'fuel', monthlyAmount: 300 }],
  expenses: [{ id: 'e1', date: '2026-01-31', description: 'قهوة', spendType: 'restaurants', amount: 12.75, method: 'بطاقة', smsId: 'm1' }],
  options: [{ kind: 'provider', value: 'مقهى', hidden: false }, { kind: 'provider', value: 'مخفي', hidden: true }],
  rules: [], accountKeys: [{ key: '0123', account: 'Main' }], messages: [], token: null,
}

it('writes an Excel file that reads back with the same values', async () => {
  const t = ((key: string) => key.replace(/[.:]/g, ' ')) as unknown as TFunction
  const file = await backupFile(backupSheets(data, '2026-11-28', t, (_, v) => v), '2026-11-28', true)
  expect(file.name).toBe('ratib-2026-11-28.xlsx')
  const book = read(await file.arrayBuffer())
  expect(book.SheetNames).toHaveLength(8)
  expect(book.Workbook?.Views?.[0]?.RTL).toBe(true)
  const rows = (i: number) => utils.sheet_to_json<unknown[]>(book.Sheets[book.SheetNames[i]!]!, { header: 1, raw: false, dateNF: 'yyyy-mm-dd' })
  expect(rows(0)).toHaveLength(3)
  expect(rows(0)[1]!.slice(0, 9)).toEqual(['قرض', 'loan', 'بنك', 'معرض', 'loan', 'frequency monthly', '1000.5', '3', '2026-10-27'])
  expect(rows(0)[1]!.slice(-2)).toEqual(['1000.5', 'c1'])
  // Text stays text, also when it looks like a formula
  expect(book.Sheets[book.SheetNames[0]!]!.N2).toMatchObject({ t: 's', v: '=1+1' })
  expect(rows(1)[1]).toEqual(['قرض', '2026-11-27', '2026-11-28', '990', 'c1'])
  expect(rows(2)[1]).toEqual(['2026-01-31', 'قهوة', 'restaurants', '12.75', 'بطاقة', 'backup yes'])
  // Leading zeros stay
  expect(rows(5)[2]).toEqual(['accounts title', 'Main', '0123'])
  expect(rows(6).slice(1).map((r) => [r[0], r[2], r[5]])).toEqual([
    ['2026-11-27', 'salary basic', '5000'], ['2026-11-27', 'Pension', '-450'], ['2026-11-27', 'salary net', '4550'],
  ])
})
