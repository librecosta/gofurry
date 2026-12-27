import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page, type Locator } from '@playwright/test'

const gallery = '/lab/ui/main?section=avatars'
const imageModule = '/src/main/ui/avatar/image.ts'
const cropModule = '/src/main/ui/avatar/crop.ts'
const selection = '[role="group"][tabindex="0"]'

async function visit(page: Page) {
  await page.goto(gallery)
  await expect(page.locator('#amber img[data-state=loaded]')).toHaveCount(1)
  const consent = page.getByRole('button', { name: 'Got it', exact: true })
  if (await consent.isVisible()) await consent.click()
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Crop avatar' })
async function open(page: Page, name: string) {
  await page.locator('#editor').getByRole('button', { name, exact: true }).click()
  await expect(dialog(page)).toBeVisible()
  await expect(dialog(page).locator(selection)).toBeFocused()
  await dialog(page).locator(selection).hover()
}
async function rect(node: Locator) {
  return node.evaluate(el => {
    const { x, y, width, height } = el.getBoundingClientRect()
    return { x, y, width, height }
  })
}

test('Avatar uses the approved Amber Wolf original for missing and broken images in all shapes', async ({ page }) => {
  const svg = await readFile(new URL('./amber.svg', import.meta.resolve('@gofurry/account/avatar')))
  expect(createHash('sha256').update(svg).digest('hex')).toBe('90de3d8b3c6c043cc7e7686aa7635cc94840c511866c9ff183c8635fe9a68671')
  await visit(page)
  for (const [shape, radius] of [['square', '0px'], ['soft-square', '12%'], ['circle', '50%']]) {
    const row = page.locator('#amber [aria-hidden][data-shape="' + shape + '"]')
    expect(await row.evaluateAll(nodes => nodes.map(n => n.clientWidth))).toEqual([24, 32, 40, 48, 64, 96, 128])
    await expect(row.first()).toHaveCSS('border-radius', radius)
    for (const img of await row.locator('img').all()) await expect(img).toHaveAttribute('src', /amber\.svg/)
  }
  const failed = page.getByRole('img', { name: 'Load failed' }).locator('img')
  await expect(failed).toHaveAttribute('src', /amber\.svg/)
  await failed.dispatchEvent('error')
  await expect(failed).not.toHaveAttribute('srcset')
  await expect(page.getByRole('img', { name: 'Custom' }).locator('img')).toHaveAttribute('srcset', / 64w, .* 256w, .* 512w$/)
})

test('Avatar geometry keeps a square in source bounds and fixes the opposite corner', async ({ page }) => {
  await visit(page)
  const result = await page.evaluate(async path => {
    const { centered, corners, move, resize } = await import(path) as typeof import('../src/main/ui/avatar/crop')
    return [[1600, 1000], [1000, 1600], [1000, 1000], [499, 499], [128, 129], [16000, 256],
      [256, 16000], [8000, 4000]].map(([width, height]) => {
      const image = { width, height }
      const initial = centered(image)
      const scale = 320 / Math.max(width, height)
      for (const corner of corners) {
        const left = corner.endsWith('w'), top = corner.startsWith('n')
        const start = resize(image, initial, corner, left ? 92 : -92, top ? 92 : -92, scale)
        for (const dx of [-20000, -2.5, 0, 3.5, 20000]) for (const dy of [-20000, 0, 20000]) {
          const r = resize(image, start, corner, dx, dy, scale)
          if (r.x + (left ? r.size : 0) !== start.x + (left ? start.size : 0) ||
            r.y + (top ? r.size : 0) !== start.y + (top ? start.size : 0)) throw Error('Anchor drift')
          for (const c of [r, move(image, start, dx, dy)]) {
            if (c.size < 128 || c.x < 0 || c.y < 0 || c.x + c.size > width || c.y + c.size > height) throw Error('Out of bounds')
          }
        }
      }
      return [initial.x, initial.y, initial.size]
    })
  }, cropModule)
  expect(result).toEqual([[300, 0, 1000], [0, 300, 1000], [0, 0, 1000], [0, 0, 499],
    [0, 0, 128], [7872, 0, 256], [0, 7872, 256], [2000, 0, 4000]])
})

test('Avatar inputs check bytes, pixel limits, animation and EXIF before editing', async ({ page }) => {
  await visit(page)
  const result = await page.evaluate(async path => {
    const { openAvatar, issueOf } = await import(path) as typeof import('../src/main/ui/avatar/image')
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 128
    const make = (type: string) => new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), type))
    const png = await make('image/png')
    const jpeg = await make('image/jpeg')
    const webp = await make('image/webp')
    const exif = new Uint8Array([255, 225, 0, 34, 69, 120, 105, 102, 0, 0, 73, 73, 42, 0,
      8, 0, 0, 0, 1, 0, 18, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0])
    const rotated = new Blob([jpeg.slice(0, 2), exif, jpeg.slice(2)])
    const apng = new Blob([png.slice(0, 33), new Uint8Array(4), 'acTL', new Uint8Array(4), png.slice(33)])
    const animated = await webp.arrayBuffer()
    const anim = new DataView(animated)
    if (anim.getUint32(12) === 0x56503858) anim.setUint8(20, anim.getUint8(20) | 2)
    else anim.setUint32(12, 0x414e494d)
    const huge = await png.arrayBuffer()
    new DataView(huge).setUint32(16, 250001)
    canvas.width = 127
    const max = 20 * 1024 * 1024
    const cases = [jpeg, png, webp, rotated, new Blob(['GIF89a........']), apng, new Blob([animated]),
      new Blob(['<svg width="1200"/>'], { type: 'image/png' }), png.slice(0, -1), new Blob([huge]),
      await make('image/png'), new Blob([new Uint8Array(max)]), new Blob([new Uint8Array(max + 1)])]
    const results = []
    for (const blob of cases) {
      try {
        const { bitmap } = await openAvatar(blob, new AbortController().signal)
        results.push([bitmap.width, bitmap.height])
        bitmap.close()
      } catch (err) { results.push(issueOf(err, 'corrupt')) }
    }
    return results
  }, imageModule)
  expect(result).toEqual([[320, 128], [320, 128], [320, 128], [128, 320], 'animated', 'animated',
    'animated', 'format', 'corrupt', 'pixels', 'small', 'format', 'bytes'])
})

