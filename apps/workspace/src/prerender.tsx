import { renderToString } from 'react-dom/server'
import { localizedPath } from '@gofurry/browser/locale-path'
import { articles } from './features/guide/registry'
import { App } from './app/App'

export function renderGuide(path: string, origin: string) {
  const markup = renderToString(<App initialPath={path} origin={origin} />)
  // React hoists title, metadata, links and preloads ahead of the rendered body.
  const body = markup.indexOf('<script type="application/ld+json"')
  if (body < 0) throw new Error('Missing guide metadata for ' + path)
  return { head: markup.slice(0, body), body: markup.slice(body) }
}

export function renderGuides(origin: string) {
  return Object.fromEntries(
    articles.flatMap(article =>
      (['en', 'zh'] as const).map(locale => {
        const path = localizedPath(article.href, locale)
        return [path, renderGuide(path, origin)]
      }),
    ),
  )
}
