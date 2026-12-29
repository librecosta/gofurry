import { lazy, StrictMode, Suspense } from 'react'
import { goFurryOrigin } from '@gofurry/browser/external-url'
import { createRoot, hydrateRoot } from 'react-dom/client'
import './styles/globals.scss'
import './styles/foundations/_index.scss'
import { App } from './app/App'

const Lab =
  import.meta.env.DEV && location.pathname === import.meta.env.BASE_URL + 'lab/ui/'
    ? lazy(() => import('./ui-gallery/Gallery'))
    : null

const root = document.getElementById('root')!
const origin = document.documentElement.dataset.origin ?? new URL(goFurryOrigin).origin
const app = (
  <StrictMode>
    {Lab ? (
      <Suspense fallback={null}>
        <Lab />
      </Suspense>
    ) : (
      <App initialPath={location.pathname} origin={origin} />
    )}
  </StrictMode>
)
if (root.hasChildNodes()) {
  hydrateRoot(root, app)
} else {
  document.head.querySelector('meta[name=robots]')?.remove()
  document.head.querySelector('title')?.remove()
  createRoot(root).render(app)
}
