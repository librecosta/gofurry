import './browser-platform'
import { StrictMode, startTransition } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { CatchBoundary } from '@tanstack/react-router'
import { ClientFailure } from './page-error'
import { StartClient } from '@tanstack/react-start/client'

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      {import.meta.env.PROD
        ? <CatchBoundary getResetKey={() => 0} errorComponent={ClientFailure}><StartClient /></CatchBoundary>
        : <StartClient />}
    </StrictMode>,
  )
})
