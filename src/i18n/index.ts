import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import type { Language } from '../domain/types'
import ar from './ar.json'
import en from './en.json'

void i18n.use(initReactI18next).init({
  resources: { ar: { translation: ar }, en: { translation: en } },
  lng: 'ar',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
})

export function applyLanguage(language: Language) {
  document.documentElement.lang = language
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr'
  document.title = language === 'ar' ? ar.app : en.app
  if (i18n.language !== language) void i18n.changeLanguage(language)
}
