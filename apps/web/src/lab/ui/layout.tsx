import { Link, Outlet, useMatches } from '@tanstack/react-router'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import { DocumentScrollGauge } from '../../main/ui/document-scroll-gauge'
import { NavigationProgressBar } from '../../main/ui/navigation-progress-bar'
import styles from './layout.module.scss'

export function GalleryLayout() {
  const section = useMatches({ select: matches => {
    const main = matches.find(match => match.routeId === '/lab/ui/main')
    return main ? ('section' in main.search && main.search.section || 'colors') : undefined
  } })
  const account = useMatches({ select: matches => matches.some(match => 'section' in match.search && match.search.section === 'account') })
  const fullWidth = section === 'layouts' || section === 'theme-surface' || account

  return <div className={fullWidth ? undefined : styles.shell} lang="en">
    {section && <NavigationProgressBar />}
    {!fullWidth && <header className={styles.header}>
      <Link reloadDocument to="/lab/ui" className={styles.brand}>GoFurry UI Gallery</Link>
      <nav aria-label="Products" className={styles.products}>
        <a href="/start/lab/ui/">Start</a>
        <a href="/workspace/lab/ui/">Workspace</a>
        <Link reloadDocument to="/lab/ui/main">Main site</Link>
      </nav>
    </header>}
    <Outlet />
    {section && <DocumentScrollGauge label="Page scroll progress" compactEdge={section === 'theme-surface'} />}
  </div>
}

export function GalleryIndex() {
  return <main className={styles.landing}>
    <h1>UI Gallery</h1>
    <div className={styles.entries}>
      <a href="/start/lab/ui/" className={styles.entry}>
        <h2>GoFurry Start</h2>
        <p>Wallpaper materials, interactive controls and component examples.</p>
        <ArrowRightIcon size={20} aria-hidden="true" />
      </a>
      <a href="/workspace/lab/ui/" className={styles.entry}>
        <h2>GoFurry Workspace</h2>
        <p>Design tokens, controls, account states and contextual navigation.</p>
        <ArrowRightIcon size={20} aria-hidden="true" />
      </a>
      <Link to="/lab/ui/main" className={styles.entry}>
        <h2>GoFurry main site</h2>
        <p>Editorial color, typography, spacing and surface foundations.</p>
        <ArrowRightIcon size={20} aria-hidden="true" />
      </Link>
    </div>
  </main>
}
