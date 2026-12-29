import type { Locale } from '../../../i18n/preferences'
import { Select } from '../../../ui/fields/Select'
import type { Privacy } from './privacy'

export function PrivacyField({
  locale,
  value,
  onChange,
  clean = false,
  hideLabel = false,
}: {
  locale: Locale
  value: Privacy
  onChange: (mode: Privacy) => void
  clean?: boolean
  hideLabel?: boolean
}) {
  const zh = locale === 'zh'
  return (
    <Select
      label={clean ? (zh ? '清理范围' : 'Remove') : zh ? '上传元数据' : 'Upload metadata'}
      hideLabel={hideLabel}
      value={value}
      onValueChange={v => onChange(v as Privacy)}
      options={[
        ...(!clean ? [{ value: 'keep', label: zh ? '保留原始信息' : 'Keep original information' }] : []),
        { value: 'location', label: zh ? '移除位置信息' : 'Remove location' },
        { value: 'clear', label: zh ? '清除全部元数据' : 'Clear all metadata' },
      ]}
    />
  )
}
