export const THEMES = ['auto', 'light', 'dark'] as const
export type Theme = (typeof THEMES)[number]

/** Kept on the device: a phone and a computer can differ. */
export const getTheme = (): Theme => {
  const saved = localStorage.getItem('theme')
  return saved === 'light' || saved === 'dark' ? saved : 'auto'
}

export function applyTheme(theme: Theme) {
  localStorage.setItem('theme', theme)
  if (theme === 'auto') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = theme
  const dark = theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#131918' : '#eef2ec')
}

export function initTheme() {
  applyTheme(getTheme())
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(getTheme()))
}
