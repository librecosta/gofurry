import { mkdirSync, writeFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { build, defineConfig } from 'vite'

const browsers = ['chrome90', 'edge90', 'firefox90', 'safari15.4', 'ios15.4']

// Keep the pre-paint script synchronous without duplicating navigation or layout rules.
async function bootstrap() {
  const result = await build({
    configFile: false, publicDir: false, logLevel: 'silent',
    build: {
      write: false, target: browsers, minify: true,
      lib: { entry: fileURLToPath(new URL('./src/bootstrap.ts', import.meta.url)), name: 'start', formats: ['iife'] },
    },
  })
  const output = Array.isArray(result) ? result[0] : result
  if (!('output' in output)) throw new Error('Start bootstrap was not built')
  return output.output[0].code
}

export default defineConfig({
  base: '/start/',
  optimizeDeps: { entries: ['index.html', 'src/lab/gallery.tsx', 'src/ui/start-liquid.tsx'] },
  appType: 'mpa',
  plugins: [
    react(),
    {
      name: 'start-bootstrap',
      async transformIndexHtml(html) {
        const code = await bootstrap()
        return html.replace('/* start-bootstrap */', () => code)
      },
    },
    process.env.GOFURRY_UPDATE_NOTICES === '1' && {
      name: 'start-notice-inputs',
      apply: 'build',
      generateBundle(_, bundle) {
        const modules = Object.values(bundle).flatMap(file => file.type === 'chunk' ? file.moduleIds : [])
        // Keep local module paths outside both public builds.
        mkdirSync('../../.local', { recursive: true })
        writeFileSync('../../.local/start-notice-inputs.json', JSON.stringify(modules))
      },
    },
    {
      name: 'start-gallery',
      apply: 'serve',
      configureServer(server) {
        const base = server.config.base
        server.middlewares.use((req, _res, next) => {
          if (req.url?.split('?')[0] === base + 'lab/ui/') req.url = base + 'index.html'
          next()
        })
      },
    },
  ],
  build: { target: browsers, cssTarget: browsers, license: { fileName: 'License/dependencies.md' } },
  server: {
    host: '127.0.0.1', port: 17323, strictPort: true,
    // Keep files from sibling applications outside the dev server's public scope.
    fs: { allow: ['.', '../../packages/account', '../../packages/browser'] },
  },
  preview: { host: '127.0.0.1', port: 17325, strictPort: true },
})
