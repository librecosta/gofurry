import { test, expect } from '@playwright/test'

const id = '0123456789abcdef'
const base = '/api/v1/support'
const item = {
  id,
  number: 10428,
  title: 'Support on mobile',
  created: '2026-10-12T03:00:00Z',
  updated: '2026-10-12T03:10:00Z',
  category: 'bug',
  status: 'waiting',
  revision: 2,
  unread: true,
}
const thread = {
  ...item,
  publisher: { id: 'gofurry', zh: 'GoFurry 官方', en: 'GoFurry Official' },
  history: [
    {
      id: '2',
      status: 'waiting',
      previous: 'open',
      official: true,
      at: item.updated,
      body: 'Which browser?',
      files: [],
    },
    {
      id: '1',
      status: 'open',
      previous: null,
      official: false,
      at: item.created,
      body: 'Narrow window',
      files: [],
    },
  ],
}
test('private guest credential stays out of URLs and a retry reuses the original intent', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 760 })
  await page.route('**/api/v1/me', (r) => r.fulfill({ json: { authenticated: false } }))
  let credential = '',
    token = '',
    tries = 0,
    uploads = 0
  await page.route('**/api/v1/support**', (r) => {
    const req = r.request()
    const header = req.headers()['x-gofurry-guest']
    expect(header).toHaveLength(43)
    if (!credential) credential = header!
    expect(header).toEqual(credential)
    expect(req.url()).not.toContain(credential)
    if (req.url().endsWith('/files')) {
      uploads++
      return r.fulfill({ json: { id: '018e8771-f56b-7000-8000-000000000001' } })
    }
    const data = req.postDataJSON()
    if (data.action === 'view') return r.fulfill({ json: thread })
    expect(data.files).toHaveLength(0)
    expect(data.page).toBe('')
    if (!tries++) {
      token = data.token
      return r.abort('failed')
    }
    expect(data.token).toBe(token)
    return r.fulfill({ json: item })
  })
  await page.goto('/support?from=' + encodeURIComponent('/workspace/gallery/?token=secret#private'))
  await expect(page.getByLabel('Related GoFurry page (optional)')).toHaveValue('')
  await page.getByLabel('Title', { exact: true }).fill(item.title)
  await page.getByLabel('Description', { exact: true }).fill('Narrow window')
  await expect(page.locator('form input[type=file]')).toHaveCount(0)
  const submit = page.getByRole('button', { name: 'Submit feedback' })
  await submit.click()
  await expect(page.getByRole('alert').filter({ hasText: 'Try again' })).toBeVisible()
  await submit.click()
  await expect(page.getByText('Feedback sent #10428')).toBeVisible()
  expect(uploads).toBe(0)
  await page.getByRole('link', { name: /View ticket/ }).click()
  await expect(page.getByText('Which browser?')).toBeVisible()
  expect(page.url()).toMatch(/\/support\/tickets\/0123456789abcdef$/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
test('personal queue and official reply use the signed session', async ({ page }) => {
  await page.route('**/api/v1/me', (r) =>
    r.fulfill({
      json: {
        authenticated: true,
        uid: 86522222,
        display_name: 'QA',
        session_tag: 'active',
        avatar: null,
        membership: { effective_tier: 'free' },
      },
    }),
  )
  await page.route('**/api/v1/me/notifications**', (r) => r.fulfill({ json: { unread: false, items: [] } }))
  let reply = ''
  let filter: { q: string; kind?: string } | undefined
  await page.route('**/api/v1/support/files', r=>{
  const data=r.request().postDataBuffer()!
  expect(data.subarray(8,12).toString()).toBe('WEBP')
  expect(data.length).toBeLessThanOrEqual(1048576)
  expect(data.includes(Buffer.from('ICCP'))).toBe(false)
  return r.fulfill({json:{id:'018e8771-f56b-7000-8000-000000000001'}})
  })
  await page.route('**' + base, (r) => {
    const req = r.request()
    expect(req.headers()['x-gofurry-session']).toEqual('active')
    expect(req.headers()['x-gofurry-guest']).toBeUndefined()
    const data = req.postDataJSON()
    if (data.action === 'reply') {
      expect(data.files).toHaveLength(1); reply = data.body
      expect(data.revision).toBe(2)
      return r.fulfill({ json: item })
    }
    if (!data.id) filter = { q: data.q, kind: data.kind }
    return r.fulfill({ json: data.id ? thread : { items: [item], total: 1, more: false } })
  })
  await page.goto('/zh/support/tickets')
  await page.getByRole('button', { name: '知道了' }).click()
  await expect(page).toHaveURL(/\/zh\/account\/tickets$/)
  await expect(page.locator('main form + *')).toHaveCSS('margin-block-start', '16px')
  await page.getByRole('tab', { name: '反馈' }).click()
  const search = page.getByRole('searchbox', { name: '搜索工单' })
  await search.fill('10428')
  await search.press('Enter')
  await expect.poll(() => filter).toEqual({ q: '10428', kind: 'feedback' })
  await expect(page).toHaveURL(/\/zh\/account\/tickets\?kind=feedback$/)
  await page.getByRole('link', { name: /10428/ }).click()
  await expect(page.getByText('GoFurry 官方')).toBeVisible()
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 5120
    return canvas.toDataURL().split(',')[1]
  })
  await page.locator('form input[type=file]').setInputFiles({name:'screen.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')})
  const preview = page.getByRole('button', { name: '图片附件 1' })
  await preview.click()
  const image = page.getByRole('dialog').locator('img')
  await image.evaluate((el: HTMLImageElement) => el.decode())
  expect(await image.evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight])).toEqual([410, 4096])
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByLabel('补充信息', { exact: true }).fill('Chromium')
  await page.getByRole('button', { name: '发送回复' }).click()
  await expect.poll(() => reply).toBe('Chromium')
  await page.getByRole('button', { name: '返回', exact: true }).click()
  await expect(search).toHaveValue('10428')
  await expect(page.getByRole('tab', { name: '反馈' })).toHaveAttribute('aria-selected', 'true')
})

