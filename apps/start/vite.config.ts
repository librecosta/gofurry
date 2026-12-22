import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const browsers = ['chrome90', 'edge90', 'firefox90', 'safari15.4', 'ios15.4']

export default defineConfig(({ command, mode }) => {
  const integrated = command === 'serve' && mode === 'integrated'
  return {
    base: integrated ? '/lab/start-next/' : '/start/',
    cacheDir: integrated ? 'node_modules/.vite-integrated' : 'node_modules/.vite',
    optimizeDeps: { entries: ['index.html', 'src/lab/gallery.tsx', 'src/ui/start-liquid.tsx'] },
    appType: 'mpa',
    plugins: [
      react(),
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
      hmr: integrated ? { host: '127.0.0.1', clientPort: 17326 } : undefined,
      host: '127.0.0.1', port: integrated ? 17326 : 17323, strictPort: true,
      // Keep files from sibling applications outside the dev server's public scope.
      fs: { allow: ['.', '../../packages/account'] },
    },
    preview: { host: '127.0.0.1', port: 17325, strictPort: true },
  }
})
