import { useLayoutEffect, useRef, useState } from 'react'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { AccountMenu, Preferences } from '../app/shell/menus'
import { Tooltip } from '../ui/components/Tooltip'
import { GalleryRail } from '../features/gallery/GalleryRail'
import { galleryText } from '../features/gallery/folders/gallery-text'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { SquaresFourIcon } from '@phosphor-icons/react/dist/csr/SquaresFour'
import { Header, Sidebar, Shell } from '../app/shell/Shell'
import { Overview } from '../features/overview/Overview'
import { copy, type Locale, type usePreferences } from '../i18n/preferences'
import { Button, IconButton } from '../ui/components/Button'
import { NavigationItem, Divider, PageHeader } from '../ui/components/Layout'
import { Avatar } from '../ui/components/Identity'
import symbol from '../assets/symbol.svg'
import { Group } from './Foundations'
import styles from './Gallery.module.scss'

type Settings = ReturnType<typeof usePreferences>

export function Actions({ locale }: { locale: Locale }) {
  const zh = locale === 'zh'
  const [count, setCount] = useState(0)
  const run = () => setCount(value => value + 1)
  const variants = ['primary', 'secondary', 'ghost', 'danger'] as const
  const sizes = ['small', 'default', 'large'] as const
  const sizeLabels = zh
    ? { small: '小号', default: '默认', large: '大号' }
    : { small: 'Small', default: 'Default', large: 'Large' }
  const labels = zh ? ['主要', '次要', '轻量', '危险'] : ['Primary', 'Secondary', 'Ghost', 'Danger']
  return (
    <>
      <Group title="Button">
        <div className={styles.row}>
          {variants.map((variant, i) => (
            <Button key={variant} variant={variant} onClick={run}>
              {labels[i]}
            </Button>
          ))}
        </div>
        <div className={styles.row}>
          {sizes.map(size => (
            <Button key={size} size={size} onClick={run}>
              <PlusIcon />
              {sizeLabels[size]}
            </Button>
          ))}
          <Button disabled>{zh ? '不可用' : 'Disabled'}</Button>
          <Button loading>{zh ? '加载中' : 'Loading'}</Button>
        </div>
      </Group>
      <Group title="IconButton">
        <div className={styles.row}>
          {variants.map((variant, i) => (
            <IconButton key={variant} variant={variant} aria-label={labels[i]} onClick={run}>
              {variant === 'danger' ? <TrashIcon /> : <PlusIcon />}
            </IconButton>
          ))}
        </div>
        <div className={styles.row}>
          {sizes.map(size => (
            <IconButton
              key={size}
              variant="secondary"
              size={size}
              aria-label={sizeLabels[size]}
              onClick={run}
            >
              <PlusIcon />
            </IconButton>
          ))}
          <IconButton disabled aria-label={zh ? '不可用' : 'Disabled'}>
            <PlusIcon />
          </IconButton>
          <IconButton loading aria-label={zh ? '加载中' : 'Loading'}>
            <PlusIcon />
          </IconButton>
        </div>
      </Group>
      <output className={styles.result}>
        {zh ? '触发次数' : 'Activations'} · {count}
      </output>
    </>
  )
}

function SampleAccount({ preferences, long = false }: { preferences: Settings; long?: boolean }) {
  const longName =
    preferences.locale === 'zh' ? '海边与山野的插画素材收藏工作室' : 'Coastal landscape illustration studio'
  return (
    <AccountMenu
      preferences={preferences}
      name={long ? longName : 'River'}
      uid={100001}
      avatar={long ? undefined : { small: symbol, medium: symbol, large: symbol }}
      href="#identity"
      onLogout={() => {}}
    />
  )
}

export function Identity({ preferences }: { preferences: Settings }) {
  return (
    <>
      <Group title="Avatar">
        <div className={styles.row}>
          <Avatar src={symbol} />
          <Avatar />
          <Avatar src="data:image/png,invalid" />
        </div>
      </Group>
      <Group title="AccountMenu">
        <div data-workspace-design="" className={styles.row}>
          <SampleAccount preferences={preferences} />
          <SampleAccount preferences={preferences} long />
        </div>
      </Group>
    </>
  )
}

export function PreferenceSamples({ preferences }: { preferences: Settings }) {
  return (
    <Group title="Preferences">
      <div data-workspace-design="" className={styles.row}>
        <Preferences {...preferences} />
        <SampleAccount preferences={preferences} />
      </div>
    </Group>
  )
}

export function Feedback({ locale }: { locale: Locale }) {
  const text = copy[locale]
  return (
    <Group title="Tooltip">
      <div className={styles.row}>
        <Tooltip label={text.close}>
          <IconButton aria-label={text.close}>
            <XIcon />
          </IconButton>
        </Tooltip>
        <NavigationItem compact href="#layout" icon={<SquaresFourIcon />} selected>
          {text.overview}
        </NavigationItem>
        <NavigationItem compact href="#navigation" icon={<ImagesSquareIcon />}>
          {text.gallery}
        </NavigationItem>
      </div>
    </Group>
  )
}

