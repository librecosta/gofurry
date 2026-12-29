import { goFurryOrigin } from '@gofurry/browser/external-url'
import { localeForPath } from '@gofurry/browser/locale-path'
import { introduction, resolveArticle } from './features/guide/registry.ts'

export const guideOrigin = new URL(goFurryOrigin).origin

export const workspaceHeaders = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
}

export const guideHeaders = {
  'Content-Type': workspaceHeaders['Content-Type'],
  'Referrer-Policy': workspaceHeaders['Referrer-Policy'],
  'Cache-Control': 'public, max-age=0, must-revalidate',
}

export type Markup = { head: string; body: string }

export function guideDocument(template: string, path: string, markup: Markup, origin = guideOrigin) {
  const lang = localeForPath(path) === 'zh' ? 'zh-CN' : 'en'
  // Only the validated Web public origin can replace the build's canonical site.
  const localize = (text: string) =>
    origin === guideOrigin ? text : text.replaceAll(guideOrigin + '/', origin + '/')
  return template
    .replace('<html lang="en"', '<html lang="' + lang + '" data-origin="' + origin + '"')
    .replace(/<meta name="robots"[^>]*>/, '')
    .replace('<title>GoFurry Workspace</title>', () => localize(markup.head))
    .replace(/(<div id="root"[^>]*>)/, (_, start) => start + localize(markup.body))
}

export function missingGuide(path: string) {
  return /^\/(?:[a-z]{2}\/)?workspace\/guide(?:\/|$)/.test(path) && !resolveArticle(path)
}

export function guideNotFound(path: string) {
  const locale = localeForPath(path)
  const title = locale === 'zh' ? '找不到这篇文章' : 'Article not found'
  const back = locale === 'zh' ? '返回使用指南' : 'Back to user guide'
  return `<!doctype html><html lang="${locale}"><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><title>${title}</title><main><h1>${title}</h1><a href="${introduction('workspace', locale)}">${back}</a></main></html>`
}
