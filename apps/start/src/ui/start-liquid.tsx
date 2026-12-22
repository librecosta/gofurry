import { memo, useLayoutEffect, useMemo, useSyncExternalStore } from 'react'
import { DEFAULTS, QUALITY_PRESETS, supported } from '@librecosta/liquid-glass'
import { useLiquidGlass } from '@librecosta/liquid-glass/react'
import { useStartPreferences } from '../preferences'
import { refractionFactor } from '../start-materials'
import './start-liquid.scss'

export const liquidSupported = supported()

type BindingProps = { node: HTMLElement; onReady: (node: HTMLElement | null) => void }

export default function LiquidBinding(props: BindingProps) {
  const { materials, searchShape } = useStartPreferences()
  const strength = useSyncExternalStore(materials.subscribeStrength, materials.getStrength)
  // Re-render the binding on shape changes so the hook refreshes inherited radii.
  const shape = props.node.closest('[role="search"], [data-search-clock]') ? searchShape : undefined
  return liquidSupported ? <BackdropBinding {...props} shape={shape} strength={strength} /> : null
}

// Stretch the widget refraction map during a sweep and rebuild once at rest.
const dockGlass = { ...QUALITY_PRESETS.Fast, settle: 140 }

const BackdropBinding = memo(function BackdropBinding({ node, onReady, strength }: BindingProps & { strength: number; shape?: string }) {
  const options = useMemo(() => ({
    ...(node.hasAttribute('data-widget-plate') ? dockGlass : QUALITY_PRESETS.Fast),
    thickness: DEFAULTS.thickness * refractionFactor(strength),
  }), [node, strength])
  const { ref } = useLiquidGlass<HTMLElement>({ options, enabled: strength > 0 })

  useLayoutEffect(() => {
    // The hook attaches on its next commit. Cached maps also write the URL,
    // so readiness must not depend on the library's cache-miss callback.
    const observer = new MutationObserver(() => {
      const filter = node.style.getPropertyValue('--hyalite')
      if (filter !== 'none' && !filter.startsWith('url(')) return
      observer.disconnect()
      onReady(node)
    })
    observer.observe(node, { attributes: true, attributeFilter: ['style'] })
    ref(node)
    return () => {
      observer.disconnect()
      ref(null)
      onReady(null)
    }
  }, [node, onReady, ref])

  return null
})
