import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { Digits, Language } from '../domain/types'
import { parseAmount } from '../lib/number'
import { supabase } from '../lib/supabase'
import { useStore } from '../store'

export default function Settings() {
  const { t } = useTranslation()
  const { settings, saveSettings } = useStore()
  const [salary, setSalary] = useState(String(settings.netSalary || ''))
  const [payday, setPayday] = useState(String(settings.payday))
  const [savings, setSavings] = useState(String(settings.savingsTargetPct))
  const [message, setMessage] = useState<'saved' | 'invalid' | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const s = parseAmount(salary), d = parseAmount(payday), p = parseAmount(savings)
    if (s === null || d === null || p === null || !Number.isInteger(d) || d < 1 || d > 28 || p > 100) return setMessage('invalid')
    setMessage(null)
    if (await saveSettings({ ...settings, netSalary: s, payday: d, savingsTargetPct: p })) setMessage('saved')
  }

  const field = (label: string, value: string, set: (v: string) => void, hint?: string) => (
    <label className="block space-y-1">
      <span className="text-sm text-muted">{label}</span>
      <input className="field" inputMode="decimal" value={value} onChange={(e) => { set(e.target.value); setMessage(null) }} />
      {hint && <span className="block text-sm text-muted">{hint}</span>}
    </label>
  )
  const choice = <T extends string>(label: string, options: [T, string][], value: T, set: (v: T) => void) => (
    <fieldset className="card p-4">
      <legend className="sr-only">{label}</legend>
      <p className="mb-2 text-sm text-muted" aria-hidden>{label}</p>
      <div className="grid grid-cols-2 gap-2">
        {options.map(([v, text]) => (
          <button key={v} type="button" aria-pressed={value === v} onClick={() => set(v)}
            className={`btn border ${value === v ? 'border-ink bg-ink text-white' : 'border-line'}`}>{text}</button>
        ))}
      </div>
    </fieldset>
  )

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t('tabs.settings')}</h1>
      <form onSubmit={submit} className="card space-y-4 p-4" noValidate>
        {field(t('settings.salary'), salary, setSalary)}
        {field(t('settings.payday'), payday, setPayday, t('settings.paydayHint'))}
        {field(t('settings.savings'), savings, setSavings)}
        {message && <p role="status" className={`text-sm ${message === 'saved' ? 'text-teal' : 'text-warn'}`}>{t(`settings.${message}`)}</p>}
        <button className="btn-main w-full">{t('save')}</button>
      </form>
      {choice<Language>(t('settings.language'), [['ar', 'العربية'], ['en', 'English']], settings.language,
        (language) => void saveSettings({ ...settings, language }))}
      {choice<Digits>(t('settings.digits'), [['latn', '123'], ['arab', '١٢٣']], settings.digits,
        (digits) => void saveSettings({ ...settings, digits }))}
      <button className="btn-soft w-full" onClick={() => void supabase?.auth.signOut()}>{t('settings.signOut')}</button>
    </div>
  )
}
