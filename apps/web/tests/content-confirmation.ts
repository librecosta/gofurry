import { expect, type APIRequestContext, type BrowserContext } from '@playwright/test'
import { mainContentEndpoint, type MainContentPreference } from '../src/content-preference'
import { contentAccessVersion } from '../src/content-preference'

// The catalog fixture has no Identity service. Model the anonymous /me
// response without intercepting content decisions or restricted API reads.
export async function guestAccount(context: BrowserContext, origin: string) {
  await context.route(origin + '/api/v1/me', route => route.fulfill({
    headers: { 'Cache-Control': 'private, no-store' },
    json: { authenticated: false },
  }))
}

export async function setContentMode(request: APIRequestContext, origin: string, mode: MainContentPreference) {
  const response = await request.post(origin + mainContentEndpoint, {
    headers: { Origin: origin },
    data: mode === 'SFW' ? { mode } : { mode, ageConfirmed: true, termsAccepted: true, termsID: contentAccessVersion },
  })
  expect(response.status()).toBe(204)
}
