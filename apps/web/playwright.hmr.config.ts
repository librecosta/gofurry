import { defineConfig } from '@playwright/test'
import { webFixtureConfig } from './tests/web-fixture-config'
const port = Number(process.env.PLAYWRIGHT_HMR_PORT ?? 17320)
const baseURL = `http://127.0.0.1:${port}`
export default defineConfig({
  testDir: './tests',
  testMatch: [
    'hmr.spec.ts',
    'popover.hmr.spec.ts',
    'select.hmr.spec.ts',
    'combobox.hmr.spec.ts',
    'multi-select.hmr.spec.ts',
    'dialog.hmr.spec.ts',
    'drawer.hmr.spec.ts',
    'feedback.hmr.spec.ts',
    'navigation.hmr.spec.ts',
    'sidebar.hmr.spec.ts',
    'tree.hmr.spec.ts',
    'tree-picker.hmr.spec.ts',
    'pagination.hmr.spec.ts',
    'data-display.hmr.spec.ts',
    'workspace-avatar.hmr.spec.ts',
    'progress.hmr.spec.ts',
    'loading.hmr.spec.ts',
    'content-states.hmr.spec.ts',
    'list.hmr.spec.ts',
    'list-selection.hmr.spec.ts',
    'table.hmr.spec.ts',
    'table-interaction.hmr.spec.ts',
    'inspector.hmr.spec.ts',
    'page-header.hmr.spec.ts',
    'avatar.spec.ts',
    'account.spec.ts',
  ],
  workers: 1,
  use: { baseURL, browserName: 'chromium', channel: process.env.PLAYWRIGHT_CHANNEL },
  webServer: {
    command: `pnpm exec vite --port ${port} --strictPort`,
    url: `${baseURL}/readyz`,
    env: { GOFURRY_WEB_CONFIG_FILE: webFixtureConfig() },
    reuseExistingServer: false,
  },
})
