import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { FileTextIcon } from '@phosphor-icons/react/dist/csr/FileText'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { FolderOpenIcon } from '@phosphor-icons/react/dist/csr/FolderOpen'
import { Tree, type TreeNode } from '../../ui/navigation/Tree'
import { BookOpenIcon } from '@phosphor-icons/react/dist/csr/BookOpen'
import type { Navigation } from '../../app/shell/Shell'
import { follow, navigate } from '../../app/routes/navigation'
import { guidePath, overviewPath } from '../../app/routes/paths'
import { copy, type Locale } from '../../i18n/preferences'
import { NavItem, NavSeparator } from '../../ui/navigation/SidebarNavigation'
import { ScrollArea } from '../../ui/components/ScrollArea'
import { Breadcrumb } from '../../ui/navigation/Breadcrumb'
import { LoadingState } from '../../ui/feedback/Loading'
import { EmptyState, ErrorState } from '../../ui/feedback/States'
import { Button } from '../../ui/actions/Actions'
import { products, articles, resolveArticle, returnPath } from './registry'
import { Markdown } from './Markdown'
import styles from './Guide.module.scss'

const pages = import.meta.glob<string>('./content/*/*/*.md', { query: '?raw', import: 'default' })
type Article = (typeof articles)[number]
function Directory({
  article,
  locale,
  close,
  compact,
  expand,
}: { article?: Article; locale: Locale } & Parameters<Navigation>[0]) {
  const zh = locale === 'zh'
  const label = zh ? '使用指南' : 'Guide'
  const back = returnPath(history.state?.source, article?.product)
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
        href: a.href,
      }))
    if (product.root) return children
    return [{ id: product.id, label: product[locale], icon: FolderIcon, openIcon: FolderOpenIcon, children }]
  })
  useLayoutEffect(() => {
    const parent = products.find(p => !p.root && p.id === article?.product)
    if (parent) setExpanded(prev => (prev.has(parent.id) ? prev : new Set(prev).add(parent.id)))
  }, [article])
  function activate(id: string) {
    const doc = articles.find(a => a.id === id)
    if (doc) {
      close?.()
      navigate(doc.href)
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
            current={article?.id}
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
  const zh = locale === 'zh',
    title = zh ? '使用指南' : 'Guide'
  const file = './content/' + locale + '/' + article.id + '.md'
  const [content, show] = useState<string | null>()
  const [retry, again] = useState(0)
  const viewport = useRef<HTMLDivElement>(null)
  const product = products.find(p => p.id === article.product)!
  const index = articles.indexOf(article)
  const hash = location.hash
  useEffect(() => {
    let current = true
    void pages[file]()
      .then(s => {
        if (current) show(s)
      })
      .catch(() => {
        if (current) show(null)
      })
    return () => {
      current = false
    }
  }, [file, retry])
  useLayoutEffect(() => {
    const area = viewport.current
    if (!area) return
    area.scrollTop = 0
    const target = document.getElementById(hash.slice(1))
    if (target && area.contains(target)) target.scrollIntoView({ block: 'start' })
  }, [content, hash])
  return (
    <ScrollArea className={styles.scroll} label={article[locale]} ref={viewport}>
      <article className={styles.article}>
        <Breadcrumb
          label={title}
          items={[
            { id: 'guide', label: title, href: guidePath },
            ...(!product.root ? [{ id: product.id, label: product[locale] }] : []),
          ]}
          onNavigate={(_, href) => navigate(href)}
        />
        <h1>{article[locale]}</h1>
        {content === undefined ? (
          <LoadingState label={zh ? '正在加载' : 'Loading'} />
        ) : content === null ? (
          <ErrorState
            title={zh ? '无法加载文章' : 'Could not load article'}
            actions={
              <Button
                onClick={() => {
                  show(undefined)
                  again(n => n + 1)
                }}
              >
                {zh ? '重试' : 'Retry'}
              </Button>
            }
          />
        ) : content.trim() ? (
          <>
            <Markdown text={content} />
            <nav className={styles.pager} aria-label={zh ? '文章导航' : 'Article navigation'}>
              {[articles[index - 1], articles[index + 1]].map(
                (a, i) =>
                  a && (
                    <a key={a.id} data-next={!!i} href={a.href} onClick={e => follow(e)}>
                      <span>{i ? (zh ? '下一篇' : 'Next') : zh ? '上一篇' : 'Previous'}</span>
                      {a[locale]}
                    </a>
                  ),
              )}
            </nav>
          </>
        ) : null}
      </article>
    </ScrollArea>
  )
}

export default function Guide({
  locale,
  page,
}: {
  locale: Locale
  page: (nav: Navigation, content: ReactNode) => ReactNode
}) {
  const article = resolveArticle(location.pathname)
  return page(
    options => <Directory {...options} locale={locale} article={article} />,
    <main className={styles.main} data-workspace-design="" data-surface="canvas">
      {article ? (
        <Reader key={article.id + locale} locale={locale} article={article} />
      ) : (
        <EmptyState
          heading="h1"
          title={locale === 'zh' ? '找不到这篇文章' : 'Article not found'}
          actions={
            <a href={guidePath} onClick={e => follow(e)}>
              {locale === 'zh' ? '返回使用指南' : 'Back to user guide'}
            </a>
          }
        />
      )}
    </main>,
  )
}
