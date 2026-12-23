import { useLayoutEffect, useSyncExternalStore } from 'react'
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { useStartPreferences } from './preferences'
import { useStartMessages } from './messages'
import { defaultMaterialPreferences } from './start-materials'
import { StartSlider } from './ui/range'
import { StartIconButton } from './ui/controls'
import { StartTooltip } from './ui/overlays'
import { useLiquidSupport } from './ui/start-material'
import styles from './settings.module.scss'

export function MaterialControls() {
  const { startMaterial: kind, materials, commitMaterials } = useStartPreferences()
  const values = useSyncExternalStore(materials.subscribe, materials.getValues)
  const supported = useLiquidSupport(kind === 'liquid')
  const m = useStartMessages().material
  useLayoutEffect(() => {
    window.addEventListener('blur', commitMaterials)
    return () => {
      window.removeEventListener('blur', commitMaterials)
      commitMaterials()
    }
  }, [commitMaterials])

  if (kind === 'solid') return null
  const current = values[kind]
  const modified = Object.values(current).some(value => value !== 50)
  const slider = (field: 'transparency' | 'blur' | 'refraction', value: number) =>
    <StartSlider label={m[field]} min={0} max={100} step={5} value={value} onCommit={commitMaterials}
      onChange={next => materials.change({ ...values, [kind]: { ...current, [field]: next } })} />

  return <div className={styles.sliders}>
    {slider('transparency', current.transparency)}
    {kind === 'frosted' && slider('blur', values.frosted.blur)}
    {kind === 'liquid' && supported && slider('refraction', values.liquid.refraction)}
    <StartTooltip trigger={<StartIconButton tone="header" className={styles.reset} aria-label={m.reset}
      disabled={!modified} onClick={() => {
        materials.change({ ...values, [kind]: defaultMaterialPreferences[kind] })
        commitMaterials()
      }}><ArrowCounterClockwiseIcon size={16} aria-hidden="true" /></StartIconButton>}>{m.reset}</StartTooltip>
  </div>
}
