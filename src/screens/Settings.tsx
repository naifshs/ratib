import { ChevronDown } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import BankSettings from '../components/BankSettings'
import DataSettings from '../components/DataSettings'
import ListSheet from '../components/ListSheet'
import { Heading, Money, Segments } from '../components/ui'
import { cycleIndex } from '../domain/cycle'
import { isActive, listOptions, payGroups } from '../domain/options'
import { netAt } from '../domain/salary'
import { OPTION_KINDS, type Digits, type Language, type OptionKind } from '../domain/types'
import { useFormat } from '../lib/format'
import { parseAmount } from '../lib/number'
import { supabase } from '../lib/supabase'
import { applyTheme, getTheme, THEMES, type Theme } from '../lib/theme'
import { useStore } from '../store'

export default function Settings() {
  const { t } = useTranslation()
  const f = useFormat()
  const { settings, salaries, commitments, options, today, waiting, saveSettings, forget } = useStore()
  const [payday, setPayday] = useState(String(settings.payday))
  const [savings, setSavings] = useState(String(settings.savingsTargetPct))
  const [message, setMessage] = useState<'saved' | 'invalid' | null>(null)
  const [theme, setTheme] = useState(getTheme)
  const [list, setList] = useState<OptionKind | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const d = parseAmount(payday), p = parseAmount(savings)
    if (d === null || p === null || !Number.isInteger(d) || d < 1 || d > 28 || p > 100) return setMessage('invalid')
    setMessage(null)
    if (await saveSettings({ ...settings, payday: d, savingsTargetPct: p })) setMessage('saved')
  }

  async function signOut() {
    if (waiting > 0 && !confirm(t('settings.signOutWaiting', { count: waiting, n: f.num(waiting) }))) return
    const failed = (await supabase?.auth.signOut())?.error
    if (failed) useStore.setState({ problem: 'offline' })
    else await forget()
  }

  const choices = (kind: OptionKind) => kind === 'payGroup'
    ? payGroups(commitments.filter((c) => isActive(c, today, settings.payday))).filter((g) => g.exists)
      .map((g) => ({ value: g.value, count: g.members.length, hint: g.members.map((m) => m.name).join(t('comma')) }))
    : listOptions(kind, commitments, options)

  const field = (label: string, value: string, set: (v: string) => void, hint?: string) => (
    <label className="block">
      <span className="mb-2 block text-sm text-muted">{label}</span>
      <input className="field" inputMode="decimal" value={value} onChange={(e) => { set(e.target.value); setMessage(null) }} />
      {hint && <span className="mt-2 block text-sm text-muted">{hint}</span>}
    </label>
  )

  return (
    <>
      <h1 className="mb-4 px-1 text-2xl font-bold">{t('tabs.settings')}</h1>
      <Link to="/salary" className="card mb-3 flex min-h-16 items-center gap-3 px-5">
        <span className="flex-1 font-semibold">{t('salary.title')}</span>
        <Money value={netAt(salaries, cycleIndex(today, settings.payday))} />
        <ChevronDown size={18} className="-rotate-90 text-muted rtl:rotate-90" aria-hidden />
      </Link>
      <form onSubmit={submit} className="card space-y-4 p-5" noValidate>
        {field(t('settings.payday'), payday, setPayday, t('settings.paydayHint'))}
        {field(t('settings.savings'), savings, setSavings)}
        {message && <p role="status" className={message === 'saved' ? 'text-main' : 'text-warn'}>{t(`settings.${message}`)}</p>}
        <button className="btn-main w-full">{t('save')}</button>
      </form>

      <BankSettings />

      <Heading>{t('settings.lists')}</Heading>
      <ul className="card py-1">
        {OPTION_KINDS.map((kind) => (
          <li key={kind}>
            <button type="button" className="flex min-h-14 w-full items-center gap-3 px-5 text-start" onClick={() => setList(kind)}>
              <span className="flex-1">{t(`lists.${kind}`)}</span>
              <span className="text-muted">{f.num(choices(kind).length)}</span>
              <ChevronDown size={18} className="-rotate-90 text-muted rtl:rotate-90" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-2 px-1 text-sm text-muted">{t('settings.listsHint')}</p>
      {list && <ListSheet kind={list} choices={choices(list)} onClose={() => setList(null)} />}

      <Heading>{t('settings.look')}</Heading>
      <div className="space-y-2">
        <Segments<Theme> label={t('settings.theme')} value={theme} onChange={(v) => { applyTheme(v); setTheme(v) }}
          options={THEMES.map((v) => [v, t(`settings.theme_${v}`)])} />
        <Segments<Language> label={t('settings.language')} value={settings.language} options={[['ar', 'العربية'], ['en', 'English']]}
          onChange={(language) => void saveSettings({ ...settings, language })} />
        <Segments<Digits> label={t('settings.digits')} value={settings.digits} options={[['latn', '123'], ['arab', '١٢٣']]}
          onChange={(digits) => void saveSettings({ ...settings, digits })} />
      </div>

      <DataSettings />

      <button className="btn mt-6 w-full text-warn" onClick={() => void signOut()}>{t('settings.signOut')}</button>
    </>
  )
}
