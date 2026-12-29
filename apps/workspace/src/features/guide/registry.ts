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
  { id: 'workspace', zh: '工作台', en: 'Workspace', home: overviewPath, intro: 'introduction' },
  { id: 'gallery', zh: '私人图库', en: 'Private gallery', home: galleryPath, intro: 'introduction' },
] as const

type Product = (typeof products)[number]['id']
type State = 'published' | 'draft' | 'hidden'
function article(product: Product, slug: string, zh: string, en: string, status: State = 'draft') {
  const id = product + '/' + slug
  return { id, product, slug, zh, en, status, href: guidePath + id + '/' }
}

// Array order defines the directory and reading order in both languages.
export const articles = [
  article('workspace', 'introduction', '认识工作台', 'Introduction to Workspace', 'published'),
  article('workspace', 'settings', '工作台设置', 'Workspace settings'),
  article('workspace', 'storage', '存储空间与会员权益', 'Storage and membership'),
  article('workspace', 'shares', '分享管理', 'Shared links'),
  article('workspace', 'trash', '回收站', 'Trash'),
  article('gallery', 'introduction', '认识私人图库', 'Introduction to Private Gallery', 'published'),
  article('gallery', 'uploads', '上传与管理图片', 'Uploading and managing images'),
  article('gallery', 'albums', '文件夹与相册', 'Folders and Albums', 'published'),
  article('gallery', 'search', '搜索、筛选与标签', 'Search, filters and tags'),
  article('gallery', 'shortcuts', '批量操作与快捷键', 'Batch actions and shortcuts'),
  article('gallery', 'formats', '图片格式与兼容性', 'Image formats and compatibility'),
  article('gallery', 'versions', '原图、预览图与缩略图', 'Originals, Previews and Thumbnails', 'published'),
  article('gallery', 'exif', 'EXIF 与图片元数据', 'EXIF and image metadata'),
  article('gallery', 'duplicates', '图片去重与容量计算', 'Duplicate images and storage'),
  article('gallery', 'retention', '优先保留与超额清理', 'Protection and storage limits'),
  article('gallery', 'shares', '创建与管理分享', 'Creating and managing shares'),
  article('gallery', 'restrictions', '内容分级与资源限制', 'Ratings and restrictions'),
]
export const published = articles.filter(a => a.status === 'published')
export function resolveArticle(path: string) {
  if (!isGuide(path)) return
  const [category, slug] = path.slice(guidePath.length).split('/')
  const product = products.find(p => p.id === (category || 'workspace'))
  return published.find(a => a.product === product?.id && a.slug === (slug || product?.intro))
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
