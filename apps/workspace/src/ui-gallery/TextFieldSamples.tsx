import { useEffect, useId, useRef, useState } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { ImageIcon } from '@phosphor-icons/react/dist/csr/Image'
import { LinkIcon } from '@phosphor-icons/react/dist/csr/Link'
import { CopyIcon } from '@phosphor-icons/react/dist/csr/Copy'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { Button } from '../ui/actions/Actions'
import { ActionRow } from '../ui/actions/ActionRow'
import { Card } from '../ui/components/Card'
import { TextField } from '../ui/fields/TextField'
import layout from './Containers.module.scss'
import overlay from './Behaviors.module.scss'
import styles from './TextFieldSamples.module.scss'

type Sample = { zh: boolean }
const source = 'https://example.org/photos/hokkaido'
const surfaces = ['Canvas', 'Subtle', 'Surface', 'Elevated']

function FocusPair({ zh }: Sample) {
  const [surface, setSurface] = useState('Canvas')
  const [folder, setFolder] = useState('冬季旅行 · Hokkaido')
  const [image, setImage] = useState('Winter landscape')
  const [url, setUrl] = useState(source)
  const [author, setAuthor] = useState('')
  const [note, setNote] = useState('')
  const [auto, setAuto] = useState({ side: '', count: 0 })
  return (
    <>
      <div className={layout.inline}>
        <h1>TextField</h1>
        <ActionRow>
          {surfaces.map(name => (
            <Button
              key={name}
              variant="ghost"
              size="sm"
              aria-pressed={surface === name}
              onClick={() => setSurface(name)}
            >
              {name}
            </Button>
          ))}
        </ActionRow>
      </div>
      <p className={styles.note}>
        {zh
          ? '两列内容同步。点击或按 Tab 切换字段，左侧圆点标出当前焦点。'
          : 'Both columns share values. Click or tab through fields. A dot marks the focused input.'}
      </p>
      <div className={styles.pair} data-surface={surface.toLowerCase()}>
        {['A', 'B'].map(side => {
          const active = auto.side === side
          return (
            <section
              key={side}
              className={side === 'B' ? styles.edge : undefined}
              aria-label={'Focus ' + side}
            >
              <div className={layout.inline}>
                <h2>{side === 'A' ? 'A · Background Only' : 'B · Background + Subtle Edge'}</h2>
                <Button variant="ghost" size="sm" onClick={() => setAuto({ side, count: auto.count + 1 })}>
                  {zh ? '自动聚焦' : 'Autofocus'}
                </Button>
              </div>
              <TextField
                key={active ? auto.count : 0}
                autoFocus={active}
                label={zh ? '文件夹名称' : 'Folder name'}
                value={folder}
                onChange={e => setFolder(e.target.value)}
                leading={<FolderIcon />}
              />
              <TextField
                label={zh ? '图片名称' : 'Image name'}
                value={image}
                onChange={e => setImage(e.target.value)}
                leading={<ImageIcon />}
              />
              <TextField
                label={zh ? '来源地址' : 'Source URL'}
                value={url}
                onChange={e => setUrl(e.target.value)}
                leading={<LinkIcon />}
              />
              <TextField
                label={zh ? '作者' : 'Author'}
                value={author}
                onChange={e => setAuthor(e.target.value)}
                placeholder={zh ? '输入作者姓名' : 'Enter a name'}
              />
              <TextField
                label={zh ? '备注标题' : 'Note title'}
                value={note}
                onChange={e => setNote(e.target.value)}
                placeholder={zh ? '添加标题' : 'Add a title'}
              />
              <div className={styles.static} inert>
                <TextField
                  label={zh ? '静态焦点样例' : 'Static focus sample'}
                  leading={<FolderIcon />}
                  value={folder}
                  onChange={() => {}}
                />
              </div>
            </section>
          )
        })}
      </div>
    </>
  )
}

