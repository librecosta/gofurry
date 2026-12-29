import assert from 'node:assert/strict'
import { test } from 'node:test'
import { currentPage, pageNumbers, pageRange } from '../src/ui/navigation/paginationRange.ts'

test('empty and invalid counts have no pages and requests are clamped for display', () => {
  for (const total of [0, -1, 2.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.deepEqual(pageNumbers(1, total), [])
  }
  assert.equal(currentPage(-2, 4), 1)
  assert.equal(currentPage(NaN, 4), 1)
  assert.equal(currentPage(44, 4), 4)
  assert.deepEqual(pageNumbers(6, 1), [1])
  assert.deepEqual(pageNumbers(5, 7), [1, 2, 3, 4, 5, 6, 7])
})

test('first, middle, last windows and single omissions', () => {
  assert.deepEqual(pageNumbers(1, 20), [1, 2, 3, 4, 5, 'after', 20])
  assert.deepEqual(pageNumbers(4, 20), [1, 2, 3, 4, 5, 'after', 20])
  assert.deepEqual(pageNumbers(5, 20), [1, 'before', 4, 5, 6, 'after', 20])
  assert.deepEqual(pageNumbers(17, 20), [1, 'before', 16, 17, 18, 19, 20])
  assert.deepEqual(pageNumbers(21, 20), [1, 'before', 16, 17, 18, 19, 20])
  assert.deepEqual(pageNumbers(7, 9, 5), [1, 'before', 7, 8, 9])
})

test('every window is ordered, bounded and complete except for marked gaps of two or more', () => {
  for (const slots of [5, 7] as const) {
    for (let count = 1; count <= 180; count++) {
      for (let page = 1; page <= count; page++) {
        const window = pageNumbers(page, count, slots)
        assert.equal(window.length, Math.min(count, slots))
        assert.equal(window[0], 1)
        assert.equal(window.at(-1), count)
        assert.ok(window.includes(page))
        assert.equal(new Set(window).size, window.length)
        let previous = 0
        let gap = false
        for (const item of window) {
          if (typeof item === 'string') {
            assert.ok(!gap)
            gap = true
          } else {
            if (gap) assert.ok(item - previous > 2)
            else assert.equal(item, previous + 1)
            previous = item
            gap = false
          }
        }
      }
    }
  }
})

test('even safe integer limits need at most seven slots', () => {
  const count = Number.MAX_SAFE_INTEGER
  assert.deepEqual(pageNumbers(count, count), [
    1,
    'before',
    count - 4,
    count - 3,
    count - 2,
    count - 1,
    count,
  ])
  for (let n = 1; n <= 10000; n++) {
    const current = n * 1_000_000_000
    assert.equal(pageNumbers(current, count)[3], current)
  }
})

test('item intervals retain a partial final page, never 1–0, and follow a shrinking collection', () => {
  assert.deepEqual(pageRange(1, 0, 20), { pageCount: 0, total: 0, start: 0, end: 0 })
  assert.deepEqual(pageRange(2, 1248, 20), { pageCount: 63, total: 1248, start: 21, end: 40 })
  assert.deepEqual(pageRange(63, 1248, 20), { pageCount: 63, total: 1248, start: 1241, end: 1248 })
  assert.deepEqual(pageRange(13, 1248, 100), { pageCount: 13, total: 1248, start: 1201, end: 1248 })
  assert.deepEqual(pageRange(9, 12, 20), { pageCount: 1, total: 12, start: 1, end: 12 })
  assert.equal(pageRange(1, 42, 0).pageCount, 0)
})