test('Avatar alpha detection checks actual pixels including the final partial tile', async ({ page }) => {
  await visit(page)
  const result = await page.evaluate(async path => {
    const { openAvatar } = await import(path) as typeof import('../src/main/ui/avatar/image')
    const c = document.createElement('canvas')
    c.width = 1025
    c.height = 513
    const g = c.getContext('2d')!
    g.fillRect(0, 0, c.width, c.height)
    const samples = []
    for (const alpha of [false, true]) {
      if (alpha) g.clearRect(1024, 512, 1, 1)
      for (const mime of ['image/jpeg', 'image/png', 'image/webp']) {
        const blob = await new Promise<Blob>(resolve => c.toBlob(file => resolve(file!), mime))
        const image = await openAvatar(blob, new AbortController().signal)
        samples.push(image.transparent)
        image.bitmap.close()
      }
    }
    return samples
  }, imageModule)
  expect(result).toEqual([false, false, false, false, true, true])
})

test('Avatar crop modal keeps the image fixed, clamps dragging, resizes at all corners and restores focus', async ({ page }) => {
  await visit(page)
  for (const name of ['Square', 'Landscape', 'Portrait']) {
    await open(page, name)
    const modal = dialog(page)
    const crop = modal.locator(selection)
    await expect(modal.getByRole('button')).toHaveCount(2)
    await expect(modal.locator('input, [role=slider]')).toHaveCount(0)
    await expect(modal.locator('footer button')).toHaveCount(1)
    const canvas = modal.locator('canvas')
    const image = await rect(canvas)
    const initial = await rect(crop)
    expect(initial.width).toBeCloseTo(Math.min(image.width, image.height), 0)
    expect((await rect(modal.locator('footer button'))).width).toEqual((await rect(modal.locator('footer'))).width)
    if (name === 'Square') {
      for (const corner of ['nw', 'ne', 'sw', 'se']) {
        const start = await rect(crop)
        const left = corner.endsWith('w'), top = corner.startsWith('n')
        const handle = modal.locator('[data-corner=' + corner + ']')
        await handle.hover()
        await page.mouse.down()
        await page.mouse.move(start.x + (left ? 55 : start.width - 55), start.y + (top ? 55 : start.height - 55))
        await page.mouse.up()
        const end = await rect(crop)
        expect(end.width).toBeLessThan(start.width - 30)
        expect(end.width).toBeCloseTo(end.height, 0)
        expect(end.x + (left ? end.width : 0)).toBeCloseTo(start.x + (left ? start.width : 0), 0)
        expect(end.y + (top ? end.height : 0)).toBeCloseTo(start.y + (top ? start.height : 0), 0)
      }
    } else {
      await crop.press('Shift+-')
      await expect.poll(async () => (await rect(crop)).width).toBeLessThan(initial.width)
    }
    await crop.hover()
    await page.mouse.down()
    await page.mouse.move(image.x - 35, image.y - 45, { steps: 5 })
    await page.mouse.up()
    await page.mouse.wheel(0, 100)
    const moved = await rect(crop)
    expect(moved.x).toBeCloseTo(image.x, 0)
    expect(moved.y).toBeCloseTo(image.y, 0)
    expect(await rect(canvas)).toEqual(image)
    await crop.press('ArrowRight')
    expect((await rect(crop)).x).toBeGreaterThan(moved.x)
    const coords = await crop.getAttribute('style')
    await page.setViewportSize({ width: 375, height: 660 })
    await expect(crop).toHaveAttribute('style', coords!)
    await page.setViewportSize({ width: 740, height: 320 })
    await expect(dialog(page).getByText('Your avatar is accessible through a public URL.')).toBeInViewport()
    await expect(button(page, 'Save avatar')).toBeInViewport({ ratio: 1 })
    await expect(button(page, 'Close')).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Escape')
    await expect(modal).toHaveCount(0)
    await expect(page.locator('#editor').getByText(name, { exact: true })).toBeFocused()
    await page.setViewportSize({ width: 1280, height: 720 })
  }
})