export function Navigation({ preferences }: { preferences: Settings }) {
  const { locale } = preferences
  const text = copy[locale]
  const [selected, setSelected] = useState(0)
  const items = [
    text.overview,
    text.gallery,
    locale === 'zh'
      ? '较长的中文目录名称与图像参考资料'
      : 'A very long navigation item for the photo library',
  ]
  function links(compact: boolean, close?: () => void, scrollable = false) {
    const labels =
      scrollable && !compact
        ? [
            ...items,
            ...Array.from({ length: 10 }, (_, i) => (locale === 'zh' ? '示例 ' : 'Sample ') + (i + 1)),
          ]
        : items
    return (
      <nav>
        {labels.map((item, i) => (
          <NavigationItem
            key={item}
            compact={compact}
            href="#navigation"
            selected={i === selected}
            onClick={event => {
              event.preventDefault()
              setSelected(i)
              close?.()
            }}
            icon={i === 0 ? <SquaresFourIcon /> : i === 1 ? <ImagesSquareIcon /> : <FolderIcon />}
          >
            {item}
          </NavigationItem>
        ))}
      </nav>
    )
  }
  return (
    <>
      <Group title="Header">
        <Header preferences={preferences} />
        <Header
          preferences={preferences}
          navigation={({ compact, close }) => links(compact, close)}
          account={<SampleAccount preferences={preferences} long />}
        />
      </Group>
      <Group title="NavigationItem · Sidebar">
        <div className={styles.navSample}>
          {links(false)}
          {links(true)}
          <Sidebar preferences={preferences} navigation={({ compact }) => links(compact, undefined, true)} />
        </div>
      </Group>
    </>
  )
}

export function SampleShell({ gallery, preferences }: { gallery: boolean; preferences: Settings }) {
  const { locale } = preferences
  const text = copy[locale]
  return (
    <Shell
      preferences={preferences}
      account={<SampleAccount preferences={preferences} />}
      navigation={({ compact, expand }) =>
        gallery ? (
          <>
            <NavigationItem compact={compact} href="?legacy=1&sample=overview" icon={<ArrowLeftIcon />}>
              {text.back}
            </NavigationItem>
            <Divider />
            {compact ? (
              <GalleryRail
                locale={locale}
                inFolder={false}
                all={{ href: '?legacy=1&sample=gallery' }}
                expand={expand}
              />
            ) : (
              <nav>
                <NavigationItem href="?legacy=1&sample=gallery" icon={<ImagesSquareIcon />} selected>
                  {galleryText[locale].all}
                </NavigationItem>
                <NavigationItem href="?legacy=1&sample=gallery" icon={<FolderIcon />}>
                  {galleryText[locale].root}
                </NavigationItem>
              </nav>
            )}
          </>
        ) : (
          <nav>
            <NavigationItem
              compact={compact}
              href="?legacy=1&sample=overview"
              icon={<SquaresFourIcon />}
              selected
            >
              {text.overview}
            </NavigationItem>
            <NavigationItem compact={compact} href="?legacy=1&sample=gallery" icon={<ImagesSquareIcon />}>
              {text.gallery}
            </NavigationItem>
          </nav>
        )
      }
    >
      {gallery ? (
        <main data-legacy-content="">
          <PageHeader>{text.gallery}</PageHeader>
        </main>
      ) : (
        <Overview
          locale={locale}
          scrollBehavior={preferences.scrollBehavior}
          galleryHref="?legacy=1&sample=gallery"
        />
      )}
    </Shell>
  )
}

export function Layout({ preferences }: { preferences: Settings }) {
  const { locale, theme } = preferences
  const text = copy[locale]
  const frame = useRef<HTMLIFrameElement>(null)
  const [gallery, setGallery] = useState(false)
  const [narrow, setNarrow] = useState(false)
  const sample = gallery ? 'gallery' : 'overview'
  // Links in the frame also navigate. Do not reload a page the user already reached.
  useLayoutEffect(() => {
    const node = frame.current!
    const search = '?legacy=1&sample=' + sample
    if (node.contentDocument?.location.search !== search) node.src = search
  }, [sample, locale, theme])
  return (
    <Group title="Workspace Shell · PageHeader · Divider">
      <div className={styles.row}>
        <Button
          aria-pressed={!gallery}
          variant={gallery ? 'secondary' : 'primary'}
          onClick={() => setGallery(false)}
        >
          {text.overview}
        </Button>
        <Button
          aria-pressed={gallery}
          variant={gallery ? 'primary' : 'secondary'}
          onClick={() => setGallery(true)}
        >
          {text.gallery}
        </Button>
        <Button aria-pressed={narrow} onClick={() => setNarrow(!narrow)}>
          {narrow ? (locale === 'zh' ? '自适应' : 'Auto width') : '390 px'}
        </Button>
      </div>
      <iframe
        className={styles.frame}
        key={locale + theme}
        title={gallery ? text.gallery : text.overview}
        width={narrow ? '390' : '100%'}
        ref={frame}
        onLoad={event => {
          const current = new URLSearchParams(event.currentTarget.contentDocument?.location.search).get(
            'sample',
          )
          if (current) setGallery(current === 'gallery')
        }}
      />
    </Group>
  )
}
