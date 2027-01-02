import { getRequest } from '@tanstack/react-start/server'
import { readBudget } from '../catalog/read-budgets'
import { createServerFn } from '@tanstack/react-start'
import { redirectToPreferredLanguage } from '../preferences'
import { notFound, redirect, type ParsedLocation } from '@tanstack/react-router'
import { Publisher, type Official, type Copy } from '@gofurry/account/notifications'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import { ButtonLink } from './ui/actions'
import { readCatalogAPI } from '../catalog/read-api.server'
import { publicOrigin } from '../catalog/public-origin.server'
import { webConfig } from '../web-config.server'
import { pageTitle, websiteMetadata } from '../catalog/metadata'
import { localizedPath, type Locale } from '../locale-path'
import styles from './publications.module.scss'

type Post = {
  kind: string
  slug: string
  languages: Locale[]
  published_at: string
  updated_at: string
  priority: string
  category: string
  tags: string[]
  cover: string
  alt: string
  texts: Partial<Record<Locale, Copy & { seo_title: string; seo_description: string }>>
}
type Result = { items: Post[]; publisher: Official; more: boolean }
const read = createServerFn({ method: 'GET' })
  .validator((input: { slug: string; page: number }) => {
    if (
      typeof input.slug !== 'string' ||
      input.slug.length > 80 ||
      !/^[a-z0-9-]*$/.test(input.slug) ||
      !Number.isInteger(input.page) ||
      input.page < 1 ||
      input.page > 100000
    )
      throw Error('Invalid publication')
    return input
  })
  .handler(async ({ data }) => {
    const url = new URL('/api/v1/announcements', webConfig().api_origin)
    url.searchParams.set('slug', data.slug)
    url.searchParams.set('page', String(data.page))
    const r = await readCatalogAPI(url, AbortSignal.any([getRequest().signal, AbortSignal.timeout(readBudget.catalog)]))
    if (!r.ok) throw Error('Unable to load publications')
    return { origin: publicOrigin(), ...((await r.json()) as Result) }
  })

export async function loadPublication(
  locale: Locale,
  language: string | undefined,
  slug: string,
  article: boolean,
  page: number,
  signal: AbortSignal,
  location?: ParsedLocation,
) {
  if (
    (language && language !== 'en' && language !== 'zh') ||
    (slug && (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 80)) ||
    !Number.isInteger(page) ||
    page < 1 ||
    page > 100000
  )
    throw notFound()
  const path = (article ? '/articles' : '/announcements') + (slug ? '/' + slug : '')
  if (language === 'en') throw redirect({ href: path + (page > 1 ? '?page=' + page : ''), statusCode: 301 })
  const result = await read({ data: { slug, page }, signal })
  const post = slug ? result.items[0] : undefined
  if (
    (slug && (!post || post.kind !== (article ? 'article' : 'announcement'))) ||
    (page > 1 && !result.items.length)
  )
    throw notFound()
  if (post && location) redirectToPreferredLanguage(location, post.languages)
  if (post && !post.texts[locale])
    throw redirect({ href: localizedPath(path, post.languages[0]!), statusCode: 302 })
  return { ...result, locale, page, path, detail: !!slug }
}
type Page = Awaited<ReturnType<typeof loadPublication>>
const label = (locale: Locale) => (locale === 'zh' ? '官方公告' : 'Announcements')
export function publicationHead(data?: Page) {
  if (!data) return {}
  const { locale, origin, detail, path, page } = data
  const post = detail ? data.items[0] : undefined
  const copy = post?.texts[locale]
  return websiteMetadata({
    locale,
    url: new URL(localizedPath(path, locale) + (page > 1 ? '?page=' + page : ''), origin).href,
    languages: post?.languages,
    title: pageTitle(copy?.seo_title || copy?.title || label(locale)),
    description:
      copy?.seo_description ||
      copy?.summary ||
      copy?.title ||
      (locale === 'zh'
        ? 'GoFurry 的产品更新与服务公告。'
        : 'Product updates and service announcements from GoFurry.'),
    cover: post?.cover,
    coverAlt: post?.alt,
    keywords: ['GoFurry', ...(post?.tags ?? [])],
  })
}
export function Publications({ data }: { data: Page }) {
  const { locale, detail, page, items, publisher, more } = data
  const zh = locale === 'zh'
  const path = localizedPath('/announcements', locale)
  return (
    <section className={styles.page}>
      {!detail && <h1>{label(locale)}</h1>}
      {!items.length && <p>{zh ? '暂无公告' : 'No announcements yet'}</p>}
      {items.map(p => {
        const lang = p.texts[locale] ? locale : p.languages[0]!
        const copy = p.texts[lang]!
        const cover = p.cover && <img src={p.cover} alt={p.alt} loading="lazy" />
        const meta = (
          <div className={styles.line}>
            {detail && <Publisher publisher={publisher} locale={locale} />}
            <time dateTime={p.published_at}>{p.published_at.slice(0, 10)}</time>
            {detail && p.updated_at !== p.published_at && (
              <span>
                {zh ? '更新于 ' : 'Updated '}
                {p.updated_at.slice(0, 10)}
              </span>
            )}
            {p.priority !== 'normal' && (
              <b>{p.priority === 'urgent' ? (zh ? '紧急' : 'Urgent') : zh ? '重要' : 'Important'}</b>
            )}
            {p.category}
            {detail && p.tags?.map(t => <span key={t}>#{t}</span>)}
          </div>
        )
        return detail ? (
          <article lang={lang} key={p.slug}>
            <header className={styles.heading}>
              <h1>{copy.title}</h1>
              <ButtonLink variant="ghost" size="compact" href={path}>
                <ArrowLeftIcon size={16} aria-hidden />
                {label(locale)}
              </ButtonLink>
            </header>
            {meta}
            {cover}
            <div className={styles.body} dangerouslySetInnerHTML={{ __html: copy.html! }} />
          </article>
        ) : (
          <a
            key={p.slug}
            lang={lang}
            className={styles.row}
            href={localizedPath('/announcements/' + p.slug, lang)}
          >
            <div>
              {meta}
              <h2>{copy.title}</h2>
              {copy.summary && <p>{copy.summary}</p>}
            </div>
            {cover}
          </a>
        )
      })}
      <div className={styles.line}>
        {page > 1 && <a href={path + '?page=' + (page - 1)}>{zh ? '上一页' : 'Previous'}</a>}
        {more && <a href={path + '?page=' + (page + 1)}>{zh ? '下一页' : 'Next'}</a>}
      </div>
    </section>
  )
}
