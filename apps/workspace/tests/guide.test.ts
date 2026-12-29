import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { qrFilename, shareURL } from '../src/features/collections/shareLink.ts'
import {
  articles,
  introduction,
  products,
  resolveArticle,
  guideRedirect,
} from '../src/features/guide/registry.ts'
import { guideLink, returnPath } from '../src/features/guide/links.ts'
import { localizedPath } from '@gofurry/browser/locale-path'

test('QR filenames use the identity suffix and preserve whole graphemes within the byte budget', () => {
  const id = '019b4444-4444-7444-8888-000042be3221'
  const name = (title: string) => qrFilename(title, id, true)
  assert.equal(name('  山海/\\:*?"<>| \u0001 - Trail 14...  '), 'GoFurry-山海-Trail 14-二维码-42be3221.png')
  for (const empty of ['', '   ', 'NUL', 'com1.txt', 'a'.repeat(52)]) {
    assert.equal(name(empty), 'GoFurry-分享-二维码-42be3221.png')
  }
  assert.equal(qrFilename(' ', id, false), 'GoFurry-Share-QR-42be3221.png')
  const family = '👨‍👩‍👧'
  const long = name(family.repeat(80))
  assert.equal(long, name(family.repeat(Math.floor(160 / Buffer.byteLength(family)))))
  assert.ok(Buffer.byteLength(long) <= 200)
  assert.notEqual(name('山'), qrFilename('山', id.slice(0, -1) + '2', true))
})

test('share actions only accept complete credentials and the visitor origin', () => {
  const origin = 'https://example.org'
  const slug = '0123ab'.repeat(8) + 'cdef'
  assert.equal(shareURL(slug, origin + '/workspace/'), origin + '/s/' + slug)
  for (const invalid of [
    null,
    undefined,
    '',
    'undefined',
    'null',
    slug.toUpperCase(),
    slug.slice(1),
    slug + '/',
    slug + '?',
  ]) {
    assert.equal(shareURL(invalid, origin), undefined)
  }
  assert.equal(shareURL(slug, 'file:///tmp'), undefined)
})

test('guide registers two distinct published documents with their own localized routes', () => {
  assert.deepEqual(
    articles.map(a => a.id),
    ['workspace/introduction', 'gallery/introduction'],
  )
  assert.equal(resolveArticle('/workspace/guide/gallery/albums/'), undefined)
  assert.equal(resolveArticle('/workspace/guide/gallery/versions/'), undefined)
  assert.equal(new Set(articles.map(a => a.id)).size, articles.length)
  assert.equal(new Set(articles.map(a => a.href)).size, articles.length)
  assert.deepEqual(
    products.map(p => [p.id, p.root]),
    [
      ['workspace', true],
      ['gallery', false],
    ],
  )
  for (const locale of ['en', 'zh'] as const) {
    for (const product of products) {
      assert.equal(resolveArticle(introduction(product.id, locale))?.slug, product.intro)
    }
    assert.equal(guideRedirect(localizedPath('/workspace/guide/', locale)), introduction('workspace', locale))
  }
  assert.equal(guideRedirect('/en/workspace/guide/workspace/introduction'), articles[0].href)
  for (const path of ['gallery/', 'extra/intro/', 'gallery/introduction/more/', 'gallery//', '../gallery/']) {
    assert.equal(resolveArticle('/workspace/guide/' + path), undefined)
    assert.equal(guideRedirect('/zh/workspace/guide/' + path), undefined)
  }
  for (const article of articles) {
    assert.match(article.slug, /^[a-z0-9-]+$/)
    assert.equal(article.updatedAt, '2026-12-30')
    for (const lang of ['zh', 'en'] as const) {
      assert.ok(article[lang])
      const text = readFileSync(
        new URL('../src/features/guide/content/' + lang + '/' + article.id + '.md', import.meta.url),
        'utf8',
      )
      assert.ok(article.description[lang])
      assert.match(text, /^## .+/m)
      assert.doesNotMatch(text, /^# /m)
      const path = localizedPath(article.href, lang)
      assert.equal(resolveArticle(path), article)
      assert.equal(guideLink(path), path)
      assert.equal(guideRedirect(path.slice(0, -1)), path)
      assert.equal(guideRedirect(path), undefined)
    }
  }
})

test('Markdown links and Back destinations stay within their own navigation scope', () => {
  for (const bad of [
    'javascript:alert(1)',
    'data:text/html,x',
    '//example.org',
    '#<script>',
    '/workspace/guide/../gallery/',
    '/workspace/guide/gallery/uploads/',
  ]) {
    assert.equal(guideLink(bad), undefined)
    assert.equal(returnPath(bad, 'gallery'), '/workspace/gallery/')
  }
  assert.equal(guideLink('#order'), '#order')
  assert.equal(returnPath('/workspace/gallery/?folder=root&page=2'), '/workspace/gallery/?folder=root&page=2')
  assert.equal(returnPath(null), '/workspace/')
})
