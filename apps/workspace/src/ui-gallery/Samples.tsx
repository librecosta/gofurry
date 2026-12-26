import { useState } from 'react'
import { Menu } from '@base-ui/react/menu'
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
import { AccountTrigger, Avatar } from '../ui/components/Identity'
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

function SampleAccount({ name, avatar }: { name: string; avatar?: string }) {
  return (
    <Menu.Root>
      <AccountTrigger label={name} name={name} avatar={avatar} />
      <Menu.Portal>
        <Menu.Positioner className="positioner" sideOffset={8} align="end">
          <Menu.Popup className="popup" aria-label={name}>
            <Menu.Item className="item">
              <Avatar src={avatar} />
              <bdi>{name}</bdi>
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

export function Identity({ locale }: { locale: Locale }) {
  return (
    <>
      <Group title="Avatar">
        <div className={styles.row}>
          <Avatar src={symbol} />
          <Avatar />
          <Avatar src="data:image/png,invalid" />
        </div>
      </Group>
      <Group title="AccountTrigger">
        <div className={styles.row}>
          <SampleAccount name="River" avatar={symbol} />
          <SampleAccount
            name={
              locale === 'zh' ? '海边与山野的插画素材收藏工作室' : 'Coastal landscape illustration studio'
            }
          />
        </div>
      </Group>
    </>
  )
}

export function Navigation({ preferences }: { preferences: Settings }) {
  const { locale } = preferences
  const text = copy[locale]
  const [selected, setSelected] = useState(text.overview)
  const items = [
    text.overview,
    text.gallery,
    locale === 'zh'
      ? '较长的中文目录名称与图像参考资料'
      : 'A very long navigation item for the photo library',
  ]
  const links = (
    <nav>
      {items.map((item, i) => (
        <NavigationItem
          key={item}
          href="#navigation"
          selected={item === selected}
          onClick={event => {
            event.preventDefault()
            setSelected(item)
          }}
          icon={[<SquaresFourIcon />, <ImagesSquareIcon />, <FolderIcon />][i]}
        >
          {item}
        </NavigationItem>
      ))}
    </nav>
  )
  return (
    <>
      <Group title="Header">
        <Header preferences={preferences} navigation={() => links} account={<SampleAccount name="River" />} />
      </Group>
      <Group title="NavigationItem · Sidebar">
        <div className={styles.navSample}>
          {links}
          <Sidebar>{links}</Sidebar>
        </div>
      </Group>
    </>
  )
}

export function SampleShell({ gallery, preferences }: { gallery: boolean; preferences: Settings }) {
  const text = copy[preferences.locale]
  return (
    <Shell
      preferences={preferences}
      account={<SampleAccount name="River" avatar={symbol} />}
      navigation={() =>
        gallery ? (
          <>
            <NavigationItem href="?sample=overview" icon={<ArrowLeftIcon />}>
              {text.back}
            </NavigationItem>
            <Divider />
            <NavigationItem href="?sample=gallery" icon={<ImagesSquareIcon />} selected>
              {text.gallery}
            </NavigationItem>
          </>
        ) : (
          <>
            <NavigationItem href="?sample=overview" icon={<SquaresFourIcon />} selected>
              {text.overview}
            </NavigationItem>
            <NavigationItem href="?sample=gallery" icon={<ImagesSquareIcon />}>
              {text.gallery}
            </NavigationItem>
          </>
        )
      }
    >
      {gallery ? (
        <main>
          <PageHeader>{text.gallery}</PageHeader>
        </main>
      ) : (
        <Overview locale={preferences.locale} />
      )}
    </Shell>
  )
}

export function Layout({ preferences }: { preferences: Settings }) {
  const { locale, theme } = preferences
  const text = copy[locale]
  const [gallery, setGallery] = useState(false)
  const [narrow, setNarrow] = useState(false)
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
        title="Workspace Shell"
        width={narrow ? '390' : '100%'}
        src={'?sample=' + (gallery ? 'gallery' : 'overview')}
      />
    </Group>
  )
}
