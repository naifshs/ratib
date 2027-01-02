import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { SHORTCUT_FILE } from '../config'
import { useFormat } from '../lib/format'
import { useStore } from '../store'
import { Heading, Sheet } from './ui'

const GUIDE = 'https://github.com/naifshs/ratib/blob/main/docs/shortcut-setup.md'

/** Connects the iPhone shortcut: its token, a connection test, and automatic filing. */
export default function BankSettings() {
  const { t } = useTranslation()
  const f = useFormat()
  const { token, messages, settings, saveSettings, createToken, revokeToken, load } = useStore()
  const [created, setCreated] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [checked, setChecked] = useState(false)
  const latest = messages.reduce((x, m) => (m.receivedAt > x ? m.receivedAt : x), '')

  async function create() {
    if (token && !confirm(t('bank.replaceConfirm'))) return
    setBusy(true)
    setCreated(await createToken())
    setChecked(false)
    setBusy(false)
  }
  async function test() {
    setBusy(true)
    await load()
    setChecked(true)
    setBusy(false)
  }

  return (
    <>
      <Heading>{t('sms.title')}</Heading>
      <section className="card space-y-4 p-5">
        {token ? (
          <>
            <div role="status">
              <p className={token.lastUsedAt ? 'font-semibold text-main' : checked ? 'font-semibold text-warn' : ''}>
                {token.lastUsedAt ? t('bank.lastContact', { time: f.dateTime(token.lastUsedAt) }) : t(checked ? 'bank.stillNothing' : 'bank.waiting')}
              </p>
              <p className="mt-1 text-sm text-muted">{latest ? t('bank.lastMessage', { time: f.dateTime(latest) }) : t('bank.noMessages')}</p>
            </div>
            <button type="button" className="btn-main w-full" disabled={busy} onClick={() => void test()}>{t('bank.test')}</button>
            <div className="flex gap-2">
              <button type="button" className="btn-soft flex-1" disabled={busy} onClick={() => void create()}>{t('bank.replace')}</button>
              <button type="button" className="btn-soft flex-1" disabled={busy}
                onClick={() => { if (confirm(t('bank.revokeConfirm'))) void revokeToken() }}>{t('bank.revoke')}</button>
            </div>
          </>
        ) : (
          <>
            <p>{t('bank.intro')}</p>
            <button type="button" className="btn-main w-full" disabled={busy} onClick={() => void create()}>{t('bank.create')}</button>
          </>
        )}
        <label className="flex min-h-13 items-center justify-between gap-4 border-t border-line pt-4">
          <span>
            {t('bank.auto')}
            <span className="block text-sm text-muted">{t('bank.autoHint')}</span>
          </span>
          <input type="checkbox" className="size-6 shrink-0 accent-main" checked={settings.autoConfirm}
            onChange={(e) => void saveSettings({ ...settings, autoConfirm: e.target.checked })} />
        </label>
      </section>
      <Link to="/accounts" className="card mt-3 flex min-h-16 items-center gap-3 px-5">
        <span className="flex-1 font-semibold">{t('accounts.title')}</span>
        <ChevronDown size={18} className="-rotate-90 text-muted rtl:rotate-90" aria-hidden />
      </Link>
      <div className="mt-2 flex justify-between px-1 font-semibold text-main">
        <Link to="/messages" className="flex min-h-11 items-center">{t('bank.open')}</Link>
        <a href={GUIDE} target="_blank" rel="noreferrer" className="flex min-h-11 items-center">{t('bank.guide')}</a>
      </div>

      {created && (
        <Sheet title={t('bank.created')} onClose={() => setCreated(null)}>
          {() => (
            <div className="space-y-5">
              <p className="text-warn">{t('bank.once')}</p>
              <CopyRow label={t('bank.token')} value={created} />
              <a href={SHORTCUT_FILE} download className="btn-main">{t('bank.add')}</a>
              <p className="text-sm text-muted">{t('bank.addHint')}</p>
              <a href={GUIDE} target="_blank" rel="noreferrer" className="btn-soft">{t('bank.guide')}</a>
            </div>
          )}
        </Sheet>
      )}
    </>
  )
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  return (
    <div>
      <p className="mb-2 px-1 text-sm text-muted">{label}</p>
      <p dir="ltr" className="rounded-2xl bg-sunk px-4 py-3 text-start text-sm break-all select-all">{value}</p>
      <button type="button" className="btn-main mt-2 w-full"
        onClick={() => void navigator.clipboard.writeText(value).then(() => setCopied(true), () => setCopied(false))}>
        {t(copied ? 'bank.copied' : 'bank.copy', { label })}
      </button>
    </div>
  )
}
