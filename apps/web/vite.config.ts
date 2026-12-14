import { fileURLToPath } from 'node:url'
import { catalogVisitor, devReadClientHeader, webConfig } from './src/web-config.server.ts'
import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import react from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'

export default defineConfig(({ command }) => {
  if (command === 'serve') process.env.GOFURRY_WEB_CONFIG_FILE ??= fileURLToPath(new URL('./config.yaml', import.meta.url))
  return {
    server: {
      host: '127.0.0.1', port: 17320, strictPort: true,
      // Vite replaces its defaults when deny is set. Keep them and exclude private configuration.
      fs: { deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**', '*.{yaml,yml}'] },
    },
    plugins: [
      {
        name: 'gofurry-catalog-dev-ingress',
        apply: 'serve',
        enforce: 'pre',
        configureServer(server) {
          // The Nitro dev worker receives requests over an internal proxy.
          // Capture the visitor at the public dev listener before that hop.
          server.middlewares.use((req, _res, next) => {
            // Nitro serializes the request's raw header list at the worker hop.
            for (let index = req.rawHeaders.length - 2; index >= 0; index -= 2) {
              if (req.rawHeaders[index].toLowerCase() === devReadClientHeader) req.rawHeaders.splice(index, 2)
            }
            delete req.headers[devReadClientHeader]
            const forwarded = req.headers['x-forwarded-for']
            const visitor = catalogVisitor(req.socket.remoteAddress, typeof forwarded === 'string' ? forwarded : undefined)
            if (visitor) {
              req.rawHeaders.push(devReadClientHeader, visitor)
              req.headers[devReadClientHeader] = visitor
            }
            next()
          })
        },
      },
      tanstackStart(),
      nitro({ preset: 'node-server', plugins: ['./server/plugins/log.ts'],
        routeRules: command === 'serve' ? {
          '/api/**': { proxy: webConfig().api_origin + '/api/**' },
          '/api/v1/preferences/content': { proxy: false },
          '/api/v1/sites/directory': { proxy: false },
          '/api/v1/sites/random': { proxy: false },
          '/api/v1/games/collections': { proxy: false },
          '/api/v1/games/directory': { proxy: false },
          '/api/v1/games/random': { proxy: false },
          '/api/v1/games/rankings/players': { proxy: false },
          '/api/v1/games/rankings/market': { proxy: false },
          '/api/v1/advertising': { proxy: false },
          '/api/v1/advertising/interactions': { proxy: false },
          '/api/v1/sites/*/interactions': { proxy: false },
          '/api/v1/games/*/interactions': { proxy: false },
        } : {},
      }),
      react(),
    ],
  }
})
