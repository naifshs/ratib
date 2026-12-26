import type { Session } from '@supabase/supabase-js'
import { ChartColumn, House, ListChecks, PencilLine, Settings as Gear } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { applyLanguage } from './i18n'
import { supabase } from './lib/supabase'
import Commitments from './screens/Commitments'
import CommitmentForm from './screens/CommitmentForm'
import Forecast from './screens/Forecast'
import Home from './screens/Home'
import Login from './screens/Login'
import Messages from './screens/Messages'
import Settings from './screens/Settings'
import { useStore } from './store'

const TABS = [
  { to: '/', key: 'home', Icon: House },
  { to: '/commitments', key: 'commitments', Icon: ListChecks },
  { to: '/add', key: 'add', Icon: PencilLine },
  { to: '/forecast', key: 'forecast', Icon: ChartColumn },
  { to: '/settings', key: 'settings', Icon: Gear },
] as const

export default function App() {
  const language = useStore((s) => s.settings.language)
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null)
  useEffect(() => applyLanguage(language), [language])

  useEffect(() => {
    if (!supabase) return
    // Fires once at start with the stored session, then on every change
    const { data } = supabase.auth.onAuthStateChange((_, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id
  useEffect(() => {
    if (session === undefined) return
    const { load, clear } = useStore.getState()
    clear()
    if (!userId) return
    void load()
    // The installed app stays open for days: refresh the data and today's date on return.
    const onVisible = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
    // Token refreshes replace `session` without changing the user
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, session === undefined])

  if (session === undefined) return <Message>…</Message>
  if (!session) return <Login />
  return <Shell />
}

const Message = ({ children }: { children: ReactNode }) => (
  <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center text-muted">{children}</div>
)

function Shell() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const { status, load, saveFailed, dismissError, toast, showToast } = useStore()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])

  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => showToast(null), 6000)
    return () => clearTimeout(id)
  }, [toast, showToast])

  if (status === 'error') {
    return (
      <Message>
        <p role="alert">{t('error.load')}</p>
        <button className="btn-main" onClick={() => void load()}>{t('retry')}</button>
      </Message>
    )
  }
  if (status !== 'ready') return <Message>{t('loading')}</Message>

  return (
    <>
      <main className="mx-auto max-w-lg px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+6rem)]">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/commitments" element={<Commitments />} />
          <Route path="/add" element={<CommitmentForm key="add" />} />
          <Route path="/edit/:id" element={<CommitmentForm key={pathname} />} />
          <Route path="/forecast" element={<Forecast />} />
          <Route path="/messages" element={<Messages />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      {saveFailed && (
        <div role="alert" className="fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+5rem)] z-30 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-warn py-1 ps-4 pe-1 text-card">
          <span className="text-sm">{t('error.save')}</span>
          <button className="min-h-11 px-3 font-semibold" onClick={dismissError}>{t('close')}</button>
        </div>
      )}
      {toast && !saveFailed && (
        <div role="status" className="toast fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+5rem)] z-30 mx-auto flex min-h-13 max-w-md items-center justify-between gap-3 rounded-2xl bg-ink ps-4 pe-1 text-bg">
          <span className="min-w-0 truncate">{toast.text}</span>
          {toast.undo && (
            <button className="min-h-11 shrink-0 px-4 font-bold" onClick={() => { toast.undo?.(); showToast(null) }}>{t('toast.undo')}</button>
          )}
        </div>
      )}
      <nav className="fixed inset-x-0 bottom-0 z-20 bg-card pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_0_var(--color-line)]">
        <ul className="mx-auto flex max-w-lg">
          {TABS.map(({ to, key, Icon }) => (
            <li key={key} className="flex-1">
              <NavLink to={to} end onClick={() => showToast(null)} className={({ isActive }) =>
                `flex min-h-16 flex-col items-center justify-center gap-1 text-xs ${isActive ? 'font-semibold text-main' : 'text-muted'}`}>
                {key === 'add'
                  ? <span className="grid h-8 w-12 place-items-center rounded-full bg-main text-on-main"><Icon size={19} aria-hidden /></span>
                  : <Icon size={23} strokeWidth={1.8} aria-hidden />}
                {t(`tabs.${key}`)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </>
  )
}
