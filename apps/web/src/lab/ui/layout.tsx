import { Link, Outlet } from '@tanstack/react-router'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import styles from './layout.module.scss'

export function GalleryLayout() {
  return <div className={styles.shell} lang="en">
    <header className={styles.header}>
      <Link reloadDocument to="/lab/ui" className={styles.brand}>GoFurry UI Gallery</Link>
      <nav aria-label="Products" className={styles.products}>
        <Link reloadDocument to="/lab/ui/start">Start</Link>
        <Link reloadDocument to="/lab/ui/main">Main site</Link>
      </nav>
    </header>
    <Outlet />
  </div>
}

export function GalleryIndex() {
  return <main className={styles.landing}>
    <h1>UI Gallery</h1>
    <div className={styles.entries}>
      <Link reloadDocument to="/lab/ui/start" className={styles.entry}>
        <h2>GoFurry Start</h2>
        <p>Wallpaper materials, interactive controls and component examples.</p>
        <ArrowRightIcon size={20} aria-hidden="true" />
      </Link>
      <Link to="/lab/ui/main" className={styles.entry}>
        <h2>GoFurry main site</h2>
        <p>Editorial color, typography, spacing and surface foundations.</p>
        <ArrowRightIcon size={20} aria-hidden="true" />
      </Link>
    </div>
  </main>
}
