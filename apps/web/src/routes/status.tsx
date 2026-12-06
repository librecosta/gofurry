import { createFileRoute, Link } from '@tanstack/react-router'
import { localizedPath } from '../locale-path'
import { usePreferences } from '../preferences'
export const Route = createFileRoute('/status')({ component: Status })
function Status() {
  const { locale, region } = usePreferences()
  return <main><h1>Web SSR ready</h1><Link to={localizedPath('/', locale, region)}>{locale === 'zh' ? '返回' : 'Back'}</Link></main>
}
