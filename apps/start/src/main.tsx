import './browser-platform'
import { StrictMode, lazy, Suspense } from 'react'
import { Tooltip } from '@base-ui/react/tooltip'
import { createRoot } from 'react-dom/client'
import { useDesktopInput } from './desktop-input'
import { App } from './App'
import { StartPreferencesProvider } from './preferences'
import { StartToastProvider } from './ui/toast'

const Gallery = import.meta.env.DEV && location.pathname === import.meta.env.BASE_URL + 'lab/ui/'
  ? lazy(() => import('./lab/gallery')) : null

if (Gallery) document.documentElement.dataset.gallery = ''

function Start() {
  useDesktopInput()
  return Gallery ? <Suspense fallback={null}><Gallery /></Suspense> : <App />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StartToastProvider>
      <Tooltip.Provider delay={450} closeDelay={100}>
        <StartPreferencesProvider preview={!!Gallery}>
          <Start />
        </StartPreferencesProvider>
      </Tooltip.Provider>
    </StartToastProvider>
  </StrictMode>,
)
