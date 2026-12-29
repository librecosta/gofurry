import { useState } from 'react'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { Button } from '../ui/actions/Actions'
import { TextField } from '../ui/fields/TextField'
import { SearchField, type SearchFieldProps } from '../ui/fields/SearchField'
import styles from './FieldSamples.module.scss'

function SearchExample({ zh, variant, size }: Pick<SearchFieldProps, 'variant' | 'size'> & { zh: boolean }) {
  const [value, change] = useState('')
  return (
    <SearchField
      label={variant + ' ' + size}
      hideLabel
      value={value}
      onValueChange={change}
      variant={variant}
      size={size}
      placeholder={zh ? '风景' : 'Coasts'}
      clearLabel={zh ? '清除搜索' : 'Clear search'}
    />
  )
}

export function FieldSizes({ zh, search = false }: { zh: boolean; search?: boolean }) {
  return (
    <section className={styles.sizes}>
      <div className={styles.row}>
        <span />
        <strong>Filled</strong>
        <strong>Outline</strong>
      </div>
      {(['sm', 'md', 'lg', 'xl'] as const).map(size => (
        <div key={size} className={styles.row}>
          <span>{size.toUpperCase()}</span>
          {(['filled', 'outline'] as const).map(variant =>
            search ? (
              <SearchExample key={variant} variant={variant} size={size} zh={zh} />
            ) : (
              <TextField
                key={variant}
                variant={variant}
                size={size}
                label={variant + ' ' + size}
                hideLabel
                defaultValue={zh ? '自然风景' : 'Landscapes'}
                leading={<FolderIcon />}
              />
            ),
          )}
          <Button size={size}>{search ? (zh ? '搜索' : 'Search') : zh ? '保存' : 'Save'}</Button>
        </div>
      ))}
    </section>
  )
}
