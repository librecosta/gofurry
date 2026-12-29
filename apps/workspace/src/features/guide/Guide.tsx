import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { FileTextIcon } from '@phosphor-icons/react/dist/csr/FileText'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { FolderOpenIcon } from '@phosphor-icons/react/dist/csr/FolderOpen'
import { Tree, type TreeNode } from '../../ui/navigation/Tree'
import { BookOpenIcon } from '@phosphor-icons/react/dist/csr/BookOpen'
import type { Navigation } from '../../app/shell/Shell'
import { follow, navigate } from '../../app/routes/navigation'
import { overviewPath } from '../../app/routes/paths'
import { copy, type Locale } from '../../i18n/preferences'
import { NavItem, NavSeparator } from '../../ui/navigation/SidebarNavigation'
import { ScrollArea } from '../../ui/components/ScrollArea'
import { Breadcrumb } from '../../ui/navigation/Breadcrumb'
import { localizedPath } from '@gofurry/browser/locale-path'
import { Divider } from '../../ui/components/Divider'
import { SecondaryLink } from '../../ui/actions/Actions'
import { products, articles, guideTitle, introduction, type Article } from './registry'
import { returnPath } from './links'
import { Markdown } from './Markdown'
import styles from './Guide.module.scss'

const pages = import.meta.glob<string>('./content/*/*/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
})
function Directory({
  article,
  locale,
  close,
  compact,
  expand,
}: { article: Article; locale: Locale } & Parameters<Navigation>[0]) {
  const zh = locale === 'zh'
  const label = guideTitle[locale]
  const [back, setBack] = useState(() => returnPath(null, article.product))
  useLayoutEffect(() => {
    setBack(returnPath(history.state?.source, article.product))
  }, [article])
  const [expanded, setExpanded] = useState(
    () => new Set<string>(products.filter(p => !p.root).map(p => p.id)),
  )
  const items = products.flatMap<TreeNode>(product => {
    const children = articles
      .filter(a => a.product === product.id)
      .map(a => ({
        id: a.id,
        label: a[locale],
        icon: FileTextIcon,
        href: localizedPath(a.href, locale),
      }))
    if (product.root) return children
    return [{ id: product.id, label: product[locale], icon: FolderIcon, openIcon: FolderOpenIcon, children }]
  })
  useLayoutEffect(() => {
    const parent = products.find(p => !p.root && p.id === article.product)
    if (parent) setExpanded(prev => (prev.has(parent.id) ? prev : new Set(prev).add(parent.id)))
  }, [article])
  function activate(id: string) {
    const doc = articles.find(a => a.id === id)
    if (doc) {
      close?.()
      navigate(localizedPath(doc.href, locale))
    } else {
      const next = new Set(expanded)
      if (!next.delete(id)) next.add(id)
      setExpanded(next)
    }
  }
  return (
    <>
      <NavItem
        label={back === overviewPath ? copy[locale].back : zh ? '返回私人图库' : 'Back to private gallery'}
        href={back}
        icon={ArrowLeftIcon}
        onClick={e => follow(e, close)}
      />
      <NavSeparator />
      {compact ? (
        <NavItem label={label} icon={BookOpenIcon} onClick={expand} />
      ) : (
        <section>
          <h2 className={styles.title}>{label}</h2>
          <Tree
            embedded
            label={label}
            items={items}
            current={article.id}
            expanded={expanded}
            onExpandedChange={setExpanded}
            onActivate={activate}
          />
        </section>
      )}
    </>
  )
}

function Reader({ locale, article }: { locale: Locale; article: Article }) {
  const zh = locale === 'zh'
  const title = guideTitle[locale]
  const content = pages['./content/' + locale + '/' + article.id + '.md']
  if (!content?.trim()) throw new Error('Missing guide content for ' + article.id)
  const viewport = useRef<HTMLDivElement>(null)
  const product = products.find(p => p.id === article.product)!
  const index = articles.indexOf(article)
  const date = new Intl.DateTimeFormat(zh ? 'zh-CN' : 'en-US', {
    year: 'numeric',
    month: zh ? 'long' : 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(article.updatedAt))
  const hash = typeof location === 'undefined' ? '' : location.hash
  useLayoutEffect(() => {
    const area = viewport.current
    if (!area) return
    area.scrollTop = 0
    const target = document.getElementById(hash.slice(1))
    if (target && area.contains(target)) target.scrollIntoView({ block: 'start' })
  }, [article, hash])
  return (
    <ScrollArea className={styles.scroll} label={article[locale]} ref={viewport}>
      <article className={styles.reader}>
        <div className={styles.info}>
          <Breadcrumb
            label={title}
            items={[
              { id: 'guide', label: title, href: introduction('workspace', locale) },
              ...(!product.root ? [{ id: product.id, label: product[locale] }] : []),
            ]}
            onNavigate={(_, href) => navigate(href)}
          />
          <time dateTime={article.updatedAt}>
            {zh ? '更新于 ' : 'Updated '}
            {date}
          </time>
        </div>
        <div className={styles.column}>
          <h1 className={styles.heading}>{article[locale]}</h1>
          <div className={styles.markdown}>
            <Markdown text={content} />
          </div>
          <Divider decorative />
          <nav className={styles.pager} aria-label={zh ? '文章导航' : 'Article navigation'}>
            {[articles[index - 1], articles[index + 1]].map(
              (a, i) =>
                a && (
                  <div key={a.id} data-next={!!i}>
                    <span>{i ? (zh ? '下一篇' : 'Next') : zh ? '上一篇' : 'Previous'}</span>
                    <SecondaryLink href={localizedPath(a.href, locale)} onClick={e => follow(e)}>
                      {a[locale]}
                    </SecondaryLink>
                  </div>
                ),
            )}
          </nav>
        </div>
      </article>
    </ScrollArea>
  )
}

export default function Guide({
  article,
  locale,
  page,
}: {
  article: Article
  locale: Locale
  page: (nav: Navigation, content: ReactNode) => ReactNode
}) {
  return page(
    options => <Directory {...options} locale={locale} article={article} />,
    <main className={styles.main} data-workspace-design="" data-surface="canvas">
      <Reader key={article.id + locale} locale={locale} article={article} />
    </main>,
  )
}
