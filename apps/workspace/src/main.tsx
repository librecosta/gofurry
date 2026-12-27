import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/globals.scss'
import './styles/foundations/_index.scss'
import { App } from './app/App'

const Lab =
  import.meta.env.DEV && location.pathname === import.meta.env.BASE_URL + 'lab/ui/'
    ? lazy(() => import('./ui-gallery/Gallery'))
    : null

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {Lab ? (
      <Suspense fallback={null}>
        <Lab />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
)
