import { ArrowLeftRight, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import ChipPicker from '../components/ChipPicker'
import ListSheet from '../components/ListSheet'
import { Heading } from '../components/ui'
import { isNumber, toKey, unknownNumbers, WALLETS } from '../domain/accounts'
import { listOptions } from '../domain/options'
import type { AccountKey } from '../domain/types'
import { useFormat } from '../lib/format'
import { useStore } from '../store'

const shown = (key: string) => (isNumber(key) ? `*${key}` : key)

/** The user's accounts, with the cards and names that show them in bank messages */
export default function Accounts() {
  const { t } = useTranslation()
  const f = useFormat()
  const { messages, accountKeys, commitments, options, saveAccountKeys, deleteAccountKeys, saveOptions, showToast } = useStore()
  const [adding, setAdding] = useState<string | null>(null)
  const [managing, setManaging] = useState(false)
  const choices = listOptions('account', commitments, options)
  const accounts = [...new Set([...choices.map((c) => c.value), ...accountKeys.map((k) => k.account)])]
  const unknown = unknownNumbers(messages, accountKeys)
  const wallets = WALLETS.filter((w) => !accounts.includes(w.name) && !accountKeys.some((k) => w.keys.includes(k.key)))

  function link(keys: string[], account: string) {
    const before = accountKeys.filter((k) => keys.includes(k.key))
    saveAccountKeys(keys.map((key): AccountKey => ({ key, account })))
    showToast({ text: t('accounts.linked', { account }), undo: () => {
      deleteAccountKeys(keys.filter((key) => !before.some((k) => k.key === key)))
      if (before.length) saveAccountKeys(before)
    } })
  }
  function unlink(k: AccountKey) {
    deleteAccountKeys([k.key])
    showToast({ text: t('accounts.unlinked', { key: shown(k.key) }), undo: () => saveAccountKeys([k]) })
  }

  return (
    <>
      <h1 className="mb-2 px-1 text-2xl font-bold">{t('accounts.title')}</h1>
      <p className="px-1 text-muted">{t('accounts.intro')}</p>

      {unknown.length > 0 && (
        <>
          <Heading>{t('accounts.unknown')}</Heading>
          <ul className="space-y-3">
            {unknown.map((g) => (
              <li key={g.numbers[0]} className="card p-5 [&_.chip]:bg-sunk">
                <p dir="ltr" className="text-lg font-bold rtl:text-end">{g.numbers.map(shown).join('  ·  ')}</p>
                <p className="mb-4 text-sm text-muted">
                  {t('accounts.seen', { count: g.count, n: f.num(g.count) })}
                  {' · '}{[g.latest.merchant, f.date(g.latest.date)].filter(Boolean).join(t('comma'))}
                </p>
                <ChipPicker label={t('accounts.which')} kind="account" value=""
                  choices={[...choices].sort((a, b) => Number(b.value === g.suggested) - Number(a.value === g.suggested))}
                  onChange={(account) => { if (account) link(g.numbers, account) }} />
              </li>
            ))}
          </ul>
        </>
      )}

      <Heading>{t('accounts.mine')}</Heading>
      <ul className="space-y-3">
        {accounts.map((account) => {
          const keys = accountKeys.filter((k) => k.account === account).sort((a, b) => Number(isNumber(b.key)) - Number(isNumber(a.key)) || a.key.localeCompare(b.key))
          return (
            <li key={account} className="card p-5">
              <p className="font-semibold">{account}</p>
              {keys.length ? (
                <ul className="mt-2 flex flex-wrap gap-2">
                  {keys.map((k) => (
                    <li key={k.key}>
                      <button type="button" className="chip bg-sunk!" aria-label={t('accounts.unlink', { key: shown(k.key) })} onClick={() => unlink(k)}>
                        <bdi dir={isNumber(k.key) ? 'ltr' : undefined}>{shown(k.key)}</bdi><Trash2 size={16} className="text-muted" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted">{t('accounts.noKeys')}</p>}
              {adding === account
                ? <KeyForm onSave={(key) => { link([key], account); setAdding(null) }} />
                : <button type="button" className="-mb-2 flex min-h-11 items-center font-semibold text-main" onClick={() => setAdding(account)}>{t('accounts.addKey')}</button>}
            </li>
          )
        })}
      </ul>
      <button type="button" className="btn-soft mt-3 w-full" onClick={() => setManaging(true)}>{t('accounts.manage')}</button>

      <Heading>{t('accounts.wallets')}</Heading>
      <section className="card p-5 [&_.chip]:bg-sunk">
        <p className="flex gap-3"><ArrowLeftRight size={22} strokeWidth={1.8} className="mt-1 shrink-0 text-main" aria-hidden /><span>{t('accounts.walletHint')}</span></p>
        <p className="mt-3 text-sm text-muted">{t('accounts.walletNote')}</p>
        {wallets.length > 0 && (
          <div role="group" aria-label={t('accounts.addWallet')} className="mt-4">
            <p className="mb-2 text-sm text-muted">{t('accounts.addWallet')}</p>
            <div className="flex flex-wrap gap-2">
              {wallets.map((w) => (
                <button key={w.name} type="button" className="chip" onClick={() => {
                  saveOptions([{ kind: 'account', value: w.name, hidden: false }])
                  link(w.keys, w.name)
                }}>{w.name}</button>
              ))}
            </div>
          </div>
        )}
      </section>
      {managing && <ListSheet kind="account" choices={choices} onClose={() => setManaging(false)} />}
    </>
  )
}

function KeyForm({ onSave }: { onSave: (key: string) => void }) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const [bad, setBad] = useState(false)
  function submit(e: FormEvent) {
    e.preventDefault()
    const key = toKey(text)
    if (key) onSave(key)
    else setBad(true)
  }
  return (
    <form className="mt-3" onSubmit={submit} noValidate>
      <label className="block">
        <span className="mb-2 block text-sm text-muted">{t('accounts.keyLabel')}</span>
        <span className="flex gap-2">
          <input autoFocus className="field min-w-0 flex-1" value={text} maxLength={60} onChange={(e) => { setText(e.target.value); setBad(false) }} />
          <button className="btn-main">{t('save')}</button>
        </span>
      </label>
      {bad && <p role="alert" className="mt-2 text-sm text-warn">{t('accounts.keyBad')}</p>}
    </form>
  )
}
