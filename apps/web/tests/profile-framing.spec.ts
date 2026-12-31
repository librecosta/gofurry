import { expect, test } from '@playwright/test'
import { bounds, centered, cropStyle, initial, move, ratio, variant } from '../src/main/profile/framing'

test('portrait and landscape crops cover both devices and clamp drag and zoom', () => {
  for (const source of [{ width: 900, height: 1200 }, { width: 2560, height: 1440 }]) {
    for (const device of ['desktop', 'mobile'] as const) {
      const { w, h } = bounds(source, device, 1)
      expect(w).toBeGreaterThanOrEqual(1)
      expect(h).toBeGreaterThanOrEqual(1 / ratio[device])
      expect(w / h).toBeCloseTo(source.width / source.height)
      const corner = move(source, device, centered(), 7, { x: 0, y: 0 }, { x: -100, y: 100 })
      expect(corner).toEqual({ x: 1, y: 0, zoom: 4 })
      expect(move(source, device, corner, 0).zoom).toBe(1)
    }
  }
})

test('normalized framing survives serialization, independent resets and DPR changes', () => {
  const source = { width: 2560, height: 1440 }
  const draft = initial()
  draft.mobile = move(source, 'mobile', draft.mobile, 1.5, { x: 0.4, y: 0.3 })
  const css = cropStyle(source, 'mobile', draft.mobile)
  const saved = JSON.parse(JSON.stringify(draft))
  saved.desktop = centered()
  expect(cropStyle(source, 'mobile', saved.mobile)).toEqual(css)
  expect(variant(source, 'mobile', draft.mobile, 390, 1)).toBe(1280)
  expect(variant(source, 'mobile', draft.mobile, 390, 2)).toBe(2560)
  expect(variant(source, 'desktop', centered(), 600, 1)).toBe(640)
})

test('taller bios preserve source proportions and fill the actual profile bounds', () => {
  const source = {width:1920,height:1080}
  for(const [device, aspect] of [['mobile',390/420],['desktop',960/340]] as const) {
    const {w,h} = bounds(source,device,1,aspect)
    expect(w).toBeGreaterThanOrEqual(1)
    expect(h*aspect).toBeGreaterThanOrEqual(1-1e-10)
    expect(Math.min(w,h*aspect)).toBeCloseTo(1)
    const css = cropStyle(source,device,centered(),aspect)
    expect(parseFloat(css.width)*aspect/parseFloat(css.height)).toBeCloseTo(1920/1080)
  }
})
