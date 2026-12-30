import { expect, test } from '@playwright/test'

test('community routes keep personal data out of HTML and submissions require login', async ({ page }) => {
  await page.route('**/api/v1/me', route => route.fulfill({ json: { authenticated: false } }))
  for (const path of ['/contributions', '/my-reviews', '/submit?kind=game']) {
    const response = await page.goto(path)
    expect(response?.headers()['cache-control']).toContain('private')
    expect(await response?.text()).not.toMatch(/session_tag|avatar_prefix|gf_session/)
    await expect(page.getByRole('main').getByRole('button', { name: path.startsWith('/submit') ? 'Sign in to continue' : 'Sign in', exact: true })).toBeVisible()
    await expect(page.locator('textarea')).toHaveCount(0)
  }
})

test('personal reviews hide spoilers and keep the review revision when clearing the text', async ({
  page,
}) => {
  await page.route('**/api/v1/me', route =>
    route.fulfill({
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
  const target = { kind: 'game', id: '0123456789abcdef', slug: 'sample', name: 'Sample' }
  const original = {
    id: '2222222222222222',
    target,
    body: 'The hidden ending',
    spoiler: true,
    positive: false,
    status: 'published',
    revision: 7,
    created: '2026-12-01T00:00:00Z',
  }
  let saved = false
  await page.route('**/community-data', route => {
    const request = route.request()
    expect(request.headers()['x-gofurry-session']).toBe('active')
    const data = request.postDataJSON()
    if (data.action === 'save') {
      expect(data).toMatchObject({
        id: original.id,
        kind: 'game',
        target: target.id,
        body: '',
        spoiler: false,
        positive: true,
        revision: 7,
      })
      saved = true
      return route.fulfill({ json: { id: original.id } })
    }
    return route.fulfill({
      json: {
        all: 1,
        yes: saved ? 1 : 0,
        total: 1,
        base: '',
        items: [saved ? { ...original, positive: true, body: '', spoiler: false, revision: 8 } : original],
        more: false,
      },
    })
  })
  await page.goto('/my-reviews')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(button('Show review')).toBeVisible()
  await expect(page.getByText(original.body)).toHaveCount(0)
  await button('Show review').click()
  await expect(page.getByText(original.body)).toBeVisible()
  await button('Hide').click()
  await button('Edit').click()
  await page.getByRole('radio', { name: 'Recommended', exact: true }).click()
  await page.locator('textarea').fill('')
  await button('Save').click()
  await expect(page.locator('article').getByText('Recommended', { exact: true })).toBeVisible()
  await expect(button('Show review')).toHaveCount(0)
  expect(saved).toBe(true)
})

test('submission uses the selected kind and remembers only the signed account preference', async ({
  page,
}) => {
  await page.route('**/api/v1/me', route =>
    route.fulfill({
      json: {
        authenticated: true,
        uid: 86522222,
        session_tag: 'active',
        display_name: 'QA',
        avatar: null,
        membership: { effective_tier: 'free' },
      },
    }),
  )
  await page.route('**/community-data', route => {
    const payload = route.request().postDataJSON()
    if (payload.action === 'settings') return route.fulfill({ json: { credit: false } })
    expect(payload).toMatchObject({
      action: 'submit',
      kind: 'site',
      identifier: 'https://example.org',
      rating: 'sfw',
      credit: true,
    })
    return route.fulfill({
      json: { duplicate: { kind: 'site', id: '0123456789abcdef', slug: 'sample', name: 'Sample' } },
    })
  })
  await page.goto('/submit?kind=site')
  await page.getByLabel('Site URL').fill('https://example.org')
  await page.getByRole('combobox', { name: 'Content rating' }).click()
  await page.getByRole('option', { name: 'SFW', exact: true }).click()
  await page.locator('textarea').fill('A gallery for furry artists.')
  const credit = page.getByRole('checkbox', { name: /Show my contributor identity publicly/ })
  await expect(credit).not.toBeChecked()
  await credit.click()
  await page.getByRole('button', { name: 'Submit', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Suggest a correction' })).toHaveAttribute(
    'href',
    '/submit?kind=site_fix&target=0123456789abcdef',
  )
})
