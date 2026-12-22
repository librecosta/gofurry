import { CatchBoundary, useLocation } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { localeForPath, localizedPath, type Locale } from './locale-path'
import failureCss from './styles/page-error.scss?url'

const copy = {
  zh: {
    title: '页面暂时无法正常显示',
    body: '请尝试重新加载页面。如果问题持续出现，请更新浏览器或使用其他浏览器访问。',
    reload: '重新加载', home: '返回首页',
  },
  en: {
    title: "This page couldn't be displayed",
    body: 'Try reloading the page. If the problem continues, update your browser or try a different one.',
    reload: 'Reload', home: 'Back to home',
  },
}

function Failure({ locale }: { locale: Locale }) {
  const m = copy[locale]
  return <section role="alert" className="page-failure">
    <link rel="stylesheet" href={failureCss} />
    <div>
      <h1>{m.title}</h1>
      <p>{m.body}</p>
      <div>
        <a href="" onClick={event => { event.preventDefault(); window.location.reload() }}>{m.reload}</a>
        <a href={localizedPath('/', locale)}>{m.home}</a>
      </div>
    </div>
  </section>
}

export function RouteFailure() {
  return <Failure locale={useLocation({ select: location => localeForPath(location.pathname) })} />
}

function FailureDocument({ locale }: { locale: Locale }) {
  return <html lang={locale}>
    <head>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>{copy[locale].title} - GoFurry</title>
    </head>
    <body style={{ margin: 0 }}><Failure locale={locale} /></body>
  </html>
}

export function RootFailure() {
  return <FailureDocument locale={useLocation({ select: location => localeForPath(location.pathname) })} />
}

export function ClientFailure() {
  return <FailureDocument locale={localeForPath(window.location.pathname)} />
}

export function OptionalPanel({ children }: { children: ReactNode }) {
  if (import.meta.env.DEV) return children
  return <CatchBoundary getResetKey={() => 0} errorComponent={() => null}>{children}</CatchBoundary>
}
