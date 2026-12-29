import {
  albumID,
  albumsPath,
  galleryPath,
  guidePath,
  isGuide,
  overviewPath,
  sharesPath,
  trashPath,
} from '../../app/routes/paths.ts'

export const products = [
  { id: 'workspace', root: true, home: overviewPath, intro: 'introduction' },
  {
    id: 'gallery',
    root: false,
    zh: '私人图库',
    en: 'Private Gallery',
    home: galleryPath,
    intro: 'introduction',
  },
] as const

type Product = (typeof products)[number]['id']
function article(product: Product, slug: string, zh: string, en: string) {
  const id = product + '/' + slug
  return { id, product, slug, zh, en, href: guidePath + id + '/' }
}

export const articles = [
  article('workspace', 'introduction', '认识工作台', 'Introduction to Workspace'),
  article('gallery', 'introduction', '认识私人图库', 'Introduction to Private Gallery'),
]

export function resolveArticle(path: string) {
  if (!isGuide(path)) return
  const [category, slug] = path.slice(guidePath.length).split('/')
  const product = products.find(p => p.id === (category || 'workspace'))
  return articles.find(a => a.product === product?.id && a.slug === (slug || product?.intro))
}
export function returnPath(source: unknown, product?: Product) {
  const fallback = products.find(x => x.id === product)?.home ?? overviewPath
  if (typeof source !== 'string') return fallback
  const [path] = source.split('?')
  if (path === overviewPath || path === trashPath) return overviewPath
  if (path !== galleryPath && path !== albumsPath && path !== sharesPath && !albumID(path)) return fallback
  return source
}
// Only registered article links and simple local anchors are live.
export function guideLink(value: string) {
  const [path, hash, ...rest] = value.split('#')
  if (rest.length || (hash !== undefined && !/^[a-z][a-z0-9-]*$/.test(hash))) return
  if (path ? resolveArticle(path) : hash) return value
}
