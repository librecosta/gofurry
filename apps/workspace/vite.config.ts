import { mkdirSync, writeFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const browsers = ['chrome90', 'edge90', 'firefox90', 'safari15.4', 'ios15.4']

export default defineConfig({
  base: '/workspace/',
  appType: 'mpa',
  plugins: [
    react(),
    process.env.GOFURRY_UPDATE_NOTICES === '1' && {
      name: 'workspace-notice-inputs',
      apply: 'build',
      generateBundle(_, bundle) {
        const modules = Object.values(bundle).flatMap(file => file.type === 'chunk' ? file.moduleIds : [])
        mkdirSync('../../.local', { recursive: true })
        writeFileSync('../../.local/workspace-notice-inputs.json', JSON.stringify(modules))
      },
    },
  ],
  // Keep font subsets as same-origin files under the document's default CSP.
  build: { assetsInlineLimit: 0, target: browsers, cssTarget: browsers, license: { fileName: 'License/dependencies.md' } },
  server: {
    host: '127.0.0.1', port: 17326, strictPort: true,
    headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' },
    fs: { allow: ['.', '../../packages/account', '../../packages/browser'] },
  },
})
