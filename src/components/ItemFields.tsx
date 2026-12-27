import { useTranslation } from 'react-i18next'
import { ITEM_KINDS, type SalaryItem } from '../domain/salary'
import { ReviewField, TextField } from './SalaryFields'
import { Segments } from './ui'

/** An item while it is being typed */
export type Draft = Omit<SalaryItem, 'value'> & { value: string }

/** An allowance that others can count from: a named percentage, such as working hours */
const canAdd = (x: Draft | SalaryItem) => x.kind === 'percent' && !x.deduction && !x.plus && !!x.name.trim()

/** Everything about one allowance or deduction. `others` are the rest of the salary's items. */
export default function ItemFields({ item, others, from, onChange }: {
  item: Draft; others: (Draft | SalaryItem)[]; from: number; onChange: (change: Partial<Draft>) => void
}) {
  const { t } = useTranslation()
  const addable = others.filter(canAdd)
  return (
    <>
      <TextField label={t('salary.itemName')} value={item.name} numeric={false} onChange={(name) => onChange({ name })} />
      <Segments label={t('salary.type')} value={item.deduction ? 'deduction' : 'allowance'}
        options={[['allowance', t('salary.allowance')], ['deduction', t('salary.deduction')]]}
        onChange={(v) => onChange({ deduction: v === 'deduction' })} />
      <Segments label={t('salary.how')} value={item.kind} options={ITEM_KINDS.map((k) => [k, t(`salary.kind.${k}`)])}
        onChange={(kind) => onChange({ kind })} />
      <TextField label={t(`salary.value.${item.kind}`)} value={item.value} onChange={(value) => onChange({ value })} />
      {item.kind === 'percent' && (
        <div>
          <p className="mb-2 px-1 text-sm text-muted">{t('salary.countsFrom')}</p>
          <Segments label={t('salary.countsFrom')} value={item.of ?? 'basic'} options={[['basic', t('salary.basic')], ['grade', t('salary.grade')]]}
            onChange={(v) => onChange(v === 'grade' ? { of: v } : { of: undefined, plus: undefined })} />
        </div>
      )}
      {item.kind === 'percent' && item.of === 'grade' && addable.length > 0 && (
        <div role="group" aria-label={t('salary.plus')}>
          <p className="mb-2 px-1 text-sm text-muted">{t('salary.plus')}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="chip" aria-pressed={!item.plus} onClick={() => onChange({ plus: undefined })}>{t('salary.plusNone')}</button>
            {addable.map((x) => (
              <button key={x.name} type="button" className="chip" aria-pressed={item.plus === x.name.trim()} onClick={() => onChange({ plus: x.name.trim() })}>{x.name}</button>
            ))}
          </div>
        </div>
      )}
      <ReviewField value={item.review} from={from} onChange={(review) => onChange({ review })} />
    </>
  )
}
