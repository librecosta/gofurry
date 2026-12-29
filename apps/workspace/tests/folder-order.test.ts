import test from 'node:test'
import assert from 'node:assert/strict'
import { initialPage } from '../src/features/gallery/images/paging.ts'
import { folderUsage, properties, indexFolders, predictMove, root, type Folder } from '../src/features/gallery/folders/order.ts'
import { edgeSpeed, zoneAt } from '../src/features/gallery/dragGeometry.ts'

const folder = (id: string, parent_id: string | null = null, name = id): Folder => ({ id, name, parent_id })
const rows = [folder('Art'), folder('Z10'), folder('Z2'), folder('Wolf', 'Art'), folder('Faolan', 'Wolf')]

test('custom sibling order is preserved across natural sorting and cross-level moves', () => {
  const names = (sort: 'custom' | 'name_asc' | 'name_desc') =>
    indexFolders(rows, sort)
      .children.get(root)
      ?.map(r => r.id)
  assert.deepEqual(names('name_asc'), ['Art', 'Z2', 'Z10'])
  assert.deepEqual(names('name_desc'), ['Z10', 'Z2', 'Art'])
  assert.deepEqual(names('custom'), ['Art', 'Z10', 'Z2'])
  const tree = indexFolders(rows)
  const plan = tree.plan(rows[3])
  assert.equal(plan('Art', 'inside'), 'same')
  assert.equal(plan('Faolan', 'inside'), null)
  assert.equal(plan('Faolan', 'before'), null)
  assert.equal(plan('Wolf', 'after'), null)
  assert.equal(plan('unknown', 'inside'), null)
  assert.equal(tree.plan(rows[1])('Z2', 'before'), 'same')
  assert.equal(tree.plan(rows[1])('Art', 'after'), 'same')
  assert.equal(indexFolders(rows, 'name_asc').plan(rows[1])('Z2', 'after'), null)
  const move = plan('Z2', 'before')
  assert.ok(move && move !== 'same')
  assert.deepEqual(move, { parent_id: null, before_id: 'Z2' })
  const next = indexFolders(predictMove(rows, rows[3], move))
  assert.deepEqual(
    next.children.get(root)?.map(r => r.name),
    ['Art', 'Z10', 'Wolf', 'Z2'],
  )
  assert.deepEqual(
    next.ancestors('Faolan').map(r => r.name),
    ['Wolf', 'Faolan'],
  )
  assert.equal(tree.ancestors('Faolan').length, 3)
})
test('sibling targets check depth, child cycles, names and missing anchors', () => {
  const deep = Array.from({ length: 16 }, (_, i) => folder(String(i), i ? String(i - 1) : null))
  const data = rows.concat(deep, folder('conflict', 'Z2', 'ART'))
  const tree = indexFolders(data)
  const plan = tree.plan(rows[0])
  assert.equal(plan('Z2', 'inside'), null)
  assert.equal(plan('conflict', 'after'), null)
  assert.equal(plan('Wolf', 'after'), null)
  assert.equal(plan('13', 'inside'), null)
  assert.deepEqual(plan('13', 'after'), { parent_id: '12', after_id: '13' })
  assert.equal(predictMove(data, rows[0], { parent_id: null, after_id: 'missing' }), data)
})
test('seams tolerate small pointer motion and the scroll ramp is symmetric and bounded', () => {
  assert.equal(zoneAt(7, 32), 'before')
  assert.equal(zoneAt(9, 32, 'before'), 'before')
  assert.equal(zoneAt(11, 32, 'before'), 'inside')
  assert.equal(zoneAt(25, 32, 'inside'), 'inside')
  assert.equal(zoneAt(27, 32, 'inside'), 'after')
  assert.equal(zoneAt(23, 32, 'after'), 'after')
  assert.equal(zoneAt(6, 32, 'after'), 'inside')
  assert.equal(edgeSpeed(44, 220), 0)
  assert.equal(edgeSpeed(201, 220), -edgeSpeed(19, 220))
  assert.ok(edgeSpeed(1, 220) < edgeSpeed(30, 220))
  assert.equal(edgeSpeed(-1, 220), 0)
})

test('direct usage stays local while properties follow the moved branch', () => {
  const usage = folderUsage([
    { folder_id: null, total_count: 2, total_bytes: 9 },
    { folder_id: 'Art', total_count: 1, total_bytes: 10 },
    { folder_id: 'Faolan', total_count: 4, total_bytes: 400 },
  ])
  const before = indexFolders(rows)
  assert.equal(usage.direct.get(root)?.total_count, 2)
  assert.deepEqual(usage.total, { total_count: 7, total_bytes: 419 })
  assert.deepEqual(properties(before, usage, root).total, usage.total)
  assert.deepEqual(properties(before, usage, 'Art').total, { total_count: 5, total_bytes: 410 })
  assert.equal(properties(before, usage, 'Wolf').direct.total_count, 0)
  const moved = indexFolders(predictMove(rows, rows[3], { parent_id: 'Z2' }))
  assert.equal(properties(moved, usage, 'Art').children, 0)
  assert.deepEqual(properties(moved, usage, 'Z2').total, { total_count: 4, total_bytes: 400 })
})

test('page restoration favors history within a mode and visible position across page sizes', () => {
  const snapshot = { size: 48, offset: 131, sort: 'oldest' }
  assert.equal(initialPage(true, 48, 3, snapshot, 'oldest'), 3)
  assert.equal(initialPage(true, 24, 3, snapshot, 'oldest'), 6)
  assert.equal(initialPage(true, 96, 1, { ...snapshot, size: 0 }, 'oldest'), 2)
  assert.equal(initialPage(true, 48, 3, snapshot, 'newest'), 1)
  assert.equal(initialPage(false, 48, 3, snapshot, 'oldest'), 1)
})
