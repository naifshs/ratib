import { useTranslation } from 'react-i18next'

export default function Forecast() {
  const { t } = useTranslation()
  return (
    <>
      <h1 className="mb-4 px-1 text-2xl font-bold">{t('tabs.forecast')}</h1>
      <p className="card p-5 text-muted">{t('forecast.soon')}</p>
    </>
  )
}