test('Avatar encoder draws the same square from original pixels and limits retries', async ({ page }) => {
  await visit(page)
  const result = await page.evaluate(async path => {
    const { encodeAvatar, issueOf } = await import(path) as typeof import('../src/main/ui/avatar/image')
    const c = document.createElement('canvas')
    c.width = 200
    c.height = 400
    const g = c.getContext('2d')!
    g.fillStyle = 'red'
    g.fillRect(0, 0, 200, 400)
    g.clearRect(75, 170, 55, 60)
    const bitmap = await createImageBitmap(c)
    const encode = (color = '') => encodeAvatar(bitmap, { x: 0, y: 100, size: 200 }, color, new AbortController().signal)
    const pixels = []
    for (const color of ['', '#ffffff', '#30343b', '#118877']) {
      for (const file of Object.values(await encode(color))) {
        const img = await createImageBitmap(file)
        c.width = c.height = img.width
        g.drawImage(img, 0, 0)
        const pixel = (x: number) => Array.from(g.getImageData(c.width * x, c.width / 2, 1, 1).data)
        pixels.push([img.width, img.height, file.type, pixel(.12)[0] > 230, pixel(.5)[3], pixel(.9)[3], pixel(.5)[1]])
        img.close()
      }
    }
    const native = HTMLCanvasElement.prototype.toBlob
    const errors = []
    for (const value of [null, new Blob(['png'], { type: 'image/png' }),
      new Blob(['not a real WebP'], { type: 'image/webp' }), new Blob([new Uint8Array(32769)], { type: 'image/webp' })]) {
      let calls = 0
      HTMLCanvasElement.prototype.toBlob = callback => { calls++; callback(value) }
      try { await encode() } catch (err) { errors.push([issueOf(err, 'corrupt'), calls]) }
      finally { HTMLCanvasElement.prototype.toBlob = native }
    }
    bitmap.close()
    return { pixels, errors }
  }, imageModule)
  for (const [i, sample] of result.pixels.entries()) {
    const n = [64, 256, 512][i % 3]
    const a = i < 3 ? 0 : 255
    expect(sample.slice(0, 6)).toEqual([n, n, 'image/webp', true, a, 255])
    expect(Math.abs(Number(sample[6]) - [0, 255, 52, 136][Math.floor(i / 3)])).toBeLessThan(6)
  }
  expect(result.pixels).toHaveLength(12)
  expect(result.errors).toEqual([['encode', 1], ['encode', 1], ['encode', 1], ['limit', 4]])
})

