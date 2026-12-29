import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { ArticleIcon } from '@phosphor-icons/react/dist/csr/Article'
import { BookOpenIcon } from '@phosphor-icons/react/dist/csr/BookOpen'
import type { Navigation } from '../../app/shell/Shell'
import { follow, navigate } from '../../app/routes/navigation'
import { guidePath, overviewPath } from '../../app/routes/paths'
import { copy, type Locale } from '../../i18n/preferences'
import { NavItem, NavSeparator, NavSectionHeader } from '../../ui/navigation/SidebarNavigation'
import { ScrollArea } from '../../ui/components/ScrollArea'
import { Breadcrumb } from '../../ui/navigation/Breadcrumb'
import { LoadingState } from '../../ui/feedback/Loading'
import { EmptyState, ErrorState } from '../../ui/feedback/States'
import { Button } from '../../ui/actions/Actions'
import { products, published, resolveArticle, returnPath } from './registry'
import { Markdown } from './Markdown'
import styles from './Guide.module.scss'

const pages = import.meta.glob<string>('./content/*/*/*.md', { query: '?raw', import: 'default' })
type Article = (typeof published)[number]
function Directory({
  article,
  locale,
  close,
  compact,
  expand,
}: { article?: Article; locale: Locale } & Parameters<Navigation>[0]) {
  const zh = locale === 'zh'
  const [closed, set] = useState<string[]>([])
  const back = returnPath(history.state?.source, article?.product)
  useEffect(() => {
    set(ids => ids.filter(id => id !== article?.product))
  }, [article])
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
        <NavItem label={zh ? '使用指南' : 'User guide'} icon={BookOpenIcon} onClick={expand} />
      ) : (
        <>
          <h2 className={styles.title}>{zh ? '使用指南' : 'User guide'}</h2>
          {products.map(p => {
            const list = published.filter(a => a.product === p.id)
            if (!list.length) return null
            const expanded = !closed.includes(p.id),
              id = 'guide-' + p.id
            return (
              <section key={p.id}>
                <NavSectionHeader
                  title={p[locale]}
                  disclosure={{
                    expanded,
                    controls: id,
                    onChange: () => set(expanded ? [...closed, p.id] : closed.filter(x => x !== p.id)),
                  }}
                />
                <div className={styles.entries} id={id} hidden={!expanded}>
                  {list.map(a => (
                    <NavItem
                      key={a.id}
                      icon={ArticleIcon}
                      label={a[locale]}
                      current={article === a}
                      href={a.href}
                      onClick={e => follow(e, close)}
                    />
                  ))}
                </div>
              </section>
            )
          })}
        </>
      )}
    </>
  )
}

type Language = { locale: Locale; changeLocale: (next: Locale) => void }
function Reader({ locale, changeLocale, article }: Language & { article: Article }) {
  const zh = locale === 'zh',
    title = zh ? '使用指南' : 'User guide'
  const file = './content/' + locale + '/' + article.id + '.md'
  const [content, show] = useState<string>()
  const [retry, again] = useState(0)
  const viewport = useRef<HTMLDivElement>(null)
  const product = products.find(p => p.id === article.product)!
  const index = published.indexOf(article)
  const hash = location.hash
  useEffect(() => {
    let current = true
    void pages[file]()
      .then(s => {
        if (current) show(s)
      })
      .catch(() => {
        if (current) show('')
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
        <div className={styles.heading}>
          <Breadcrumb
            label={title}
            items={[
              { id: 'guide', label: title, href: guidePath },
              { id: product.id, label: product[locale] },
            ]}
            onNavigate={(_, href) => navigate(href)}
          />
          <Button size="sm" variant="ghost" onClick={() => changeLocale(zh ? 'en' : 'zh')}>
            {zh ? 'English' : '简体中文'}
          </Button>
        </div>
        <h1>{article[locale]}</h1>
        {content === undefined ? (
          <LoadingState label={zh ? '正在加载' : 'Loading'} />
        ) : content ? (
          <Markdown text={content} />
        ) : (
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
        )}
        <nav className={styles.pager} aria-label={zh ? '文章导航' : 'Article navigation'}>
          {[published[index - 1], published[index + 1]].map(
            (a, i) =>
              a && (
                <a key={a.id} data-next={!!i} href={a.href} onClick={e => follow(e)}>
                  <span>{i ? (zh ? '下一篇' : 'Next') : zh ? '上一篇' : 'Previous'}</span>
                  {a[locale]}
                </a>
              ),
          )}
        </nav>
      </article>
    </ScrollArea>
  )
}

export default function Guide({
  locale,
  changeLocale,
  page,
}: Language & { page: (nav: Navigation, content: ReactNode) => ReactNode }) {
  const article = resolveArticle(location.pathname)
  return page(
    options => <Directory {...options} locale={locale} article={article} />,
    <main className={styles.main} data-workspace-design="" data-surface="canvas">
      {article ? (
        <Reader key={article.id + locale} changeLocale={changeLocale} locale={locale} article={article} />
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
