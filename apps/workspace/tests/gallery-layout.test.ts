import assert from 'node:assert/strict'
import test from 'node:test'
import { justify } from '../src/features/gallery/images/layout.ts'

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
