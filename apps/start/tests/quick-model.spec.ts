import { test, expect } from '@playwright/test'
import { applyQuickAction as apply, initialData, orderFor, readQuickData, siteURL, validFolderName, type QuickData } from '../src/quick-model'

const sites = (n: number) => Array.from({ length: n }, (_, i) => ({
  id: 's' + i, name: 'Portal ' + i, url: 'https://s' + i + '.example/hello?query=1',
}))
const merge = (data: QuickData, i: number) => apply(data, {
  type: 'merge', id: 's' + (i * 2 + 1), target: 's' + i * 2, folder: 'f' + i, name: 'Team',
})
function invariant(data: QuickData) {
  const root = data.launcherOrder.filter(id => !data.folders.some(f => f.id === id))
  expect([...root, ...data.folders.flatMap(f => f.siteIds)].sort()).toEqual(data.sites.map(s => s.id).sort())
  expect(readQuickData(JSON.stringify(data))).toEqual(data)
}

test('only current records can populate the 24 site slots', () => {
  for (const version of [1, 2, 3, 4]) {
    expect(readQuickData(JSON.stringify({ version, ...initialData(sites(2)) }))).toEqual(initialData([]))
  }
  const data = readQuickData(JSON.stringify({ ...initialData(sites(24)), sites: sites(32) }))
  expect(data).toEqual(initialData(sites(24)))
  invariant(data)
})

test('one URL contract for storage, creation and edits', () => {
  for (const url of ['bad domain.com', 'https://bad%20host/', 'https://a..b/', '-bad.org', 'x-.org',
    'ftp://example.com', 'https://me@example.org', 'https://test.org/a b', 'javascript:alert(1)']) {
    expect(siteURL(url)).toBeNull()
    const data = initialData(sites(1))
    for (const create of [true, false]) {
      const site = { ...sites(2)[Number(create)], url }
      expect(apply(data, { type: 'save', create, site, desktop: true })).toBe(data)
      expect(readQuickData(JSON.stringify(initialData([site]))).sites).toHaveLength(0)
    }
  }
  for (const url of ['https://例子.测试/接口?搜索=一', 'example.org/a%20b?q=1', 'http://[::1]:8080/']) {
    expect(siteURL(url)?.href).toBeTruthy()
  }
})

test('invalid references and duplicate memberships recover valid sites in order', () => {
  const data = readQuickData(JSON.stringify({
    sites: [...sites(5), { ...sites(1)[0], id: 'duplicate' }, null],
    folders: [{ id: 'f', name: 'F', siteIds: ['s1', 's1', 's0'] },
      { id: 'g', name: 'G', siteIds: ['f', 's0', 's3'] }, { id: 's3', name: 'A', siteIds: [] }],
    launcherOrder: ['f', 's1', 's2', 'invalid', 's2'], desktopIds: ['f', 's0', 's0', 'invalid'],
  }))
  expect(data.launcherOrder).toEqual(['f', 's2', 's4', 'g'])
  expect(data.desktopIds).toEqual(['f', 's0'])
  expect(data.folders.map(f => f.siteIds)).toEqual([['s1', 's0'], ['s3']])
  invariant(data)
})

test('24th site and 6th folder fit, edits and moves stay available at the limits', () => {
  let data = initialData(sites(23))
  for (let i = 0; i < 6; i++) data = merge(data, i)
  expect(data.folders).toHaveLength(6)
  expect(merge(data, 6)).toBe(data)
  data = apply(data, { type: 'save', create: true, site: sites(24)[23], desktop: false, folder: 'f2' })
  expect(data.sites).toHaveLength(24)
  expect(apply(data, { type: 'save', create: true, site: sites(25)[24], desktop: false })).toBe(data)
  expect(apply(data, { type: 'move', id: 'f2', folder: 'f1' })).toBe(data)
  data = apply(data, { type: 'move', id: 's23', folder: 'f1' })
  expect(data.folders[1].siteIds).toEqual(['s2', 's3', 's23'])
  data = apply(data, { type: 'save', create: false, site: { ...data.sites[23], name: 'Renamed' }, desktop: true })
  expect(data.sites[23].name).toBe('Renamed')
  expect(data.desktopIds).toContain('s23')
  expect(visible(data).slice(2, 5)).toEqual(['s2', 's3', 's23'])
  invariant(data)
})

