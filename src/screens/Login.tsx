import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../lib/supabase'

export default function Login() {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!supabase) return
    const form = new FormData(e.currentTarget)
    setBusy(true)
    setFailed(false)
    const { error } = await supabase.auth.signInWithPassword({
      email: String(form.get('email')).trim(), password: String(form.get('password')),
    })
    setBusy(false)
    setFailed(!!error)
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <div className="flex items-center gap-3">
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-16 rounded-3xl" />
        <h1 className="text-3xl font-bold">{t('app')}</h1>
      </div>
      {supabase ? (
        <form onSubmit={submit} className="space-y-4">
          <label className="block space-y-1">
            <span className="text-sm text-muted">{t('login.email')}</span>
            <input name="email" type="email" required autoComplete="username" dir="ltr" className="field bg-card" />
          </label>
          <label className="block space-y-1">
            <span className="text-sm text-muted">{t('login.password')}</span>
            <input name="password" type="password" required autoComplete="current-password" dir="ltr" className="field bg-card" />
          </label>
          {failed && <p role="alert" className="text-sm text-warn">{t('error.login')}</p>}
          <button className="btn-main w-full" disabled={busy}>{t('login.submit')}</button>
        </form>
      ) : (
        <p className="text-muted">{t('login.notConnected')}</p>
      )}
    </main>
  )
}
