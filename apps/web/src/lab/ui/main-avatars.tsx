import { useEffect, useState } from 'react'
import { DownloadSimpleIcon } from '@phosphor-icons/react/dist/ssr/DownloadSimple'
import type { Locale } from '../../locale-path'
import { Button } from '../../main/ui/actions'
import { SegmentedControl } from '../../main/ui/choices'
import { Avatar, type AvatarImages } from '../../main/ui/avatar/avatar'
import { AvatarEditor } from '../../main/ui/avatar/editor'
import { editorText, errors } from '../../main/ui/avatar/copy'
import { variants, type AvatarFiles } from '../../main/ui/avatar/image'
import grey from '../../main/ui/avatar/grey.svg?no-inline'
import amber from '../../main/ui/avatar/amber.svg?no-inline'
import arctic from '../../main/ui/avatar/arctic.svg?no-inline'
import { Specimen } from './main-specimen'
import styles from './main-avatars.module.scss'

const wolves = [
  { src: grey, en: 'Grey Wolf', zh: '银灰狼' },
  { src: amber, en: 'Amber Wolf', zh: '暖橙狼' },
  { src: arctic, en: 'Arctic Wolf', zh: '北极白狼' },
]
const shapes = ['square', 'soft-square', 'circle'] as const
const copy = {
  en: {
    title: 'Avatars', intro: 'Compare the three wolves, then try a square crop with your own image.',
    wolves: 'Default wolves', sizes: 'Shapes & sizes', editor: 'Avatar editor', download: 'Download',
    note: 'Everything stays in this browser. Only the square image is exported.',
    output: 'WebP output', pass: 'Within limit', fail: 'Over limit', generate: 'Create WebP files',
    sample: 'Use sample', clear: 'Clear results', states: ['No image', 'Custom', 'Transparent', 'Load failed'],
    input: 'Input & export messages',
  },
  zh: {
    title: '头像', intro: '比较三款默认狼形象，用自己的图片试试正方形裁剪。',
    wolves: '默认狼形象', sizes: '形状与尺寸', editor: '头像编辑器', download: '下载',
    note: '图片只在当前浏览器中处理。导出保留完整正方形。',
    output: 'WebP 导出结果', pass: '符合限制', fail: '超过限制', generate: '生成 WebP',
    sample: '使用示例图', clear: '清除结果', states: ['无头像', '自定义', '透明背景', '加载失败'],
    input: '输入与导出提示',
  },
}

function Wolves({ locale }: { locale: Locale }) {
  return <div className={styles.wolves}>
    {wolves.map((wolf, index) => <article key={wolf.src}>
      <h3><span>{'ABC'[index]}</span>{wolf[locale]}</h3>
      <div className={styles.portrait}>
        <Avatar avatar={null} size={256} shape="soft-square" fallback={wolf.src} alt={wolf[locale]} />
      </div>
      <div className={styles.examples}>
        {shapes.map((shape, i) => {
          const n = [32, 64, 112][i]
          return <div key={shape}>
            <Avatar avatar={null} size={n} shape={shape} fallback={wolf.src} />
            <span>{n} px</span>
          </div>
        })}
      </div>
    </article>)}
  </div>
}