const visible = (data: QuickData) => orderFor(data, { kind: 'desktop' })
const move = (data: QuickData, id: string, index: number) => apply(data, { type: 'sort', scope: { kind: 'desktop' }, id, index })

test('launcher order determines desktop order, including folder members', () => {
  const data = readQuickData(JSON.stringify({
    sites: sites(5), launcherOrder: ['s0', 'f', 's4'],
    folders: [{ id: 'f', name: 'AI', siteIds: ['s1', 's2', 's3'] }],
    desktopIds: ['s4', 's2', 's0', 'f'],
  }))
  expect(data).not.toHaveProperty('desktopOrder')
  expect(visible(data)).toEqual(['s0', 'f', 's2', 's4'])
  const unpinned = apply(data, { type: 'pin', id: 'f' })
  expect(visible(unpinned)).toEqual(['s0', 's2', 's4'])
  expect(move(unpinned, 's2', 0).launcherOrder).toEqual(['f', 's0', 's4'])
  expect(visible(apply(unpinned, { type: 'pin', id: 'f' }))).toEqual(visible(data))
  invariant(data)
})

test('visible root slots move without displacing hidden entries', () => {
  const data = { ...initialData(sites(6)), desktopIds: ['s5', 's0', 's3', 's2'] }
  expect(visible(data)).toEqual(['s0', 's2', 's3', 's5'])
  expect(visible(apply(data, { type: 'pin', id: 's1' }))).toEqual(['s0', 's1', 's2', 's3', 's5'])
  const next = move(data, 's3', 0)
  expect(next.launcherOrder).toEqual(['s3', 's1', 's0', 's2', 's4', 's5'])
  expect(visible(next)).toEqual(['s3', 's0', 's2', 's5'])
  expect(next.desktopIds).toBe(data.desktopIds)
  invariant(next)
})

test('groups move together while local sorting preserves hidden member slots', () => {
  let data = merge(initialData(sites(7)), 1)
  data = apply(data, { type: 'move', id: 's4', folder: 'f1' })
  data = { ...data, desktopIds: ['s0', 's2', 'f1', 's4', 's6'] }
  expect(visible(data)).toEqual(['s0', 'f1', 's2', 's4', 's6'])
  data = move(data, 's4', 2)
  expect(data.folders[0].siteIds).toEqual(['s4', 's3', 's2'])
  data = move(data, 's2', 0)
  expect(data.launcherOrder).toEqual(['f1', 's1', 's0', 's5', 's6'])
  expect(visible(data)).toEqual(['f1', 's4', 's2', 's0', 's6'])
  data = move(data, 'f1', 4)
  expect(visible(data)).toEqual(['s0', 's6', 'f1', 's4', 's2'])
  data = apply(data, { type: 'sort', scope: { kind: 'folder', id: 'f1' }, id: 's2', index: 0 })
  data = apply(data, { type: 'sort', scope: { kind: 'root' }, id: 'f1', index: 1 })
  expect(visible(data)).toEqual(['s0', 'f1', 's2', 's4', 's6'])
  invariant(data)
  data = apply(data, { type: 'dissolve', id: 'f1' })
  expect(data.launcherOrder).toEqual(['s0', 's2', 's4', 's3', 's1', 's6', 's5'])
  expect(visible(data)).toEqual(['s0', 's2', 's4', 's6'])
  invariant(data)
})

test('moving the last member or deleting it removes the folder and its desktop reference', () => {
  let data = apply(merge(initialData(sites(3)), 0), { type: 'pin', id: 'f0' })
  data = apply(data, { type: 'move', id: 's0' })
  expect(data.folders[0].siteIds).toEqual(['s1'])
  expect(data.launcherOrder).toEqual(['f0', 's0', 's2'])
  const moved = apply(data, { type: 'move', id: 's1' })
  expect(moved.launcherOrder).toEqual(['s1', 's0', 's2'])
  invariant(moved)
  data = apply(data, { type: 'delete', id: 's1' })
  expect(data.folders).toEqual([])
  expect(data.desktopIds).toEqual(['s0', 's2'])
  invariant(data)
})

test('folder names count user-visible characters', () => {
  for (const glyph of ['字', 'a\u0301', '👩🏽‍💻', '🇨🇳']) {
    expect(validFolderName(' ' + glyph.repeat(16) + ' ')).toBe(true)
    expect(validFolderName(glyph.repeat(17))).toBe(false)
  }
  expect(validFolderName('  ')).toBe(false)
})
