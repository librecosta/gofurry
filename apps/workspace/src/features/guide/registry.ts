import { localeForPath, localizedPath, type Locale } from '@gofurry/browser/locale-path'

export const guidePath = '/workspace/guide/'
export const guideTitle = { en: 'User Guide', zh: '使用指南' }

export const products = [
  { id: 'workspace', root: true, intro: 'introduction' },
  {
    id: 'gallery',
    root: false,
    zh: '私人图库',
    en: 'Private Gallery',
    intro: 'introduction',
  },
] as const

type Product = (typeof products)[number]['id']
function article(
  product: Product,
  slug: string,
  title: Record<Locale, string>,
  description: Record<Locale, string>,
  updatedAt: string,
) {
  const id = product + '/' + slug
  return { id, product, slug, ...title, description, updatedAt, href: guidePath + id + '/' }
}

export const articles = [
  article(
    'workspace',
    'introduction',
    { zh: '认识工作台', en: 'Introduction to Workspace' },
    {
      zh: '了解 GoFurry 工作台的主要功能，包括私人图库、分享管理、回收站、存储空间和隐私设置。',
      en: 'Explore GoFurry Workspace, including Private Gallery, share management, trash, storage usage, and privacy.',
    },
    '2026-12-30',
  ),
  article(
    'gallery',
    'introduction',
    { zh: '认识私人图库', en: 'Introduction to Private Gallery' },
    {
      zh: '了解如何在 GoFurry 私人图库中上传、浏览、整理和分享图片，以及使用文件夹、相册和标签管理收藏。',
      en: 'Learn how to upload, browse, organize, and share images in GoFurry Private Gallery using folders, albums, and tags.',
    },
    '2026-12-30',
  ),
]
export type Article = (typeof articles)[number]

export function introduction(product: Product, locale: Locale) {
  const slug = products.find(p => p.id === product)!.intro
  return localizedPath(articles.find(a => a.product === product && a.slug === slug)!.href, locale)
}

export function resolveArticle(path: string) {
  const locale = localeForPath(path)
  return articles.find(a => localizedPath(a.href, locale) === path)
}

export function guideRedirect(path: string) {
  const locale = localeForPath(path)
  const normalized = localizedPath(path.endsWith('/') ? path : path + '/', locale)
  if (normalized === localizedPath(guidePath, locale)) return introduction('workspace', locale)
  if (normalized !== path && resolveArticle(normalized)) return normalized
}
