import {resolve} from 'node:path'
import { webFixtureConfig } from '../../../../apps/web/tests/web-fixture-config'

// Run from apps/web. Do not send test traffic to the development API.
const port = 17543
const baseURL = 'http://127.0.0.1:' + port
export default {
  testDir: resolve('tests'),
  testMatch: ['support.spec.ts', 'notifications.spec.ts', 'workspace.spec.ts', 'folders.spec.ts', 'uploads.spec.ts', 'images.spec.ts'],
  workers: 1,
  use: { baseURL, browserName: 'chromium', channel: process.env.PLAYWRIGHT_CHANNEL },
  outputDir: resolve('../../.local/a1-browser/regression'),
  webServer: {
    cwd: process.cwd(),
    command: 'node .output/server/index.mjs',
    url: baseURL + '/readyz',
    env: { PORT: String(port), HOST: '127.0.0.1', NODE_ENV: 'production', GOFURRY_WEB_CONFIG_FILE: webFixtureConfig('http://127.0.0.1:17544') },
    reuseExistingServer: false,
  },
}
