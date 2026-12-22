import { createFileRoute } from '@tanstack/react-router'
import { startHead } from '../start/metadata'

export const Route = createFileRoute('/_start/start')({
  head: ({ match: { context } }) => context.product === 'start' ? startHead(context.preferences.locale, context.origin) : {},
})