function Sizes({ zh }: Sample) {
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
          {(['filled', 'outline'] as const).map(variant => (
            <TextField
              key={variant}
              variant={variant}
              size={size}
              label={variant + ' ' + size}
              hideLabel
              defaultValue={zh ? '自然风景' : 'Landscapes'}
              leading={<FolderIcon />}
            />
          ))}
          <Button size={size}>{zh ? '保存' : 'Save'}</Button>
        </div>
      ))}
    </section>
  )
}

function States({ zh }: Sample) {
  const address = useRef<HTMLInputElement>(null)
  const [feedback, setFeedback] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(source)
      setFeedback(zh ? '已复制示例地址' : 'Sample URL copied')
    } catch {
      address.current?.focus()
      address.current?.select()
      setFeedback(zh ? '地址已选中，请手动复制' : 'URL selected. Copy it manually.')
    }
  }
  return (
    <section className={styles.grid}>
      <TextField
        label={zh ? '只读地址' : 'Read-only URL'}
        ref={address}
        defaultValue={source}
        readOnly
        action={{ icon: <CopyIcon />, label: zh ? '复制地址' : 'Copy URL', onClick: copy }}
        description={feedback || (zh ? '可选择并复制' : 'Select and copy the value')}
      />
      <TextField
        label={zh ? '禁用 · 空白' : 'Disabled · empty'}
        disabled
        placeholder={zh ? '暂无作者' : 'No author'}
      />
      <TextField
        label={zh ? '禁用 · 已填写' : 'Disabled · populated'}
        variant="outline"
        disabled
        leading={<ImageIcon />}
        defaultValue="IMG_0428.jpg"
        action={{ icon: <XIcon />, label: zh ? '清除文件名' : 'Clear file name', onClick: () => {} }}
      />
      <TextField
        label={zh ? '文件夹名称' : 'Folder name'}
        defaultValue="Hokkaido"
        description={zh ? '输入名称' : 'Enter a name'}
        error={zh ? '当前目录中已存在同名文件夹。' : 'This folder name is already in use.'}
      />
      <TextField
        label={zh ? '来源地址' : 'Source URL'}
        variant="outline"
        defaultValue="example."
        error={zh ? '请输入有效的来源地址。' : 'Enter a valid source URL.'}
      />
      <TextField
        label={zh ? '文件名称' : 'File name'}
        defaultValue="北海道冬季旅行摄影集_Winter_landscape_2026_final-edition.webp"
        trailing={<ImageIcon />}
        description={zh ? '请保留扩展名。' : 'Keep the extension.'}
        keepDescription
        error={zh ? '名称长度不能超过当前限制。' : 'The name exceeds the length limit.'}
      />
      <TextField label={zh ? '网站' : 'Website'} leading="https://" defaultValue="example.org" />
      <TextField
        label={zh ? '图片宽度' : 'Image width'}
        trailing="px"
        defaultValue="2048"
        inputMode="numeric"
      />
      <TextField
        label={zh ? '原始文件名' : 'Original file name'}
        readOnly
        variant="outline"
        defaultValue="冬季旅行 · Hokkaido_001.webp"
      />
    </section>
  )
}