test('Avatar exports exactly the visible region from a marked PNG at all three resolutions', async ({ page }) => {
  await visit(page)
  const writes: string[] = []
  page.on('request', r => { if (r.method() !== 'GET') writes.push(r.method()) })
  await page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 1200
    c.height = 600
    const g = c.getContext('2d')!
    for (const [x, color] of ['red', 'red', 'lime', 'blue'].entries()) {
      g.fillStyle = color
      g.fillRect(x * 300, 0, 300, c.height)
    }
    const blob = await new Promise<Blob>(resolve => c.toBlob(b => resolve(b!)))
    const input = document.querySelector<HTMLInputElement>('#editor input[type=file]')!
    const dt = new DataTransfer()
    dt.items.add(new File([blob], 'stripes.png'))
    input.files = dt.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  const modal = dialog(page)
  const crop = modal.locator(selection)
  await crop.hover()
  await expect(modal.getByRole('button')).toHaveCount(2)
  const image = await rect(modal.locator('canvas'))
  await page.mouse.down()
  await page.mouse.move(image.x + image.width + 30, image.y + image.height / 2)
  await page.mouse.up()
  const moved = await rect(crop)
  expect(moved.x).toBeCloseTo(image.x + image.width / 2, 0)
  await button(page, 'Save avatar').click()
  await expect(modal).toHaveCount(0)
  const files = page.locator('#editor img[alt$=".webp"]')
  await expect(files).toHaveCount(3)
  const result = await files.evaluateAll(async nodes => Promise.all(nodes.map(async item => {
    const img = item as HTMLImageElement
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = img.naturalWidth
    const g = canvas.getContext('2d')!
    g.drawImage(img, 0, 0)
    const px = (x: number, y: number) => g.getImageData(x, y, 1, 1).data
    const n = canvas.width - 1
    return [img.naturalWidth, img.naturalHeight, px(0, 0)[1] > 240, px(n, n)[2] > 240,
      px(n, 0)[3], px(0, n)[3], px(n * .45, n / 2)[1] > 240, px(n * .55, n / 2)[2] > 240]
  })))
  expect(result).toEqual([64, 256, 512].map(n => [n, n, true, true, 255, 255, true, true]))
  const download = page.waitForEvent('download')
  await page.locator('a[download="large.webp"]').click()
  expect((await download).suggestedFilename()).toBe('large.webp')
  const url = await files.first().getAttribute('src')
  await button(page, 'Clear results').click()
  expect(await page.evaluate(async src => {
    const img = new Image()
    img.src = src!
    return img.decode().then(() => 'loaded', () => 'released')
  }, url)).toBe('released')
  expect(writes).toEqual([])
})

