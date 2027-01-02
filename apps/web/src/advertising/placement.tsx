import { useSyncExternalStore } from 'react'

const tabletQuery = '(min-width: 768px) and (max-width: 1023.98px)'

function subscribeTablet(update: () => void) {
  const query = window.matchMedia(tabletQuery)
  query.addEventListener('change', update)
  return () => query.removeEventListener('change', update)
}
const tabletScreen = () => window.matchMedia(tabletQuery).matches
const serverScreen = () => false
const noSubscription = () => () => {}

export function useWidePlacement(tablet = false) {
  return useSyncExternalStore(tablet ? subscribeTablet : noSubscription, tablet ? tabletScreen : serverScreen, serverScreen)
}