function Elevated({ zh }: Sample) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <Dialog.Root>
      <Dialog.Trigger render={<Button variant="outline" />}>
        {zh ? '打开浮层' : 'Open overlay'}
      </Dialog.Trigger>
      <Dialog.Portal data-workspace-design="">
        <Dialog.Backdrop className={overlay.backdrop} />
        <Dialog.Popup data-surface="elevated" className={overlay.dialog} initialFocus={input}>
          <Dialog.Title className={styles.title}>{zh ? '图片信息' : 'Image details'}</Dialog.Title>
          <Dialog.Description>
            {zh ? '本地示例，关闭后不保存。' : 'Local sample. Edits are discarded on close.'}
          </Dialog.Description>
          <TextField ref={input} label={zh ? '图片名称' : 'Image name'} defaultValue="Winter landscape" />
          <footer>
            <Dialog.Close render={<Button />}>{zh ? '关闭' : 'Close'}</Dialog.Close>
          </footer>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function LocalForm({ zh }: Sample) {
  const rule = useId()
  const field = useRef<HTMLInputElement>(null)
  const timer = useRef<number>(undefined)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState<'idle' | 'busy' | 'saved'>('idle')
  const required = zh ? '文件夹名称不能为空。' : 'Enter a folder name.'
  useEffect(() => () => window.clearTimeout(timer.current), [])
  function update(value: string) {
    window.clearTimeout(timer.current)
    setStatus('idle')
    setName(value)
    setError('')
  }
  return (
    <form
      className={styles.form}
      noValidate
      onReset={() => update('')}
      onSubmit={e => {
        e.preventDefault()
        if (status === 'busy') return
        if (!name.trim()) {
          setError(required)
          field.current?.focus()
          return
        }
        setStatus('busy')
        timer.current = window.setTimeout(() => {
          if (name.trim() === 'Winter') {
            setError(zh ? '当前目录中已存在同名文件夹。' : 'This folder name is already in use.')
            setStatus('idle')
            field.current?.focus()
          } else setStatus('saved')
        }, 500)
      }}
    >
      <p id={rule}>
        {zh
          ? '仅在本地校验。输入 Winter 并保存可模拟重名。'
          : 'Local validation only. Save “Winter” to simulate a duplicate name.'}
      </p>
      <TextField
        ref={field}
        label={zh ? '文件夹名称（必填）' : 'Folder name (required)'}
        name="folder"
        required
        maxLength={48}
        value={name}
        onChange={e => update(e.target.value)}
        onBlur={() => {
          if (!name.trim()) setError(required)
        }}
        error={error}
        description={zh ? '示例最多 48 个字符。' : 'Up to 48 characters in this example.'}
        aria-describedby={rule}
        keepDescription
        action={{
          label: zh ? '清除名称' : 'Clear name',
          icon: <XIcon />,
          disabled: !name,
          onClick: () => {
            update('')
            field.current?.focus()
          },
        }}
      />
      <TextField
        label={zh ? '作者' : 'Author'}
        name="author"
        autoComplete="name"
        defaultValue="Faolan Grey"
      />
      <TextField label={zh ? '资源标识' : 'Resource ID'} name="resource" readOnly defaultValue="IMG-0428" />
      <ActionRow>
        <Button type="reset" variant="ghost">
          {zh ? '取消' : 'Cancel'}
        </Button>
        <Button type="submit" variant="primary" loading={status === 'busy'}>
          {zh ? '保存' : 'Save'}
        </Button>
        <output>{status === 'saved' && (zh ? '本地校验通过' : 'Local validation passed')}</output>
      </ActionRow>
    </form>
  )
}

export function TextFieldSamples({ zh }: Sample) {
  return (
    <article className={layout.page}>
      <FocusPair zh={zh} />
      <h2>{zh ? '类型与尺寸' : 'Variants and sizes'}</h2>
      <Sizes zh={zh} />
      <h2>{zh ? '状态与组合' : 'States and composition'}</h2>
      <States zh={zh} />
      <h2>{zh ? '卡片与浮层' : 'Cards and overlays'}</h2>
      <div className={styles.grid}>
        {(['subtle', 'surface', 'outline'] as const).map(variant => (
          <Card key={variant} variant={variant}>
            <TextField
              label={variant[0].toUpperCase() + variant.slice(1)}
              defaultValue="冬季旅行 · Hokkaido"
              leading={<FolderIcon />}
            />
          </Card>
        ))}
      </div>
      <div className={styles.portal}>
        <Elevated zh={zh} />
      </div>
      <h2>{zh ? '本地表单' : 'Local form'}</h2>
      <LocalForm zh={zh} />
    </article>
  )
}