test('ColorPicker supports neutral hues, draft HEX, keyboard and pointer input inside and outside the modal', async ({ page }) => {
  await visit(page)
  await expect(page.locator('input[type=color]')).toHaveCount(0)
  const hex = page.getByLabel('HEX', { exact: true })
  const hue = page.getByRole('slider', { name: 'Hue' })
  const area = page.getByRole('slider', { name: 'Saturation and brightness' })
  await page.locator('#color-picker').getByText('Default').click()
  await expect(hex).toHaveValue('#E48B47')
  await hex.fill('#00ff00')
  await hex.blur()
  await expect(hue).toHaveValue('120')
  for (const text of ['#FFFFFF', '#222222', '#000000']) {
    await hex.fill(text)
    await expect(hue).toHaveValue('120')
  }
  await hex.fill('#D9')
  await expect(hex).toHaveValue('#D9')
  await hex.blur()
  await expect(hex).toHaveValue('#000000')
  await hue.press('ArrowRight')
  await expect(hue).toHaveValue('121')
  await area.press('Shift+ArrowUp')
  await expect(hex).not.toHaveValue('#000000')
  await area.click({ position: { x: 30, y: 24 } })
  const previous = await hex.inputValue()
  await page.mouse.down()
  await page.mouse.move(0, 0, { steps: 4 })
  await page.mouse.up()
  await expect(hex).not.toHaveValue(previous)
  await page.locator('#color-picker h3').click()
  await expect(hex).toHaveCount(0)
  await page.locator('#color-picker').getByText('Custom', { exact: true }).click()
  await expect(hex).toHaveValue('#275561')
  await page.keyboard.press('Escape')
  await expect(hex).toHaveCount(0)
  await open(page, 'Transparent')
  await expect(button(page, 'Transparent').filter({ has: page.locator('svg') })).toHaveCount(1)
  const dark = dialog(page).getByRole('button', { name: 'Dark' })
  await dark.click()
  await expect(dark).toHaveAttribute('aria-pressed', 'true')
  await expect(dark).toHaveCSS('outline-style', 'none')
  await page.keyboard.press('Tab')
  await expect(button(page, 'Custom color')).toHaveCSS('outline-style', 'solid')
  const scroll = await page.evaluateHandle(() => {
    const positions = [window.scrollY]
    const record = () => positions.push(window.scrollY)
    window.addEventListener('scroll', record)
    return { positions, record }
  })
  await page.keyboard.press('Enter')
  await expect(hex).toBeInViewport({ ratio: 1 })
  await expect(area).toBeFocused()
  expect(await scroll.evaluate(({ record, positions }) => {
    window.removeEventListener('scroll', record)
    return new Set([...positions, window.scrollY]).size
  })).toBe(1)
  await hex.fill('#4268cf')
  const image = dialog(page).locator('canvas').locator('..')
  await expect(image).toHaveCSS('background-color', 'rgb(66, 104, 207)')
  await page.keyboard.press('Escape')
  await expect(hex).toHaveCount(0)
  await expect(dialog(page)).toBeVisible()
  await expect(button(page, 'Custom color')).toBeFocused()
  await dialog(page).getByRole('button', { name: 'Transparent' }).click()
  await expect(image).toHaveAttribute('data-checker', 'true')
  await button(page, 'Close').click()
  await expect(dialog(page)).toHaveCount(0)
})

test('Avatar saving is single-flight, retryable and isolated from a subsequent file', async ({ page }) => {
  await visit(page)
  await open(page, 'Transparent')
  const crop = dialog(page).locator(selection)
  await crop.press('Shift+-')
  const state = await crop.getAttribute('style')
  await dialog(page).getByRole('button', { name: 'White' }).click()
  await page.evaluate(() => {
    const native = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      if (type !== 'image/webp') return native.call(this, callback, type, quality)
      document.body.dataset.attempts = String(1 + Number(document.body.dataset.attempts ?? 0))
      window.addEventListener('fail', () => callback(null), { once: true })
      window.addEventListener('resume', () => { HTMLCanvasElement.prototype.toBlob = native }, { once: true })
    }
  })
  const save = button(page, 'Save avatar')
  await save.dblclick()
  await expect(save).toHaveAttribute('aria-busy', 'true')
  await expect(page.locator('body')).toHaveAttribute('data-attempts', '1')
  await page.evaluate(() => window.dispatchEvent(new Event('fail')))
  await expect(dialog(page).getByRole('alert')).toHaveCount(1)
  await expect(crop).toHaveAttribute('style', state!)
  await expect(button(page, 'White')).toHaveAttribute('aria-pressed', 'true')
  await save.click()
  await expect(page.locator('body')).toHaveAttribute('data-attempts', '2')
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await open(page, 'Square')
  await page.evaluate(() => {
    window.dispatchEvent(new Event('resume'))
    window.dispatchEvent(new Event('fail'))
  })
  await expect(dialog(page).getByRole('alert')).toHaveCount(0)
  await save.click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.locator('#editor a[download]')).toHaveCount(3)
})

