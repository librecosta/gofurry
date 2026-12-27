import { useEffect, useState } from 'react'

// Keep the Gallery hash intact, including on reload and native new-tab navigation.
export function useDestination(parameter: string) {
  function read() {
    return new URLSearchParams(location.search).get(parameter) ?? undefined
  }
  const [current, set] = useState(read)
  useEffect(() => {
    const sync = () => set(read())
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [parameter])
  function href(id: string) {
    const url = new URL(location.href)
    url.searchParams.set(parameter, id)
    return url.href
  }
  function navigate(id: string, url: string) {
    if (location.href !== url) history.pushState(history.state, '', url)
    set(id)
  }
  return { current, href, navigate }
}
