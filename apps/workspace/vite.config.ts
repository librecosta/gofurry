import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { isWorkspacePage, workspaceRedirect } from './src/app/routes/paths.ts'
import { guideDocument, guideHeaders, guideOrigin, guideNotFound, missingGuide, workspaceHeaders } from './src/guide-document.ts'
import { resolveArticle } from './src/features/guide/registry.ts'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const browsers = ['chrome90', 'edge90', 'firefox90', 'safari15.4', 'ios15.4']

export default defineConfig({
  base: '/workspace/',
  appType: 'mpa',
  ssr: { noExternal: [/^@gofurry\//] },
  plugins: [
    react(),
    {
      name: 'workspace-pages',
      apply: 'serve',
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (req.method !== 'GET' && req.method !== 'HEAD') return next()
          const url = new URL(req.url ?? '/', 'http://localhost')
          const redirect = workspaceRedirect(url)
          if (redirect) {
            res.writeHead(308, redirect)
            res.end()
            return
          }
          if (resolveArticle(url.pathname)) {
            try {
              const { renderGuide } = await server.ssrLoadModule('/src/prerender.tsx')
              const template = readFileSync(server.config.root + '/index.html', 'utf8')
              const html = await server.transformIndexHtml('/workspace/', template)
              res.writeHead(200, guideHeaders)
              res.end(guideDocument(html, url.pathname, renderGuide(url.pathname, guideOrigin)))
            } catch (error) { next(error) }
            return
          }
          if (missingGuide(url.pathname)) {
            res.writeHead(404, workspaceHeaders)
            res.end(guideNotFound(url.pathname))
            return
          }
          if (server.config.server.middlewareMode) return next()
          if (isWorkspacePage(url.pathname) || url.pathname === '/workspace/lab/ui/') {
            req.url = '/workspace/index.html' + url.search
          }
          next()
        })
      },
    },
    process.env.GOFURRY_UPDATE_NOTICES === '1' && {
      name: 'workspace-notice-inputs',
      apply: (_, env) => env.command === 'build' && !env.isSsrBuild,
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