test('locked links expose no reports or media before a successful visit', async ({page})=>{
 const proof='opaque-only'
 let media=0
 await page.addInitScript(()=>{localStorage.setItem('gf-share-language','en')})
 await page.route('**/api/v1/me',r=>r.fulfill({json:{authenticated:false}}))
 await page.route('**/shared-access',r=>r.fulfill({json:r.request().postDataJSON().action==='preview'?{items:[]}:r.request().postDataJSON().password==='valid'
  ? {report:proof,total:1,items:[{id:'test',grant:'thumbnail',width:800,height:600,mime:'image/webp'}],download:'view',endpoint:'/shared-media'}
  : {gate:'password'}}))
 await page.route('**/shared-media',r=>{media++;return r.abort()})
 await page.route('**/api/v1/support',r=>{
 const req=r.request()
 expect(req.headers()['x-gofurry-guest']).toHaveLength(43)
 expect(req.headers()['referer']).toBeUndefined()
 expect(req.postDataJSON()).toMatchObject({kind:'report',category:'spam',target:proof})
 expect(req.postData()).not.toContain('/s/')
 return r.fulfill({json:{id:'0123456789abcdef',number:10700}})
 })
 await page.setViewportSize({width:360,height:800})
 await page.goto('/s/'+'f'.repeat(52))
 await expect(page.getByRole('button',{name:'Report this image'})).toHaveCount(0)
 await expect(page.getByRole('button',{name:'More actions'})).toHaveCount(0)
 await expect(page.getByRole('button',{name:'Report link'})).toHaveCount(0)
 expect(media).toBe(0)
 await page.getByLabel('Password',{exact:true}).fill('valid')
 await page.getByRole('button',{name:'Continue'}).click()
 await page.getByRole('button',{name:'More actions'}).click()
 await expect(page.getByRole('menuitem')).toHaveCount(1)
 await page.getByRole('menuitem',{name:'Report link'}).click()
 const d=page.getByRole('dialog')
 await d.getByRole('combobox').click()
 await page.getByRole('option',{name:/Spam/}).click()
 await d.getByRole('button',{name:'Submit report'}).click()
 await expect(d.getByRole('link',{name:'View ticket'})).toHaveAttribute('href','/support/tickets/0123456789abcdef')
 expect(await d.locator('code').innerText()).toHaveLength(43)
 expect(await d.evaluate(e=>e.scrollWidth<=e.clientWidth)).toBeTruthy()
})
