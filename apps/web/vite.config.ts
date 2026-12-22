import { request } from 'node:http'
import { fileURLToPath } from 'node:url'
import { catalogVisitor, devReadClientHeader, isLoopbackHostname, webConfig } from './src/web-config.server.ts'
import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import react from '@vitejs/plugin-react'
import { distributionNotices } from './server/distribution-notices.ts'
import { nitro } from 'nitro/vite'

// Only the browser bundle targets the minimum engines. Keep Nitro and SSR on Node.
const browsers = ['chrome90', 'edge90', 'firefox90', 'safari15.4', 'ios15.4']

export default defineConfig(({ command }) => {
  if (command === 'serve') process.env.GOFURRY_WEB_CONFIG_FILE ??= fileURLToPath(new URL('./config.yaml', import.meta.url))
  const dev = command === 'serve' ? webConfig() : undefined
  const host = dev?.public_origin && new URL(dev.public_origin).hostname
  const localAPI = dev?.api_origin.startsWith('http:') && isLoopbackHostname(new URL(dev.api_origin).hostname)
    ? dev.api_origin : undefined
  return {
    // Vite finalizes extracted styles using the shared CSS build options.
    build: { cssTarget: browsers },
    environments: { client: { build: { target: browsers } } },
    server: {
      host: host && isLoopbackHostname(host) && host.startsWith('127.') ? host : '127.0.0.1', port: 17320, strictPort: true,
      // Vite replaces its defaults when deny is set. Keep them and exclude private configuration.
      fs: { deny: ['.env', '.env.*', '**/.dev.vars*', '**/.local/**', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**', '*.{yaml,yml}'] },
    },
    plugins: [
      {
        name: 'gofurry-catalog-dev-ingress',
        apply: 'serve',
        enforce: 'pre',
        configureServer(server) {
          // The Nitro dev worker receives requests over an internal proxy.
          // Capture the visitor at the public dev listener before that hop.
          server.middlewares.use((req, res, next) => {
            // Serve the parallel Start client before Nitro normalizes trailing slashes.
            // Never relay account cookies to the asset server.
            if (localAPI && req.url?.startsWith('/lab/start-next/') && (req.method === 'GET' || req.method === 'HEAD')) {
              const assets = request('http://127.0.0.1:17326', {
                method: req.method, path: req.url, timeout: 10_000,
                headers: { accept: req.headers.accept ?? '*/*' },
              }, response => {
                res.writeHead(response.statusCode ?? 502, response.headers)
                response.pipe(res)
              })
              assets.on('timeout', () => assets.destroy())
              assets.on('error', () => {
                if (!res.headersSent) res.writeHead(503, { 'Cache-Control': 'no-store' })
                res.end('Run task dev:start:integrated')
              })
              assets.end()
              return
            }
            // Nitro rewrites the authority. Forward these loopback routes before
            // that hop so the API sees the original Host and callback bytes.
            if (localAPI && /^\/api\/v1\/(?:auth\/|me(?:[/?]|$))/.test(req.url ?? '')) {
              const upstream = request(localAPI, {
                method: req.method, path: req.url, timeout: 10_000,
                headers: Object.fromEntries(Object.entries(req.headers).filter(([key]) =>
                  ['host', 'cookie', 'origin', 'content-type', 'sec-fetch-site', 'x-gofurry-session'].includes(key))),
              }, response => {
                res.writeHead(response.statusCode ?? 502, response.headers)
                response.pipe(res)
              })
              upstream.on('timeout', () => upstream.destroy())
              upstream.on('error', () => {
                if (!res.headersSent) res.writeHead(503, { 'Cache-Control': 'no-store' })
                res.end()
              })
              req.pipe(upstream)
              return
            }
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
      process.env.GOFURRY_UPDATE_NOTICES === '1' && distributionNotices(),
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
