import type { Locale } from '../locale-path'

export const commonSiteLanguages = ['en', 'zh-Hans', 'zh-Hant', 'ja', 'ko', 'fr', 'de', 'es', 'ru', 'pt'] as const
export const siteLanguageLimit = 64

export function canonicalSiteLanguage(raw: string) {
  const code = raw.trim()
  if (code.length > 63 || !/^[a-z]{1,8}(?:-[a-z0-9]{1,8})*$/i.test(code)) return
  if (/^x-/i.test(code)) return code.toLowerCase()
  try { return Intl.getCanonicalLocales(code)[0] } catch { return undefined }
}

export function siteLanguageName(code: string, locale: Locale) {
  try { return new Intl.DisplayNames([locale === 'zh' ? 'zh-Hans' : 'en'], { type: 'language' }).of(code) ?? code }
  catch { return code }
}
