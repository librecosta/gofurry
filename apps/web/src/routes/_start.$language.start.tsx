import { createFileRoute, notFound } from '@tanstack/react-router'
import { defaultLocale } from '../locale-path'
import { startHead } from '../start/metadata'

export const Route = createFileRoute('/_start/$language/start')({
  beforeLoad: ({ params, context }) => {
    if ((params.language !== 'en' && params.language !== 'zh') || params.language === defaultLocale()) throw notFound()
  },
  head: ({ match: { context } }) => context.product === 'start' ? startHead(context.preferences.locale, context.origin) : {},
})
