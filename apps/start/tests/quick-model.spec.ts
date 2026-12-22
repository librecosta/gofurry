import { test, expect } from '@playwright/test'
import { applyQuickAction as apply, initialData, readQuickData, validFolderName, type QuickData } from '../src/quick-model'

const sites = (n: number) => Array.from({ length: n }, (_, i) => ({
  id: 's' + i, name: 'Portal ' + i, url: 'https://s' + i + '.example/hello?query=1',
}))
const merge = (data: QuickData, i: number) => apply(data, {
  type: 'merge', id: 's' + (i * 2 + 1), target: 's' + i * 2, folder: 'f' + i, name: 'Team',
})
function invariant(data: QuickData) {
  const root = data.launcherOrder.filter(id => !data.folders.some(f => f.id === id))
  expect([...root, ...data.folders.flatMap(f => f.siteIds)].sort()).toEqual(data.sites.map(s => s.id).sort())
  expect(readQuickData(JSON.stringify(data)).data).toEqual(data)
}

test('v2 migration keeps both orders and oversized collections, without re-pinning on reload', () => {
  const old = sites(128).reverse()
  const { data, migrate } = readQuickData(JSON.stringify({ version: 2, sites: old }))
  expect(migrate).toBe(true)
  expect(data).toEqual(initialData(old))
  expect(apply(data, { type: 'save', create: true, site: sites(129)[128], desktop: false })).toBe(data)
  const next = apply(data, { type: 'pin', id: 's1' })
  expect(next.desktopOrder).not.toContain('s1')
  invariant(next)
})

test('invalid references and duplicate memberships recover valid sites in order', () => {
  const { data } = readQuickData(JSON.stringify({
    version: 3, sites: [...sites(5), { ...sites(1)[0], id: 'duplicate' }, null],
    folders: [{ id: 'f', name: 'F', siteIds: ['s1', 's1', 's0'] },
      { id: 'g', name: 'G', siteIds: ['f', 's0', 's3'] }, { id: 's3', name: 'A', siteIds: [] }],
    launcherOrder: ['f', 's1', 's2', 'invalid', 's2'], desktopOrder: ['f', 's0', 's0', 'invalid'],
  }))
  expect(data.launcherOrder).toEqual(['f', 's2', 's4', 'g'])
  expect(data.desktopOrder).toEqual(['f', 's0'])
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
  expect(data.desktopOrder[23]).toBe('s23')
  invariant(data)
})

test('desktop, launcher and folder sorting are independent, dissolve preserves members in place', () => {
  let data = merge(initialData(sites(5)), 1)
  data = apply(data, { type: 'pin', id: 'f1' })
  data = apply(data, { type: 'sort', scope: { kind: 'desktop' }, id: 'f1', index: 0 })
  data = apply(data, { type: 'sort', scope: { kind: 'folder', id: 'f1' }, id: 's3', index: 0 })
  data = apply(data, { type: 'sort', scope: { kind: 'root' }, id: 'f1', index: 1 })
  expect(data.desktopOrder).toEqual(['f1', 's0', 's1', 's2', 's3', 's4'])
  expect(data.launcherOrder).toEqual(['s0', 'f1', 's1', 's4'])
  invariant(data)
  data = apply(data, { type: 'dissolve', id: 'f1' })
  expect(data.launcherOrder).toEqual(['s0', 's3', 's2', 's1', 's4'])
  expect(data.desktopOrder).toEqual(initialData(sites(5)).desktopOrder)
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
  expect(data.desktopOrder).toEqual(['s0', 's2'])
  invariant(data)
})

test('folder names count user-visible characters', () => {
  for (const glyph of ['字', 'a\u0301', '👩🏽‍💻', '🇨🇳']) {
    expect(validFolderName(' ' + glyph.repeat(16) + ' ')).toBe(true)
    expect(validFolderName(glyph.repeat(17))).toBe(false)
  }
  expect(validFolderName('  ')).toBe(false)
})
