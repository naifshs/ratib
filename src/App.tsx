import { ChartColumn, CloudOff, House, ListChecks, PencilLine, Settings as Gear } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { applyLanguage } from './i18n'
import { useFormat } from './lib/format'
import { hasStoredSession, supabase } from './lib/supabase'
import Accounts from './screens/Accounts'
import Commitments from './screens/Commitments'
import CommitmentForm from './screens/CommitmentForm'
import Forecast from './screens/Forecast'
import Home from './screens/Home'
import Login from './screens/Login'
import Messages from './screens/Messages'
import Salary from './screens/Salary'
import Settings from './screens/Settings'
import Spending from './screens/Spending'
import { useStore } from './store'

const TABS = [
  { to: '/', key: 'home', Icon: House },
  { to: '/commitments', key: 'commitments', Icon: ListChecks },
  { to: '/add', key: 'add', Icon: PencilLine },
  { to: '/forecast', key: 'forecast', Icon: ChartColumn },
  { to: '/settings', key: 'settings', Icon: Gear },
] as const

/** Remembered so that the app opens without internet */
const USER = 'ratib.user'

export default function App() {
  const language = useStore((s) => s.settings.language)
  const [userId, setUserId] = useState<string | null | undefined>(() =>
    (!supabase ? null : hasStoredSession() ? localStorage.getItem(USER) ?? undefined : undefined))
  useEffect(() => applyLanguage(language), [language])

  useEffect(() => {
    if (!supabase) return
    // Fires once at start with the stored session, then on every change
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) {
        localStorage.setItem(USER, session.user.id)
        setUserId(session.user.id)
      } else if (event === 'SIGNED_OUT' || !hasStoredSession()) {
        localStorage.removeItem(USER)
        setUserId(null)
      } else setUserId((id) => id ?? null)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    const { start, load, clear } = useStore.getState()
    if (!userId) return clear()
    void start(userId)
    // The installed app stays open for days: refresh the data and today's date on return.
    const refresh = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('online', refresh)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('online', refresh)
    }
  }, [userId])

  if (userId === undefined) return <Message>…</Message>
  if (!userId) return <Login />
  return <Shell />
}

const Message = ({ children }: { children: ReactNode }) => (
  <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center text-muted">{children}</div>
)

function Shell() {
  const { t } = useTranslation()
  const { pathname, search } = useLocation()
  const { status, load, problem, dismissProblem, toast, showToast } = useStore()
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
      <OfflineNote />
      <main className="mx-auto max-w-lg px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+6rem)]">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/commitments" element={<Commitments />} />
          <Route path="/add" element={<CommitmentForm key={search} />} />
          <Route path="/edit/:id" element={<CommitmentForm key={pathname} />} />
          <Route path="/forecast" element={<Forecast />} />
          <Route path="/accounts" element={<Accounts />} />
          <Route path="/messages" element={<Messages />} />
          <Route path="/spending" element={<Spending />} />
          <Route path="/salary" element={<Salary />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      {problem && (
        <div role="alert" className="fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+5rem)] z-30 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-warn py-1 ps-4 pe-1 text-card">
          <span className="text-sm">{t(`error.${problem}`)}</span>
          <button className="min-h-11 px-3 font-semibold" onClick={dismissProblem}>{t('close')}</button>
        </div>
      )}
      {toast && !problem && (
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

/** Shown on every screen while the server cannot be reached */
function OfflineNote() {
  const { t } = useTranslation()
  const f = useFormat()
  const { offline, waiting, stored, syncedAt } = useStore()
  if (!offline) return null
  return (
    <div role="status" className="mx-auto max-w-lg px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] [&+main]:pt-4">
      <div className="flex gap-3 rounded-2xl bg-sunk px-4 py-3 text-sm">
        <CloudOff size={18} strokeWidth={1.8} className="mt-0.5 shrink-0 text-muted" aria-hidden />
        <div>
          <p className="font-semibold">{syncedAt ? t('offline.since', { time: f.dateTime(syncedAt) }) : t('offline.title')}</p>
          {waiting > 0 && (
            <p className={stored ? 'text-muted' : 'text-warn'}>{t(stored ? 'offline.waiting' : 'offline.unsafe', { count: waiting, n: f.num(waiting) })}</p>
          )}
        </div>
      </div>
    </div>
  )
}
