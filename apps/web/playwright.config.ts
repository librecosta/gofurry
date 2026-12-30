import { defineConfig } from '@playwright/test'
import { webFixtureConfig } from './tests/web-fixture-config'
export default defineConfig({
  testDir: './tests',
  testMatch: ['community.spec.ts', 'support.spec.ts', 'notifications.spec.ts', 'compatibility.spec.ts', 'live-account.spec.ts', 'workspace.spec.ts', 'guide.spec.ts', 'folders.spec.ts', 'uploads.spec.ts', 'images.spec.ts', 'runtime.spec.ts', 'governance.spec.ts', 'start.spec.ts', 'search-platforms.spec.ts', 'start-search-catalog.spec.ts', 'start-suggestions.spec.ts', 'start-weather.spec.ts', 'start-cities.spec.ts', 'start-weather-ux.spec.ts', 'start-quick-access.spec.ts', 'start-homepage.spec.ts', 'start-widgets.spec.ts'],
  use: { baseURL: 'http://127.0.0.1:17320', browserName: 'chromium', channel: process.env.PLAYWRIGHT_CHANNEL },
  webServer: {
    command: 'node .output/server/index.mjs',
    url: 'http://127.0.0.1:17320/readyz',
    env: { PORT: '17320', HOST: '127.0.0.1', NODE_ENV: 'production', GOFURRY_WEB_CONFIG_FILE: webFixtureConfig() },
    reuseExistingServer: process.env.GOFURRY_USE_RUNNING_WEB === '1',
  },
})
