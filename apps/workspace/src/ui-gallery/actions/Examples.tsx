import { useEffect, useRef, useState } from 'react'
import { Menu, MenuItem } from '../../ui/floating/Menu'
import { UploadSimpleIcon } from '@phosphor-icons/react/dist/csr/UploadSimple'
import { FunnelSimpleIcon } from '@phosphor-icons/react/dist/csr/FunnelSimple'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { CheckSquareIcon } from '@phosphor-icons/react/dist/csr/CheckSquare'
import { Button, IconButton } from '../../ui/actions/Actions'
import styles from './Samples.module.scss'

type Props = { zh: boolean }

function Toggles({ zh }: Props) {
  const [active, setActive] = useState(false)
  const [selected, setSelected] = useState(true)
  return (
    <>
      <Button
        aria-pressed={active}
        variant="ghost"
        onClick={() => setActive(!active)}
        icon={<CheckSquareIcon />}
      >
        {zh ? '选择图片' : 'Select images'}
      </Button>
      <IconButton
        aria-label={zh ? '筛选' : 'Filter'}
        aria-pressed={selected}
        onClick={() => setSelected(!selected)}
      >
        <FunnelSimpleIcon />
      </IconButton>
      <Menu
        label={zh ? '排序' : 'Sort'}
        trigger={
          <Button variant="outline" trailingIcon={<CaretDownIcon />}>
            {zh ? '排序' : 'Sort'}
          </Button>
        }
      >
        {(zh ? ['添加时间', '名称', '文件大小'] : ['Date added', 'Name', 'File size']).map(v => (
          <MenuItem key={v} label={v} />
        ))}
      </Menu>
    </>
  )
}

export function LiveActions({ zh }: Props) {
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState(false)
  const [result, setResult] = useState('')
  const [count, setCount] = useState(0)
  const save = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!busy) return
    const timer = window.setTimeout(() => {
      setResult(
        fail ? (zh ? '模拟失败，可重试' : 'Simulated failure. Try again.') : zh ? '已完成' : 'Complete',
      )
      setBusy(false)
    }, 1400)
    return () => clearTimeout(timer)
  }, [busy, fail, zh])
  return (
    <form
      className={styles.play}
      onSubmit={event => {
        event.preventDefault()
        setBusy(true)
        setResult('')
        setCount(n => n + 1)
      }}
      onReset={() => {
        setResult('')
        setCount(0)
        setFail(false)
        save.current?.focus()
      }}
    >
      <div className={styles.row}>
        <Button ref={save} type="submit" loading={busy} variant="primary">
          {zh ? '保存' : 'Save'}
        </Button>
        <Button type="submit" loading={busy} icon={<UploadSimpleIcon />}>
          {zh ? '上传（12）' : 'Upload (12)'}
        </Button>
        <Button type="submit" loading={busy} trailingIcon={<CaretDownIcon />} variant="outline">
          {zh ? '移动到' : 'Move to'}
        </Button>
        <IconButton type="submit" loading={busy} tone="danger" aria-label={zh ? '移除' : 'Remove'}>
          <TrashIcon />
        </IconButton>
        <Button disabled>{zh ? '不可用' : 'Unavailable'}</Button>
        <Button variant="ghost" disabled={busy} type="reset">
          {zh ? '重置' : 'Reset'}
        </Button>
      </div>
      <div className={styles.row}>
        <label>
          <input type="checkbox" checked={fail} disabled={busy} onChange={e => setFail(e.target.checked)} />
          {zh ? '模拟失败' : 'Simulate failure'}
        </label>
        <output>
          {zh ? '本地提交' : 'Local submissions'} · {count}　{busy ? (zh ? '加载中' : 'Loading') : result}
        </output>
      </div>
      <div className={styles.row}>
        <Toggles zh={zh} />
      </div>
    </form>
  )
}
