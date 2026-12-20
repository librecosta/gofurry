import { expect, test, type Page } from '@playwright/test'

const gallery = '/lab/ui/main?section=avatars'
const imageModule = '/src/main/ui/avatar/image.ts'
const cropModule = '/src/main/ui/avatar/crop.ts'
const stage = '#editor canvas[tabindex]'

async function visit(page: Page) {
  await page.goto(gallery + '#editor')
  await page.locator(stage).waitFor()
  const consent = page.getByRole('button', { name: 'Got it', exact: true })
  if (await consent.isVisible()) await consent.click()
}

test('Avatar sizes, shapes, accessible names and failures survive hydration', async ({ page }) => {
  await visit(page)
  const matrix = page.locator('#sizes [data-shape]')
  expect(await matrix.evaluateAll(items => items.slice(0, 9).map(i => i.clientWidth)))
    .toEqual([24, 32, 40, 48, 64, 96, 112, 128, 256])
  await expect(page.locator('#wolves').getByRole('img')).toHaveCount(3)
  await expect(matrix.first()).toHaveAttribute('aria-hidden', 'true')
  const photo = matrix.nth(10).locator('img')
  await expect(photo).toHaveAttribute('data-state', 'loaded')
  await expect(photo).toHaveAttribute('sizes', '64px')
  await expect(photo).toHaveAttribute('srcset', / 64w, .* 256w, .* 512w$/)
  await expect(matrix.nth(11).locator('img')).toHaveAttribute('data-state', 'loaded')
  const failed = matrix.last().locator('img')
  await expect(failed).toHaveAttribute('src', /grey\.svg/)
  await failed.dispatchEvent('error')
  await expect(failed).not.toHaveAttribute('srcset')
  for (const [name, radius] of [['Square', '0px'], ['Soft square', '22%'], ['Circle', '50%']]) {
    await page.locator('#sizes').getByRole('radio', { name, exact: true }).click()
    await expect(matrix.first()).toHaveCSS('border-radius', radius)
  }
})

test('Avatar geometry keeps a movable focal point and permits margins on either axis', async ({ page }) => {
  await visit(page)
  const results = await page.evaluate(async path => {
    const { fill, fit, minimum, transform } = await import(path) as typeof import('../src/main/ui/avatar/crop')
    return [[800, 400], [400, 800], [512, 512], [128, 4096]].map(([width, height]) => {
      const size = { width, height }
      const at = { x: .75, y: .25 }
      const zoomed = transform(size, fill, 2, at)
      const moved = transform(size, fill, .25, fill, at)
      const limit = transform(size, fill, 0, fill, { x: 200, y: -100 })
      return [fit(size), zoomed.x, zoomed.y, moved.x, moved.y, limit.zoom === minimum(size),
        limit.x - width / Math.min(width, height) * limit.zoom / 2 < 1,
        limit.y + height / Math.min(width, height) * limit.zoom / 2 > 0]
    })
  }, cropModule)
  expect(results).toEqual([.5, .5, 1, 1 / 32].map(fit => [fit, .25, .75, .75, .25, true, true, true]))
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
        const bitmap = await openAvatar(blob, new AbortController().signal)
        results.push([bitmap.width, bitmap.height])
        bitmap.close()
      } catch (err) { results.push(issueOf(err, 'corrupt')) }
    }
    return results
  }, imageModule)
  expect(result).toEqual([[320, 128], [320, 128], [320, 128], [128, 320], 'animated', 'animated',
    'animated', 'format', 'corrupt', 'pixels', 'small', 'format', 'bytes'])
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
    g.clearRect(70, 170, 60, 60)
    const bitmap = await createImageBitmap(c)
    const encode = (color = '') => encodeAvatar(bitmap, { x: .3, y: .5, zoom: .5 }, color, new AbortController().signal)
    const pixels = []
    for (const color of ['', '#ffffff', '#30343b', '#118877']) {
      for (const file of Object.values(await encode(color))) {
        const img = await createImageBitmap(file)
        c.width = c.height = img.width
        g.drawImage(img, 0, 0)
        const pixel = (x: number) => Array.from(g.getImageData(c.width * x, c.width / 2, 1, 1).data)
        pixels.push([img.width, img.height, file.type, pixel(.12)[0] > 230, pixel(.3)[3], pixel(.9)[3], pixel(.9)[1]])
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
    expect(sample.slice(0, 6)).toEqual([n, n, 'image/webp', true, a, a])
    expect(Math.abs(Number(sample[6]) - [0, 255, 52, 136][Math.floor(i / 3)])).toBeLessThan(6)
  }
  expect(result.pixels).toHaveLength(12)
  expect(result.errors).toEqual([['encode', 1], ['encode', 1], ['encode', 1], ['limit', 4]])
})

