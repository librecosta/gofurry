import { useLayoutEffect, useState } from 'react'

// Read the actual scoped CSS, including System changes and hot updates.
export function useTokens() {
  const [values, setValues] = useState<CSSStyleDeclaration>()
  useLayoutEffect(() => {
    const element = document.querySelector<HTMLElement>('[data-workspace-design]')!
    const media = matchMedia('(prefers-color-scheme: dark)')
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const read = () => setValues(getComputedStyle(element))
    const observer = new MutationObserver(read)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    media.addEventListener('change', read)
    motion.addEventListener('change', read)
    import.meta.hot?.on('vite:afterUpdate', read)
    read()
    return () => {
      observer.disconnect()
      media.removeEventListener('change', read)
      motion.removeEventListener('change', read)
      import.meta.hot?.off('vite:afterUpdate', read)
    }
  }, [])
  return (key: string) => values?.getPropertyValue('--' + key).trim() ?? ''
}