test('Avatar touch and ColorPicker keep portrait and landscape controls within the viewport', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true })
  try {
    await visit(page)
    await button(page, 'Transparent').tap()
    const modal = dialog(page)
    const crop = modal.locator(selection)
    const corner = modal.locator('[data-corner=se]')
    await corner.waitFor()
    await corner.scrollIntoViewIfNeeded()
    const box = await rect(corner)
    const session = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: number[][]) =>
      session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ id, x, y })) })
    const before = await rect(modal.locator('canvas'))
    await touch('touchStart', [[box.x + 10, box.y + 10]])
    await touch('touchMove', [[box.x - 60, box.y - 60]])
    await touch('touchEnd', [])
    await expect.poll(async () => (await rect(crop)).width).toBeLessThan(before.width - 55)
    const { x, y, width } = await rect(crop)
    await touch('touchStart', [[x + 45, y + 45], [x + 130, y + 130]])
    await touch('touchMove', [[x + 30, y + 30], [x + 150, y + 150]])
    await touch('touchEnd', [])
    expect((await rect(crop)).width).toBe(width)
    expect(await rect(modal.locator('canvas'))).toEqual(before)
    await button(page, 'Custom color').tap()
    const area = page.getByRole('slider', { name: 'Saturation and brightness' })
    await area.tap({ position: { x: 60, y: 40 } })
    await expect(page.getByLabel('HEX')).not.toHaveValue('#E48B47')
    await expect(area).toBeInViewport({ ratio: 1 })
    await expect(page.getByLabel('HEX')).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(375)
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 740, height: 375 })
    await expect(dialog(page).getByText('Your avatar is accessible through a public URL.')).toBeInViewport()
    await expect(button(page, 'Save avatar')).toBeInViewport({ ratio: 1 })
    await button(page, 'Close').tap()
    await expect(modal).toHaveCount(0)
  } finally {
    await page.close()
  }
})

test('Avatar file picker can reopen the same image and releases every decoded bitmap', async ({ page }) => {
  await visit(page)
  const bytes = await page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = c.height = 499
    c.getContext('2d')!.fillRect(0, 0, c.width, c.height)
    const blob = await new Promise<Blob>(resolve => c.toBlob(b => resolve(b!)))
    const close = ImageBitmap.prototype.close
    ImageBitmap.prototype.close = function () {
      document.body.dataset.closed = String(Number(document.body.dataset.closed ?? 0) + 1)
      close.call(this)
    }
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  })
  const file = { name: 'same.png', mimeType: 'image/png', buffer: Buffer.from(bytes) }
  const input = page.locator('#editor input[type=file]')
  await input.setInputFiles({ ...file, buffer: Buffer.from('broken') })
  await expect(page.getByRole('alert')).toContainText('Unable to read')
  await expect(dialog(page)).toHaveCount(0)
  for (let i = 1; i <= 3; i++) {
    const chooser = page.waitForEvent('filechooser')
    await button(page, 'Choose image').click()
    await (await chooser).setFiles(file)
    await expect(dialog(page).locator('[role=button],button')).toHaveCount(2)
    await expect(input).toHaveValue('')
    await button(page, 'Close').click()
    await expect(dialog(page)).toHaveCount(0)
    await expect(page.locator('body')).toHaveAttribute('data-closed', String(i))
  }
})
