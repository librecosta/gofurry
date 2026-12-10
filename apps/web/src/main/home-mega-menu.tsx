import { useEffect, useRef, useState, type RefObject } from 'react'
import { Link } from '@tanstack/react-router'
import { Tabs } from '@base-ui/react/tabs'
import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowUpRight'
import { BookOpenIcon } from '@phosphor-icons/react/dist/ssr/BookOpen'
import { BrowsersIcon } from '@phosphor-icons/react/dist/ssr/Browsers'
import { CompassIcon } from '@phosphor-icons/react/dist/ssr/Compass'
import { GameControllerIcon } from '@phosphor-icons/react/dist/ssr/GameController'
import { GlobeIcon } from '@phosphor-icons/react/dist/ssr/Globe'
import { ListBulletsIcon } from '@phosphor-icons/react/dist/ssr/ListBullets'
import { SquaresFourIcon } from '@phosphor-icons/react/dist/ssr/SquaresFour'
import { StackIcon } from '@phosphor-icons/react/dist/ssr/Stack'
import { WrenchIcon } from '@phosphor-icons/react/dist/ssr/Wrench'
import { motion, useIsPresent } from 'motion/react'
import { CalendarDotsIcon } from '@phosphor-icons/react/dist/ssr/CalendarDots'
import { localizedPath, type Locale, type Region } from '../locale-path'
import { useMotionTiming } from '../motion'
import { tool4furryOrigins } from './destinations'
import { PageContainer } from './ui/page-container'
import styles from './home-mega-menu.module.scss'

const groups = [
  { id: 'sites', icon: GlobeIcon, label: { en: 'Sites', zh: '网站' }, links: [
    { path: '/sites', icon: CompassIcon, label: { en: 'Overview', zh: '网站概览' },
      description: { en: 'Discover communities and the furry web', zh: '探索兽圈社区与站点' } },
    { path: '/sites/directory', icon: ListBulletsIcon, label: { en: 'Site directory', zh: '网站目录' },
      description: { en: 'Browse websites by category and tag', zh: '按分类和标签浏览网站' } },
    { path: '/sites/yearbook', icon: BookOpenIcon, label: { en: 'Sites Yearbook', zh: '网站年鉴' },
      description: { en: 'Review annual listings and observations', zh: '回顾年度收录与观测' } },
  ] },
  { id: 'games', icon: GameControllerIcon, label: { en: 'Games', zh: '游戏' }, links: [
    { path: '/games', icon: CompassIcon, label: { en: 'Overview', zh: '游戏概览' },
      description: { en: 'Explore featured games and new releases', zh: '发现精选游戏与新作' } },
    { path: '/games/directory', icon: ListBulletsIcon, label: { en: 'Game directory', zh: '游戏目录' },
      description: { en: 'Find games by genre and platform', zh: '按类型和平台查找游戏' } },
    { path: '/games/collections', icon: StackIcon, label: { en: 'Collections', zh: '游戏合集' },
      description: { en: 'Browse curated groups of games', zh: '浏览编辑精选的游戏合集' } },
    { path: '/games/calendar', icon: CalendarDotsIcon, label: { en: 'Calendar', zh: '游戏日历' },
      description: { en: 'See game releases and upcoming events', zh: '查看发行安排及活动' } },
    { path: '/games/yearbook', icon: BookOpenIcon, label: { en: 'Games Yearbook', zh: '游戏年鉴' },
      description: { en: 'Review annual releases and listings', zh: '回顾年度发行与收录' } },
  ] },
  { id: 'products', icon: SquaresFourIcon, label: { en: 'Products', zh: '产品' }, links: [
    { path: '/start', icon: BrowsersIcon, label: { en: 'GoFurry Start', zh: 'GoFurry 起始页' },
      description: { en: 'Your personal starting page', zh: '你的个性化浏览器起始页' } },
    { path: tool4furryOrigins, icon: WrenchIcon,
      label: { en: 'Tool4Furry', zh: 'Tool4Furry' }, description: { en: 'Tools for the furry community', zh: '面向兽圈创作者的实用工具' } },
  ] },
] as const

export function HomeMegaMenu({ id, locale, region, panelRef, focusOnMount, onEnter, onLeave, onNavigate }: {
  id: string; locale: Locale; region: Region; panelRef: RefObject<HTMLDivElement | null>; focusOnMount: boolean
  onEnter: () => void; onLeave: () => void; onNavigate: () => void
}) {
  const [category, setCategory] = useState<string>('sites')
  const firstTab = useRef<HTMLButtonElement>(null)
  const present = useIsPresent()
  const transition = useMotionTiming(0.2, [0.2, 0, 0.3, 1])
  const label = locale === 'zh' ? 'GoFurry 生态导航' : 'GoFurry ecosystem'

  useEffect(() => {
    if (!focusOnMount) return
    const frame = requestAnimationFrame(() => firstTab.current?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(frame)
  }, [focusOnMount])

  return <motion.div id={id} ref={panelRef} className={styles.menu} inert={!present}
    initial={{ clipPath: 'inset(0 0 100% 0)', opacity: 0 }} animate={{ clipPath: 'inset(0 0 0% 0)', opacity: 1 }}
    exit={{ clipPath: 'inset(0 0 100% 0)', opacity: 0 }} transition={transition}
    onPointerEnter={event => { if (event.pointerType === 'mouse') onEnter() }}
    onPointerLeave={event => { if (event.pointerType === 'mouse') onLeave() }}>
    <PageContainer>
      <Tabs.Root orientation="vertical" value={category} onValueChange={setCategory} className={styles.columns}>
        <Tabs.List aria-label={label} activateOnFocus className={styles.categories}>
          {groups.map(({ id, label, icon: Icon }, index) => <Tabs.Tab key={id} value={id} className={styles.category}
            ref={index === 0 ? firstTab : undefined} onPointerEnter={event => { if (event.pointerType === 'mouse') setCategory(id) }}>
            <Icon size={16} aria-hidden="true" />{label[locale]}
          </Tabs.Tab>)}
        </Tabs.List>
        {groups.map(({ id, links }) => <Tabs.Panel key={id} value={id} className={styles.links}>
          {links.map(({ path, icon: Icon, label, description }) => {
            const href = typeof path === 'string' ? localizedPath(path, locale, region) : path[region]
            const content = <>
              <Icon size={18} aria-hidden="true" />
              <span><span className={styles.linkName}>{label[locale]}
                {typeof path !== 'string' && <ArrowUpRightIcon size={13} aria-hidden="true" />}
              </span><span className={styles.description}>{description[locale]}</span></span>
            </>
            return typeof path === 'string' && path !== '/start'
              ? <Link key={href} to={href} activeOptions={{ exact: path === '/games' || path === '/sites' }} onClick={onNavigate}>{content}</Link>
              : <a key={href} href={href} onClick={onNavigate}>{content}</a>
          })}
        </Tabs.Panel>)}
      </Tabs.Root>
    </PageContainer>
  </motion.div>
}
