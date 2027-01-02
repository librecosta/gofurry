import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { DownloadSimpleIcon } from '@phosphor-icons/react/dist/ssr/DownloadSimple'
import type { Locale } from '../../locale-path'
import { Button, Link } from '../../main/ui/actions'
import { SegmentedControl } from '../../main/ui/choices'
import { ColorPicker } from '../../main/ui/color-picker'
import { Avatar, type AvatarImages } from '../../account/avatar'
import { AvatarEditor } from '../../main/ui/avatar/editor'
import { variants, type AvatarFiles } from '../../main/ui/avatar/image'
import { sampleImage, type Sample } from './avatar-samples'
import { Specimen } from './main-specimen'
import styles from './main-avatars.module.scss'

const shapes = ['square', 'soft-square', 'circle'] as const
const sizes = [24, 32, 40, 48, 64, 96, 128]
const examples: Sample[] = ['landscape', 'portrait', 'square', 'transparent']
const copy = {
  en: {
    title: 'Avatars', intro: 'Amber Wolf is the default avatar for GoFurry.',
    defaults: 'Amber Wolf', shapes: ['Square', 'Soft square', 'Circle'],
    editor: 'Avatar editor', choose: 'Choose image', samples: ['Landscape', 'Portrait', 'Square', 'Transparent'],
    picker: 'Color picker', colors: ['Default', 'Custom'],
    output: 'WebP output', download: 'Download', clear: 'Clear results',
    states: ['Default', 'Custom', 'Load failed'],
  },
  zh: {
    title: '头像', intro: 'GoFurry 默认使用暖橙狼头像。',
    defaults: '暖橙狼', shapes: ['方形', '柔方形', '圆形'],
    editor: '头像编辑器', choose: '选择图片', samples: ['横图', '竖图', '正方形', '透明图'],
    picker: '颜色选择器', colors: ['默认', '自定义'],
    output: 'WebP 导出结果', download: '下载', clear: '清除结果',
    states: ['默认头像', '自定义头像', '加载失败'],
  },
}

function images(src: string): AvatarImages { return { small: src, medium: src, large: src } }

function Matrix({ locale }: { locale: Locale }) {
  const [sample, setSample] = useState<AvatarImages | null>(null)
  useEffect(() => {
    let disposed = false
    let url: string | undefined
    sampleImage('square').then(blob => {
      if (disposed || !blob) return
      url = URL.createObjectURL(blob)
      setSample(images(url))
    })
    return () => {
      disposed = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [])
  const t = copy[locale]
  return <section id="amber">
    <h3>{t.defaults}</h3>
    <div className={styles.matrix}>
      {shapes.map((shape, i) => <div key={shape} className={styles.line}>
        <span>{t.shapes[i]}</span>
        {sizes.map(size => <div key={size}>
          <Avatar size={size} shape={shape} avatar={null} />
          <span>{size} px</span>
        </div>)}
      </div>)}
    </div>
    <div className={styles.trio}>
      {[null, sample, images('data:image/webp,invalid')].map((avatar, i) =>
        <div key={i}>
          <Avatar avatar={avatar} size={64} shape="circle" alt={t.states[i]} />
          <span>{t.states[i]}</span>
        </div>)}
    </div>
  </section>
}

function Outputs({ files, locale, clear }: { files: AvatarFiles; locale: Locale; clear: () => void }) {
  const [resources, setResources] = useState<AvatarImages>()
  const t = copy[locale]
  useEffect(() => {
    const urls = { small: URL.createObjectURL(files.small), medium: URL.createObjectURL(files.medium), large: URL.createObjectURL(files.large) }
    setResources(urls)
    return () => Object.values(urls).forEach(url => URL.revokeObjectURL(url))
  }, [files])
  return <div className={styles.results}>
    <div className={styles.row}>
      <h3 role="status">{t.output}</h3>
      <Button variant="secondary" onClick={clear}>{t.clear}</Button>
    </div>
    {resources && <div className={styles.trio}>{shapes.map(shape =>
      <Avatar key={shape} size={64} shape={shape} avatar={resources} />)}</div>}
    {resources && <div className={styles.files}>
      {variants.map(([key, n, max]) => <div key={key}>
        <img alt={key + '.webp'} src={resources[key]} width={Math.min(n, 256)} />
        <strong>{n} × {n}</strong>
        <span>{(files[key].size / 1024).toFixed(2)} / {max} KiB</span>
        <a download={key + '.webp'} href={resources[key]}><DownloadSimpleIcon aria-hidden="true" />{t.download} {key}.webp</a>
      </div>)}
    </div>}
  </div>
}

function Colors({ locale }: { locale: Locale }) {
  const [colors, setColors] = useState(['#E48B47', '#275561'])
  return <section id="color-picker">
    <h3>{copy[locale].picker}</h3>
    <div className={styles.actions}>
      {colors.map((value, i) => <ColorPicker key={i} locale={locale} value={value}
        onChange={hex => setColors(previous => previous.map((c, j) => i === j ? hex : c))}
        trigger={<Button variant="secondary" icon={<span className={styles.chip} style={{ backgroundColor: value }} />}>
          {copy[locale].colors[i]}
        </Button>} />)}
    </div>
  </section>
}

function Demo({ locale }: { locale: Locale }) {
  const t = copy[locale]
  const input = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [file, setFile] = useState<Blob | null>(null)
  const [files, setFiles] = useState<AvatarFiles>()
  const request = useRef(0)
  function choose(event: MouseEvent<HTMLButtonElement>, sample?: Sample) {
    trigger.current = event.currentTarget
    const id = ++request.current
    if (sample) sampleImage(sample).then(blob => { if (id === request.current) setFile(blob) })
    else input.current?.click()
  }

  return <section id="editor">
    <h3>{t.editor}</h3>
    <input type="file" accept="image/jpeg,image/png,image/webp" ref={input} hidden onChange={event => {
      const next = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      if (next) setFile(next)
    }} />
    <div className={styles.actions}>
      <Button onClick={event => choose(event)}>{t.choose}</Button>
      {examples.map((sample, i) =>
        <Button key={sample} variant="secondary" onClick={event => choose(event, sample)}>{t.samples[i]}</Button>)}
    </div>
    <AvatarEditor locale={locale} file={file} finalFocus={trigger} onClose={() => setFile(null)} onSave={setFiles} />
    {files && <Outputs files={files} locale={locale} clear={() => setFiles(undefined)} />}
  </section>
}

export function Avatars() {
  const [locale, setLocale] = useState<Locale>('en')
  const t = copy[locale]
  return <Specimen id="avatars" title={t.title} description={t.intro}
    sources={[['Avatar', 'account/avatar.tsx'], ['Editor', 'main/ui/avatar/editor.tsx'], ['Color picker', 'main/ui/color-picker.tsx']]}
    usage={'<Avatar avatar={profile.avatar} size={40} shape="circle" />\n<AvatarEditor locale={locale} file={file} onSave={save} onClose={() => setFile(null)} />'}>
    <div className={styles.gallery} lang={locale}>
      <nav className={styles.row}>
        <div className={styles.links}>
          <Link variant="footer" href="#amber">{t.defaults}</Link>
          <Link variant="footer" href="#editor">{t.editor}</Link>
          <Link variant="footer" href="#color-picker">{t.picker}</Link>
        </div>
        <SegmentedControl label="Language" choices={[{ value: 'en', label: 'English' }, { value: 'zh', label: '简体中文' }]}
          value={locale} onChange={setLocale} />
      </nav>
      <Demo locale={locale} />
      <Matrix locale={locale} />
      <Colors locale={locale} />
    </div>
  </Specimen>
}
