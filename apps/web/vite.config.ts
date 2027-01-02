import { readFileSync } from 'node:fs'
import { startDocument, startRedirect } from './server/start-document.ts'
import { guideOrigin, isWorkspacePage, missingGuide, resolveArticle, workspaceHeaders, workspaceRedirect } from './server/workspace-document.ts'
import { request } from 'node:http'
import { fileURLToPath } from 'node:url'
import { catalogVisitor, devReadClientHeader, isLoopbackHostname, webConfig } from './src/web-config.server.ts'
import { createServer, defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import react from '@vitejs/plugin-react'
import { distributionNotices } from './server/distribution-notices.ts'
import { nitro } from 'nitro/vite'

// Only the browser bundle targets the minimum engines. Keep Nitro and SSR on Node.
const startRoot = fileURLToPath(new URL('../start/', import.meta.url))
const workspaceRoot = fileURLToPath(new URL('../workspace/', import.meta.url))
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
        async configureServer(server) {
          const start = await createServer({
            root: startRoot, cacheDir: 'node_modules/.vite-web', appType: 'mpa',
            server: { middlewareMode: true, ws: { server: server.httpServer! } },
          })
          const workspace = await createServer({
            root: workspaceRoot, cacheDir: 'node_modules/.vite-web', appType: 'mpa',
            server: { middlewareMode: true, ws: { server: server.httpServer! } },
          })
          server.httpServer?.once('close', () => { void start.close(); void workspace.close() })
          server.middlewares.use(async (req, res, next) => {
            if (!req.url || (req.method !== 'GET' && req.method !== 'HEAD')) return next()
            try {
              const url = new URL(req.url, 'http://' + req.headers.host)
              const redirect = startRedirect(url) ?? workspaceRedirect(url)
              if (redirect) { res.writeHead(308, redirect); res.end(); return }
              if (resolveArticle(url.pathname) || missingGuide(url.pathname)) {
                return workspace.middlewares(req, res, next)
              }
              if (url.pathname.startsWith('/workspace/')) {
                if (isWorkspacePage(url.pathname) || url.pathname === '/workspace/lab/ui/') {
                  const html = await workspace.transformIndexHtml('/workspace/', readFileSync(workspaceRoot + 'index.html', 'utf8'))
                  res.writeHead(200, workspaceHeaders)
                  res.end(html)
                  return
                }
                return workspace.middlewares(req, res, (error?: unknown) => {
                  if (error) return next(error)
                  res.writeHead(404, { 'Cache-Control': 'no-store' })
                  res.end()
                })
              }
              if (!url.pathname.startsWith('/start/')) return next()
              if (url.pathname === '/start/') {
                const html = await start.transformIndexHtml('/start/', readFileSync(startRoot + 'index.html', 'utf8'))
                res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
                res.end(startDocument(html, url))
                return
              }
              start.middlewares(req, res, next)
            } catch (error) { next(error) }
          })

          // The Nitro dev worker receives requests over an internal proxy.
          // Capture the visitor at the public dev listener before that hop.
          server.middlewares.use((req, res, next) => {
            // Nitro rewrites the authority. Forward these loopback routes before
            // that hop so the API sees the original Host and callback bytes.
            if (localAPI && /^\/api\/v1\/(?:auth\/|gallery\/|(?:me|support)(?:[/?]|$))/.test(req.url ?? '')) {
              const upstream = request(localAPI, {
                method: req.method, path: req.url, timeout: req.url === '/api/v1/support/files' ? 30_000 : 10_000,
                headers: Object.fromEntries(Object.entries(req.headers).filter(([key]) =>
                  ['host', 'cookie', 'origin', 'content-type', 'sec-fetch-site', 'x-gofurry-session', 'x-gofurry-guest'].includes(key))),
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
      tanstackStart({
        router: {
          codeSplittingOptions: {
            // These pending views import the same modules as their route content.
            splitBehavior: ({ routeId }) => {
              if (routeId.includes('/yearbook/') || routeId.endsWith('/games/calendar') || routeId.includes('/games/collections/')) {
                return [['component', 'pendingComponent', 'notFoundComponent'], ['errorComponent']]
              }
            },
          },
        },
      }),
      nitro({ preset: 'node-server', plugins: ['./server/plugins/log.ts', './server/plugins/public-cache.ts'],
        ...command === 'build' && {
          publicAssets: [
            { dir: workspaceRoot + 'dist/assets', baseURL: '/workspace/assets', maxAge: 31536000, fallthrough: false },
            // Only Vite's content-addressed output is immutable. Keep public/ and the HTML updatable.
            { dir: startRoot + 'dist/assets', baseURL: '/start/assets', maxAge: 31536000, fallthrough: false },
            { dir: startRoot + 'dist', baseURL: '/start', fallthrough: true, ignore: ['**/index.html', 'assets/**'] },
          ],
          virtual: {
            'virtual:start-html': () => 'export default ' + JSON.stringify(readFileSync(startRoot + 'dist/index.html', 'utf8')),
            'virtual:workspace-html': async () => {
              const { renderGuides } = await import(new URL('../workspace/dist/ssr/prerender.js', import.meta.url).href)
              const template = readFileSync(workspaceRoot + 'dist/index.html', 'utf8')
              return 'export default ' + JSON.stringify(template) + ';export const guides = ' + JSON.stringify(renderGuides(guideOrigin))
            },
          },
          handlers: [
            { route: '', middleware: true, handler: fileURLToPath(new URL('./server/start-handler.ts', import.meta.url)) },
            { route: '', middleware: true, handler: fileURLToPath(new URL('./server/workspace-handler.ts', import.meta.url)) },
          ],
        },
        routeRules: command === 'serve' ? {
          '/api/**': { proxy: webConfig().api_origin + '/api/**' },
          '/api/v1/preferences/content': { proxy: false },
          '/api/v1/sites/directory': { proxy: false },
          '/api/v1/sites/random': { proxy: false },
          '/api/v1/games/collections': { proxy: false },
          '/api/v1/games/directory': { proxy: false },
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
