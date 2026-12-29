import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import type { Plugin } from 'vite'

const read = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n').trim()

// Run only when refreshing the checked-in notices. The Web image builds
// from the reviewed public file without installing Worker tools.
export function distributionNotices(): Plugin {
  return {
    name: 'gofurry-distribution-notices',
    apply: 'build',
    applyToEnvironment: env => env.name === 'client',
    generateBundle(_, bundle) {
      const packages = new Map<string, string>()
      const lock = read('../../pnpm-lock.yaml')
      const include = (source: string) => {
        if (source.startsWith('\0') || !source.replaceAll('\\', '/').includes('/node_modules/')) return
        let folder = dirname(source.split('?')[0])
        while (dirname(folder) !== folder) {
          const manifest = join(folder, 'package.json')
          if (existsSync(manifest)) {
            const { name, version, license, author } = JSON.parse(read(manifest))
            if (name && version) {
              const id = name + '@' + version
              if (packages.has(id)) return
              if (!lock.includes(id)) throw new Error('Bundled dependency outside the lockfile: ' + id)
              const files = readdirSync(folder, { withFileTypes: true })
                .filter(file => file.isFile() && /^(licen[cs]e|copying|notice|third[_-]party[_-]notices?)(?:[.-]|$)/i.test(file.name))
                .map(file => file.name).sort()
              if (name === '@librecosta/liquid-glass') files.push('licenses/Hyalite-MIT.txt')
              if (name === '@jsquash/webp') files.push('codec/LICENSE.codec.md')
              if (name === 'libheif-js') files.push('libheif-wasm/LICENSE')
              const sections = [id, typeof author === 'string' ? author : author?.name, license]
              if (name === '@jsquash/webp') sections.push('Copyright 2020 Google Inc. All Rights Reserved.')
              if (name === 'libheif-js') sections.push(
                'Unmodified, separately loaded LGPL decoder. Replace libheif-bundle.mjs with an interface-compatible build.',
                'Source and build scripts: https://github.com/catdad-experiments/libheif-js/tree/58e826020e6d52021d9351427a4c037cbc554212',
                'https://github.com/strukturag/libheif',
              )
              if (!files.length) {
                this.warn('Check the license text for ' + id)
                sections.push('License text missing from the installed distribution.')
              }
              for (const file of files) sections.push('\n' + file + '\n' + read(join(folder, file)))
              packages.set(id, sections.filter(Boolean).join('\n'))
              return
            }
          }
          folder = dirname(folder)
        }
        throw new Error('No package manifest for ' + source)
      }
      for (const chunk of Object.values(bundle)) {
        if (chunk.type === 'chunk') for (const id of chunk.moduleIds) include(id)
      }
      for (const app of ['start', 'workspace']) {
        for (const id of JSON.parse(read(`../../.local/${app}-notice-inputs.json`))) include(id)
      }
      // The Web client entry re-exports the TanStack runtime and may be inlined.
      include(realpathSync('node_modules/@tanstack/react-start/package.json'))
      // The dynamically imported decoder is emitted as a standalone worker asset.
      include(realpathSync('../workspace/node_modules/libheif-js/package.json'))
      // Sass embeds the font assets without necessarily producing JS modules.
      include(realpathSync('../start/node_modules/@fontsource-variable/manrope/index.css'))
      for (const family of ['inter', 'noto-sans-sc']) {
        include(realpathSync('node_modules/@fontsource-variable/' + family + '/index.css'))
      }
      const edge = resolve('../../services/edge/dist')
      for (const path of JSON.parse(read(join(edge, 'index.js.map'))).sources) include(resolve(edge, path))
      if (![...packages.keys()].some(id => id.startsWith('@jsquash/webp@'))) throw new Error('Missing Worker decoder')
      const fileName = 'License/THIRD_PARTY_NOTICES.txt'
      const source = 'GoFurry Web and Edge Worker\nThird-party notices\n\n' +
        [...packages.keys()].sort().map(key => packages.get(key)).join('\n\n' + '-'.repeat(72) + '\n\n') + '\n'
      writeFileSync(join('public', fileName), source)
      this.emitFile({ type: 'asset', fileName, source })
    },
  }
}