// A wide, local illustration for testing both fit modes without a file picker.
async function landscape() {
  const img = new Image()
  img.src = amber
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = 1600
  canvas.height = 1000
  const g = canvas.getContext('2d')!
  g.fillStyle = '#bddcdb'
  g.fillRect(0, 0, 1600, 1000)
  g.fillStyle = '#fff5ce'
  g.beginPath()
  g.arc(1170, 238, 155, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#7baead'
  g.fill(new Path2D('M0 430L240 205L660 600L960 530L1400 330L1600 455V1000H0Z'))
  g.fillStyle = '#467a80'
  g.fill(new Path2D('M0 523Q400 475 870 762L1600 485V1000H0Z'))
  g.fillStyle = '#265562'
  g.fill(new Path2D('M0 792L130 715L860 863Q1310 655 1600 640V1000H0Z'))
  g.drawImage(img, 300, 0, 1000, 1000)
  return new Promise<Blob | null>(resolve => canvas.toBlob(resolve))
}

function images(src: string): AvatarImages { return { small: src, medium: src, large: src } }

function Matrix({ locale, sample }: { locale: Locale; sample?: Blob }) {
  const [src, setSrc] = useState('')
  const [shape, setShape] = useState<typeof shapes[number]>('circle')
  useEffect(() => {
    if (!sample) return
    const url = URL.createObjectURL(sample)
    setSrc(url)
    return () => URL.revokeObjectURL(url)
  }, [sample])
  const samples = [null, src ? images(src) : null, images(arctic), images('data:image/webp,invalid')]
  return <>
    <div className={styles.row}>
      <h3>{copy[locale].sizes}</h3>
      <SegmentedControl label={copy[locale].sizes} value={shape} onChange={setShape}
        choices={shapes.map((value, i) => ({ value, label: editorText[locale].shapes[i] }))} />
    </div>
    <div className={styles.matrix}>
      {[24, 32, 40, 48, 64, 96, 112, 128, 256].map(n => <div key={n}>
        <Avatar size={n} shape={shape} avatar={null} /><span>{n} px</span>
      </div>)}
    </div>
    <div className={styles.states}>
      {samples.map((avatar, i) => <div key={i}>
        <Avatar size={64} shape={shape} avatar={avatar} /><span>{copy[locale].states[i]}</span>
      </div>)}
    </div>
  </>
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
    {resources && <div className={styles.files}>
      {variants.map(([key, n, max]) => <div key={key}>
        <img alt={key + '.webp'} src={resources[key]} width={Math.min(n, 256)} />
        <strong>{n} × {n}</strong>
        <span>{(files[key].size / 1024).toFixed(2)} / {max} KiB</span>
        <span>{files[key].size <= max * 1024 ? t.pass : t.fail}</span>
        <a download={key + '.webp'} href={resources[key]}><DownloadSimpleIcon aria-hidden="true" />{t.download} {key}.webp</a>
      </div>)}
    </div>}
  </div>
}

export function Avatars() {
  const [locale, setLocale] = useState<Locale>('en')
  const [sample, setSample] = useState<Blob | null>()
  const [example, setExample] = useState(true)
  const [files, setFiles] = useState<AvatarFiles>()
  const t = copy[locale]
  useEffect(() => {
    let disposed = false
    landscape().catch(() => null).then(blob => { if (!disposed) setSample(blob) })
    return () => { disposed = true }
  }, [])

  return <Specimen id="avatars" title={t.title} description={t.intro}
    sources={[['Avatar', 'main/ui/avatar/avatar.tsx'], ['Editor', 'main/ui/avatar/editor.tsx'], ['WebP', 'main/ui/avatar/image.ts']]}
    usage={'<Avatar avatar={profile.avatar} size={40} shape="circle" />\n<AvatarEditor locale={locale} submitLabel={label} onComplete={onFiles} onCancel={cancel} />'}>
    <div className={styles.gallery} lang={locale}>
      <nav className={styles.row}>
        <div className={styles.links}>
          <a href="#wolves">{t.wolves}</a><a href="#editor">{t.editor}</a><a href="#sizes">{t.sizes}</a>
        </div>
        <SegmentedControl label="Language" choices={[{ value: 'en', label: 'English' }, { value: 'zh', label: '简体中文' }]}
          value={locale} onChange={setLocale} />
      </nav>
      <section id="wolves"><Wolves locale={locale} /></section>
      <section id="editor">
        <div className={styles.row}>
          <h3>{t.editor}</h3>
          {sample && !example && !files && <Button size="compact" variant="secondary" onClick={() => setExample(true)}>{t.sample}</Button>}
        </div>
        <p>{t.note}</p>
        {files ? <Outputs files={files} locale={locale} clear={() => { setExample(false); setFiles(undefined) }} /> :
          sample === undefined ? <p role="status">{editorText[locale].loading}</p> :
          <AvatarEditor key={example ? 'sample' : 'empty'} initialFile={example ? sample ?? undefined : undefined}
            locale={locale} submitLabel={t.generate} onComplete={setFiles} onCancel={() => setExample(false)} />}
        <details><summary>{t.input}</summary>
          <ul>{Object.values(errors[locale]).map(message => <li key={message}>{message}</li>)}</ul>
        </details>
      </section>
      <section id="sizes"><Matrix locale={locale} sample={sample ?? undefined} /></section>
    </div>
  </Specimen>
}
