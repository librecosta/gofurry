import { expect, type APIRequestContext } from '@playwright/test'
import { mainContentEndpoint, type MainContentPreference } from '../src/content-preference'
import { contentAccessVersion } from '../src/content-preference'

export async function setContentMode(request: APIRequestContext, origin: string, mode: MainContentPreference) {
  const response = await request.post(origin + mainContentEndpoint, {
    headers: { Origin: origin },
    data: mode === 'SFW' ? { mode } : { mode, ageConfirmed: true, termsAccepted: true, termsID: contentAccessVersion },
  })
  expect(response.status()).toBe(204)
}