test('Avatar editor supports fine positioning, reset and local download without uploads', async ({ page }) => {
  await visit(page)
  const requests: string[] = []
  page.on('request', req => { if (req.method() !== 'GET') requests.push(req.method()) })
  const editor = page.locator('#editor')
  const button = (name: string) => editor.getByRole('button', { name, exact: true })
  const canvas = page.locator(stage)
  const zoom = editor.getByRole('slider')
  const edge = () => canvas.evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(384, 8, 1, 1).data[3])
  await button('Fit').click()
  await expect(zoom).toHaveAttribute('aria-valuetext', '62.5%')
  await expect.poll(edge).toBe(0)
  await button('White').click()
  await expect.poll(edge).toBe(255)
  await button('Transparent').click()
  await expect.poll(edge).toBe(0)
  const pixels = () => canvas.evaluate((c: HTMLCanvasElement) =>
    Array.from(c.getContext('2d')!.getImageData(0, 384, c.width, 1).data))
  const before = await pixels()
  await editor.getByRole('switch').click()
  expect(await pixels()).toEqual(before)
  await canvas.press('Shift+ArrowUp')
  await canvas.press('Shift+ArrowUp')
  await expect.poll(edge).toBe(255)
  await button('Fill').click()
  await expect(zoom).toHaveAttribute('aria-valuetext', '100%')
  await zoom.press('ArrowLeft')
  await expect(zoom).not.toHaveAttribute('aria-valuetext', '100%')
  await canvas.hover()
  const y = await page.evaluate(() => scrollY)
  await page.mouse.wheel(0, 240)
  await expect.poll(edge).toBe(0)
  expect(await page.evaluate(() => scrollY)).toBe(y)
  const box = (await canvas.boundingBox())!
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y - 5, { steps: 5 })
  await page.mouse.up()
  await expect.poll(edge).toBe(255)
  await page.setViewportSize({ width: 768, height: 1024 })
  expect(await edge()).toBe(255)
  await button('Reset').click()
  await expect(zoom).toHaveAttribute('aria-valuetext', '100%')
  await expect(editor.getByRole('switch')).toBeChecked()
  await button('Fit').click()
  await button('Create WebP files').click()
  await expect(editor.getByText('Within limit')).toHaveCount(3)
  const outputs = editor.locator('img')
  await expect.poll(() => outputs.evaluateAll(nodes => nodes.map(node => {
    const img = node as HTMLImageElement
    return [img.naturalWidth, img.naturalHeight]
  })))
    .toEqual([[64, 64], [256, 256], [512, 512]])
  const link = editor.locator('a[download="large.webp"]')
  const url = await link.getAttribute('href')
  const download = page.waitForEvent('download')
  await link.click()
  expect((await download).suggestedFilename()).toBe('large.webp')
  await button('Clear results').click()
  expect(await page.evaluate(async src => {
    const img = new Image()
    img.src = src!
    return img.decode().then(() => 'loaded', () => 'released')
  }, url)).toBe('released')
  expect(requests).toEqual([])
})

test('Avatar rapid selection, cancellation and repeated opens release stale bitmaps', async ({ page }) => {
  await visit(page)
  const editor = page.locator('#editor')
  await page.evaluate(() => {
    const native = ImageBitmap.prototype.close
    ImageBitmap.prototype.close = function () {
      document.body.dataset.closed = String(1 + Number(document.body.dataset.closed ?? 0))
      native.call(this)
    }
  })
  async function select(widths: number[]) {
    await editor.locator('input[type=file]').evaluate(async (node: HTMLInputElement, widths) => {
      for (const width of widths) {
        const c = document.createElement('canvas')
        c.width = width
        c.height = 300
        const file = await new Promise<Blob>(resolve => c.toBlob(b => resolve(b!)))
        const dt = new DataTransfer()
        dt.items.add(new File([file], 'same.png'))
        node.files = dt.files
        node.dispatchEvent(new Event('change', { bubbles: true }))
      }
    }, widths)
  }
  await select([512, 300])
  await expect(editor.getByText('300 × 300 px')).toBeVisible()
  await expect(editor.getByText(/sharper avatar/)).toBeVisible()
  await editor.getByText('Cancel', { exact: true }).click()
  await select([300])
  await expect(editor.getByText('300 × 300 px')).toBeVisible()
  await editor.getByText('Cancel', { exact: true }).click()
  expect(Number(await page.locator('body').getAttribute('data-closed'))).toBeGreaterThanOrEqual(3)
  await editor.locator('input[type=file]').setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('broken') })
  await expect(editor.getByRole('alert')).toContainText('Unable to read')
  await editor.getByText('Use sample').click()
  await expect(page.locator(stage)).toBeVisible()
})

test('Avatar export cannot publish a stale result after cancel or unmount', async ({ page }) => {
  await visit(page)
  await page.evaluate(() => {
    const native = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (callback, mime, quality) {
      if (mime !== 'image/webp') return native.call(this, callback, mime, quality)
      native.call(this, blob => {
        document.body.dataset.pending = 'yes'
        window.addEventListener('finish', () => {
          delete document.body.dataset.pending
          callback(blob)
        }, { once: true })
      }, mime, quality)
    }
  })
  const editor = page.locator('#editor')
  for (const leave of [false, true]) {
    await editor.getByRole('button', { name: 'Create WebP files', exact: true }).click()
    await expect(page.locator('body')).toHaveAttribute('data-pending', 'yes')
    if (leave) await page.getByRole('link', { name: 'Colors', exact: true }).click()
    else await editor.getByText('Cancel', { exact: true }).click()
    await expect(page.locator(stage)).toHaveCount(0)
    await page.evaluate(() => window.dispatchEvent(new Event('finish')))
    await expect(page.locator('body')).not.toHaveAttribute('data-pending')
    await expect(editor.getByRole('alert')).toHaveCount(0)
    await expect(editor.locator('[download]')).toHaveCount(0)
    if (!leave) await editor.getByText('Use sample').click()
  }
})

test('Avatar multi-touch zoom stays in the square without scrolling', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  try {
    await visit(page)
    await page.locator(stage).evaluate(node => node.scrollIntoView({ block: 'center' }))
    const box = (await page.locator(stage).boundingBox())!
    const y = await page.evaluate(() => scrollY)
    const session = await page.context().newCDPSession(page)
    const points = (n: number) => [-n, n].map((d, id) => ({ id, x: box.x + box.width / 2 + d, y: box.y + box.height / 2 }))
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(40) })
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(80) })
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(page.locator('#editor').getByRole('slider')).toHaveAttribute('aria-valuetext', '200%')
    expect(await page.evaluate(() => scrollY)).toBe(y)
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
  } finally {
    await page.close()
  }
})
