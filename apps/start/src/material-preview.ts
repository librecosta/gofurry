import type { StartColorTheme } from './color-theme'
import { materialFactors, type MaterialPreferences, type StartMaterial } from './start-materials'

// Scoped to one preferences provider. Only the controls observe drafts, and
// only visible liquid surfaces subscribe to the slower optical updates.
export function createMaterialPreview(initial: MaterialPreferences) {
  let values = initial
  let active: StartMaterial = 'solid'
  let original = false
  let strength = initial.liquid.refraction
  let dirty = false
  let timer: number | undefined
  let restore: number | undefined
  const controls = new Set<() => void>()
  const optics = new Set<() => void>()
  const subscribe = (listeners: Set<() => void>) => (listener: () => void) => {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }

  function flushOptics() {
    window.clearTimeout(timer)
    timer = undefined
    if (strength === values.liquid.refraction) return
    strength = values.liquid.refraction
    optics.forEach(update => update())
  }

  function paint() {
    const root = document.documentElement
    const { cover, weight, blurFactor, panelCover, panelWeight, shadow } = materialFactors(active, values)
    const noFilter = blurFactor === 0 || (active === 'liquid' && values.liquid.refraction === 0)
    const style = root.style
    root.toggleAttribute('data-start-tint', weight !== 1)
    root.toggleAttribute('data-start-clear', weight === 0)
    style.setProperty('--start-cover', String(cover))
    style.setProperty('--start-weight', String(weight))
    style.setProperty('--start-panel-cover', String(panelCover))
    style.setProperty('--start-panel-weight', String(panelWeight))
    style.setProperty('--start-shadow-factor', String(shadow))
    style.setProperty('--start-blur-factor', String(blurFactor))
    style.setProperty('--start-desktop-filter', noFilter ? 'none' : '')
    style.setProperty('--start-chip-filter', active === 'transparent' && weight === 0 ? 'none' : '')
    style.setProperty('--start-launcher-filter', noFilter ? 'blur(14px)' : '')
    // Original has a much lighter tint (32–33% vs 64–72%). Limit only
    // the contrast behind its panels, never the wallpaper or panel content.
    const fade = 1 - shadow
    style.setProperty('--start-panel-guard', original && fade ? 'contrast(' + (1 - .84 * fade) + ')' : '')
    style.setProperty('--start-ink-halo', fade ? String(fade) : '')
    root.toggleAttribute('data-start-faded', fade > 0)
  }

  return {
    getValues: () => values,
    getStrength: () => strength,
    subscribe: subscribe(controls),
    subscribeStrength: subscribe(optics),
    dispose() {
      window.clearTimeout(timer)
      window.clearTimeout(restore)
      document.documentElement.removeAttribute('data-start-adjusting')
    },
    activate(material: StartMaterial, colorTheme: StartColorTheme) {
      active = material
      original = colorTheme === 'original'
      paint()
    },
    change(next: MaterialPreferences) {
      if (values.liquid.refraction !== next.liquid.refraction) {
        timer ??= window.setTimeout(flushOptics, 90)
      }
      // Existing hover transitions otherwise trail the thumb by up to 420ms.
      window.clearTimeout(restore)
      document.documentElement.toggleAttribute('data-start-adjusting', true)
      values = next
      dirty = true
      paint()
      controls.forEach(update => update())
    },
    commit() {
      if (!dirty) return
      dirty = false
      flushOptics()
      restore = window.setTimeout(() => document.documentElement.removeAttribute('data-start-adjusting'), 80)
      return values
    },
  }
}
