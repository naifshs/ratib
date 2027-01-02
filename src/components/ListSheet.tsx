import { Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BUILT_IN, fold } from '../domain/options'
import type { OptionKind } from '../domain/types'
import { useFormat } from '../lib/format'
import { useStore } from '../store'
import { Sheet } from './ui'

export interface Choice {
  value: string
  count: number
  hint?: string
}

/**
 * A list the user controls: pick, search, add, rename and remove.
 * Without `onPick` it only manages the list.
 */
export default function ListSheet({ kind, choices, value, none, onPick, onRenamed, onClose }: {
  kind: OptionKind
  choices: Choice[]
  value?: string
  /** text of the row for "no value", if that is a choice */
  none?: string
  onPick?: (value: string) => void
  onRenamed?: (from: string, to: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const f = useFormat()
  const { commitments, accountKeys, deleteAccountKeys, saveOptions, saveCommitments, renameOption } = useStore()
  const [query, setQuery] = useState('')
  const [managing, setManaging] = useState(!onPick)
  const [editing, setEditing] = useState<{ value: string; text: string } | null>(null)

  /** Typing a built-in name gives the built-in value, so the two never exist side by side. */
  const resolve = (text: string) => {
    const same = (v: string) => fold(f.option(kind, v)) === fold(text)
    return choices.find((c) => same(c.value))?.value ?? BUILT_IN[kind].find(same) ?? text.trim().slice(0, 100)
  }
  const shown = choices.filter((c) => fold(f.option(kind, c.value)).includes(fold(query)))
  const isNew = query.trim() !== '' && !choices.some((c) => fold(f.option(kind, c.value)) === fold(query))
  // Tabby and Tamara have rules of their own: they are picked as who is paid, never as a category, and keep their names.
  const fixed = (v: string) => BUILT_IN.financier.includes(v)

  function add(close: () => void) {
    const v = resolve(query)
    if (kind === 'category' && fixed(v)) return
    setQuery('')
    if (kind !== 'payGroup') saveOptions([{ kind, value: v, hidden: false }])
    if (onPick) { onPick(v); close() }
  }

  async function rename() {
    if (!editing) return
    const to = resolve(editing.text)
    if (!to || to === editing.value || ((kind === 'category' || kind === 'financier') && fixed(to))) return setEditing(null)
    const merges = choices.some((c) => c.value === to)
    if (merges && !confirm(t('lists.mergeConfirm', { from: f.option(kind, editing.value), to: f.option(kind, to) }))) return
    if (await renameOption(kind, editing.value, to)) onRenamed?.(editing.value, to)
    setEditing(null)
  }

  function remove(c: Choice) {
    const name = f.option(kind, c.value)
    if (kind === 'payGroup') {
      if (!confirm(t('lists.ungroupConfirm', { name }))) return
      saveCommitments(commitments.filter((x) => x.payGroup === c.value).map((x) => ({ ...x, payGroup: '' })))
      if (value === c.value) onPick?.('')
      return
    }
    if (c.count > 0 && !confirm(t('lists.hideConfirm', { name, count: c.count, n: f.num(c.count) }))) return
    saveOptions([{ kind, value: c.value, hidden: true }])
    if (kind === 'account') deleteAccountKeys(accountKeys.filter((k) => k.account === c.value).map((k) => k.key))
  }

  return (
    <Sheet tall title={t(`lists.${kind}`)} onClose={onClose}
      action={onPick && (
        <button type="button" className="min-h-11 px-3 text-muted" onClick={() => { setManaging(!managing); setEditing(null) }}>
          {t(managing ? 'lists.done' : 'lists.manage')}
        </button>
      )}>
      {(close) => (
        <>
          {/* A form, so that the keyboard's own button adds the typed value */}
          <form onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); if (isNew) add(close) }}>
            <input className="field" value={query} maxLength={100} enterKeyHint="done"
              placeholder={t(kind === 'payGroup' && !onPick ? 'lists.search' : 'lists.searchOrAdd')}
              aria-label={t('lists.searchOrAdd')} onChange={(e) => setQuery(e.target.value)} />
            {isNew && !(kind === 'payGroup' && !onPick) && (
              <button className="mt-2 flex min-h-13 w-full items-center rounded-2xl bg-main px-4 text-start font-semibold text-on-main">
                {t('lists.add', { name: query.trim() })}
              </button>
            )}
          </form>
          <ul className="mt-3">
            {shown.map((c) => (
              <li key={c.value} className="flex min-h-14 items-center gap-1 border-b border-line last:border-0">
                {editing?.value === c.value ? (
                  <form className="flex flex-1 gap-2 py-2" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); void rename() }}>
                    <input autoFocus className="field flex-1" value={editing.text} maxLength={100} aria-label={t('lists.newName')}
                      onChange={(e) => setEditing({ value: c.value, text: e.target.value })} />
                    <button className="btn-main">{t('save')}</button>
                  </form>
                ) : managing ? (
                  <>
                    <Label name={f.option(kind, c.value)} choice={c} />
                    {!fixed(c.value) && (
                      <button type="button" className="grid size-11 place-items-center text-main" aria-label={t('lists.rename', { name: f.option(kind, c.value) })}
                        onClick={() => setEditing({ value: c.value, text: f.option(kind, c.value) })}><Pencil size={19} aria-hidden /></button>
                    )}
                    <button type="button" className="grid size-11 place-items-center text-warn" aria-label={t('lists.remove', { name: f.option(kind, c.value) })}
                      onClick={() => remove(c)}><Trash2 size={19} aria-hidden /></button>
                  </>
                ) : (
                  <button type="button" aria-pressed={value === c.value} onClick={() => { onPick?.(c.value); close() }}
                    className={`flex min-h-14 flex-1 items-center text-start ${value === c.value ? 'font-semibold text-main' : ''}`}>
                    <Label name={f.option(kind, c.value)} choice={c} />
                  </button>
                )}
              </li>
            ))}
            {none !== undefined && !managing && query === '' && value !== '' && (
              <li><button type="button" className="min-h-14 w-full text-start text-muted" onClick={() => { onPick?.(''); close() }}>{none}</button></li>
            )}
          </ul>
          {shown.length === 0 && !isNew && <p className="py-6 text-center text-muted">{t('lists.empty')}</p>}
        </>
      )}
    </Sheet>
  )
}

function Label({ name, choice }: { name: string; choice: Choice }) {
  const { t } = useTranslation()
  const f = useFormat()
  const hint = choice.hint ?? (choice.count > 0 ? t('lists.uses', { count: choice.count, n: f.num(choice.count) }) : '')
  return (
    <span className="min-w-0 flex-1 py-2">
      <span className="block truncate">{name}</span>
      {hint && <span className="block truncate text-sm font-normal text-muted">{hint}</span>}
    </span>
  )
}
