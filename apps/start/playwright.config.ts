import { defineConfig } from '@playwright/test'

const dev = 'http://127.0.0.1:17323/start/'
const preview = 'http://127.0.0.1:17325/start/'

export default defineConfig({
  testDir: './tests',
  use: { baseURL: preview, reducedMotion: 'reduce', locale: 'en-US' },
  webServer: [
    { command: 'pnpm dev', url: dev, reuseExistingServer: !process.env.CI },
    { command: 'pnpm preview', url: preview, reuseExistingServer: !process.env.CI },
  ],
})
