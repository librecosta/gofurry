import assert from 'node:assert/strict'
import test from 'node:test'
import { progressValue, usageValues } from '../src/ui/feedback/bar-values.ts'

test('task values respect their scale and stay finite', () => {
  for (const value of [0, 1, 15, 42, 50, 68, 99, 100])
    assert.deepEqual(progressValue(value), { value, max: 100, ratio: value / 100 })
  assert.deepEqual(progressValue(3, 4), { value: 3, max: 4, ratio: 0.75 })
  assert.equal(progressValue(23, 5).value, 5)
  for (const n of [-10, NaN, Infinity, -Infinity]) {
    assert.equal(progressValue(n).value, 0)
    assert.deepEqual(progressValue(1, n), progressValue(0))
  }
  assert.deepEqual(progressValue(1, 0), progressValue(0))
})
test('occupancy includes reservations exactly once', () => {
  const stats = usageValues(63, 12, 100)!
  assert.deepEqual(stats, {
    used: 63,
    reserved: 12,
    limit: 100,
    occupied: 75,
    available: 25,
    tone: 'normal',
    usedRatio: 0.63,
    reservedRatio: 0.12,
  })
  for (const [n, tone] of [
    [0, 'normal'],
    [79, 'normal'],
    [80, 'warning'],
    [94, 'warning'],
    [95, 'critical'],
    [99, 'critical'],
    [100, 'full'],
    [105, 'full'],
  ] as const) {
    assert.equal(usageValues(n, 0, 100)?.tone, tone)
    assert.equal(usageValues(0, n, 100)?.tone, tone)
  }
  assert.equal(usageValues(79, 1, 100)?.tone, 'warning')
  assert.equal(usageValues(79, 16, 100)?.tone, 'critical')
  assert.equal(usageValues(4.6e9, 0, 10e9)?.available, 5.4e9)
})
test('unknown limits and invalid readings do not produce meters', () => {
  assert.equal(usageValues(0, 0, null), null)
  assert.equal(usageValues(20, 0, 0), null)
  for (const n of [NaN, Infinity, -Infinity, -10]) {
    assert.equal(usageValues(2, 0, n), null)
    assert.equal(usageValues(n, 0, 100), null)
    assert.equal(usageValues(20, n, 100), null)
  }
})
test('clipping keeps used before reserved and preserves raw values at and beyond capacity', () => {
  for (const [used, reserved] of [
    [105, 0],
    [63, 70],
    [99, 1],
    [100, 30],
    [Number.MAX_VALUE, Number.MAX_VALUE],
  ]) {
    const s = usageValues(used, reserved, 100)!
    assert.equal(s.used, used)
    assert.equal(s.reserved, reserved)
    assert.equal(s.available, 0)
    assert.equal(s.occupied, 100)
    assert.equal(s.usedRatio, Math.min(1, used / 100))
    assert.equal(s.usedRatio + s.reservedRatio, 1)
  }
})
