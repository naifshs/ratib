import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { backupFile, backupSheets } from '../lib/backup'
import { useFormat } from '../lib/format'
import { useStore } from '../store'
import { Heading, Sheet } from './ui'

/** Backup to Excel, and deleting everything */
export default function DataSettings() {
  const { t } = useTranslation()
  const f = useFormat()
  const { today, settings: { language }, loadBackup, resetData, showToast } = useStore()
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [typed, setTyped] = useState('')

  async function prepare() {
    setBusy(true)
    const data = await loadBackup()
    if (data) setFile(await backupFile(backupSheets(data, today, t, f.option), today, language === 'ar'))
    setBusy(false)
  }
  /** iOS opens its share sheet only straight from a tap, so preparing and saving are two taps. */
  async function save(file: File) {
    if (navigator.canShare?.({ files: [file] })) {
      // Closing the share sheet is not an error
      await navigator.share({ files: [file] }).catch(() => undefined)
      return
    }
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name })
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  }
  async function reset(close: () => void) {
    setBusy(true)
    const done = await resetData()
    setBusy(false)
    close()
    if (done) showToast({ text: t('backup.resetDone') })
  }

  return (
    <>
      <Heading>{t('backup.title')}</Heading>
      <section className="card space-y-3 p-5">
        <p className="text-sm text-muted">{t('backup.hint')}</p>
        {file
          ? <button type="button" className="btn-main w-full" onClick={() => void save(file)}>{t('backup.save', { name: file.name })}</button>
          : <button type="button" className="btn-soft w-full" disabled={busy} onClick={() => void prepare()}>{t(busy && !resetting ? 'loading' : 'backup.prepare')}</button>}
        <button type="button" className="btn w-full text-warn" onClick={() => { setTyped(''); setResetting(true) }}>{t('backup.reset')}</button>
      </section>
      {resetting && (
        <Sheet title={t('backup.reset')} onClose={() => setResetting(false)}>
          {(close) => (
            <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (typed.trim() === t('backup.resetWord')) void reset(close) }}>
              <p>{t('backup.resetWhat')}</p>
              <p className="text-warn">{t('backup.resetForever')}</p>
              <label className="block">
                <span className="mb-2 block px-1 text-sm text-muted">{t('backup.resetType', { word: t('backup.resetWord') })}</span>
                <input className="field" value={typed} autoCapitalize="off" autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
              </label>
              <button className="btn w-full bg-warn text-card" disabled={busy || typed.trim() !== t('backup.resetWord')}>{t('backup.resetDo')}</button>
            </form>
          )}
        </Sheet>
      )}
    </>
  )
}
