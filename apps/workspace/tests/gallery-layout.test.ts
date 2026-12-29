import assert from 'node:assert/strict'
import test from 'node:test'
import { arrange, justify, rowAt, rowContaining, visibleRows } from '../src/features/gallery/images/layout.ts'

test('justified rows fit the viewport, including a panorama beside a tall strip', () => {
  const photos = Array.from({ length: 90 }, (_, i) => ({
    width: [1, 2560, 512, 16384, 128, 420, 800][i % 7],
    height: [16384, 1280, 1024, 1, 128, 1080, 600][i % 7],
  }))
  for (const width of [276, 336, 540, 680, 900, 1280, 1870]) {
    for (const multiplier of [0.8, 1, 1.25]) {
      const target = Math.min(190, width * 0.36) * multiplier
      const slots = justify(photos, width, target, 8)
      assert.equal(slots.length, photos.length)
      let x = 0,
        previous = 0
      for (const slot of slots) {
        assert.ok(slot.width >= 44 && slot.width <= width)
        assert.ok(slot.height >= 44 && slot.height <= Math.round(target * 1.4))
        if (x + slot.width > width) x = 0
        if (x) assert.equal(slot.height, previous)
        previous = slot.height
        x += slot.width + 8
      }
    }
  }
  assert.deepEqual(justify([{ width: 3, height: 2 }], 1900, 190, 8), [{ width: 285, height: 190 }])
})

test('cursor appends reflow the open row only and invalidate geometry after resizing', () => {
  const photos = Array.from({ length: 141 }, (_, n) => ({ width: (n % 7) + 1, height: (n % 5) + 1 }))
  const none = arrange([], 960, 180, 8)
  assert.equal(none.height, 0)
  assert.deepEqual(visibleRows(none, 0, 700), { start: 0, end: 0 })
  for (const end of [1, 3, 48, 96, 140]) {
    const before = arrange(photos.slice(0, end), 960, 180, 8)
    const appended = arrange(photos, 960, 180, 8, before)
    assert.deepEqual(appended, arrange(photos, 960, 180, 8))
    if (before.rows.length > 1) assert.equal(appended.rows[0], before.rows[0])
    assert.deepEqual(arrange(photos, 380, 130, 6, before), arrange(photos, 380, 130, 6))
    for (const [n, row] of appended.rows.entries()) {
      assert.equal(rowAt(appended.rows, row.top), n)
      assert.equal(rowAt(appended.rows, row.top + row.height), n + 1)
      assert.equal(rowContaining(appended.rows, row.start + row.widths.length - 1), row)
    }
    const last = appended.rows.at(-1)!
    assert.equal(last.height + last.top, appended.height)
  }
})

test('a deep scroll selects a bounded contiguous window including both edges', () => {
  const layout = arrange(
    Array.from({ length: 10000 }, () => ({ width: 1, height: 1 })),
    1000,
    180,
    8,
  )
  for (const y of [0, 800, layout.height / 2, layout.height - 800]) {
    const { start, end } = visibleRows(layout, y, 800)
    const last = layout.rows[end - 1]
    assert.ok(layout.rows[start].top <= y)
    assert.ok(last.top + last.height >= y + 800)
    assert.ok(end - start < 18)
  }
})
