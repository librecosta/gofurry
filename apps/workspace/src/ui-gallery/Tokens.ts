import { useLayoutEffect, useState, type RefObject } from 'react'

// Read the actual scoped CSS, including System changes and hot updates.
export function useTokens(scope?: RefObject<HTMLElement | null>) {
  const [values, setValues] = useState<CSSStyleDeclaration>()
  useLayoutEffect(() => {
    const element = scope?.current ?? document.querySelector<HTMLElement>('[data-workspace-design]')!
    const media = matchMedia('(prefers-color-scheme: dark)')
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const forced = matchMedia('(forced-colors: active)')
    const read = () => setValues(getComputedStyle(element))
    const observer = new MutationObserver(read)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    media.addEventListener('change', read)
    motion.addEventListener('change', read)
    forced.addEventListener('change', read)
    import.meta.hot?.on('vite:afterUpdate', read)
    read()
    return () => {
      observer.disconnect()
      media.removeEventListener('change', read)
      motion.removeEventListener('change', read)
      forced.removeEventListener('change', read)
      import.meta.hot?.off('vite:afterUpdate', read)
    }
  }, [scope])
  return (key: string) => values?.getPropertyValue('--' + key).trim() ?? ''
}
