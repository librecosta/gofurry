import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  outputDir: './playwright-report/catalog',
  testMatch: process.env.CATALOG_CALENDAR_ONLY === '1' ? ['games-calendar.spec.ts']
    : ['catalog.spec.ts', 'main-navigation.spec.ts', 'content-confirmation.spec.ts', 'yearbook.spec.ts', 'navigation.spec.ts', 'games-channel.spec.ts', 'game-profile.spec.ts'],
  workers: 1,
  use: { browserName: 'chromium', channel: process.env.PLAYWRIGHT_CHANNEL },
})
