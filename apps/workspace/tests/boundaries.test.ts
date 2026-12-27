import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { resolve, relative, dirname, sep } from 'node:path'
import { build, parseSync } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
const src = resolve(root, 'src')

test('UI stays independent of product code and only the development entry loads the gallery', () => {
  const files = globSync('{ui,app,features}/**/*.{ts,tsx}', { cwd: src })
  assert.ok(files.some(file => file.startsWith('ui' + sep)))
  for (const file of files) {
    const code = readFileSync(resolve(src, file), 'utf8')
    const { module, errors } = parseSync(file, code)
    assert.deepEqual(errors, [], file)
    const imports = [
      ...module.staticImports.map(node => node.moduleRequest.value),
      ...module.staticExports.flatMap(node => node.entries.map(entry => entry.moduleRequest?.value)),
      ...module.dynamicImports.map(({ moduleRequest }) =>
        code.slice(moduleRequest.start + 1, moduleRequest.end - 1),
      ),
    ]
    for (const name of imports) {
      // The shared image renderer has no session, profile or network logic.
      if (file.startsWith('ui' + sep) && name?.startsWith('@gofurry/account'))
        assert.equal(name, '@gofurry/account/avatar', file)
      if (!name?.startsWith('.')) continue
      const target = relative(src, resolve(src, dirname(file), name)).split(sep)[0]
      assert.notEqual(target, 'ui-gallery', file + ' → ' + name)
      if (file.startsWith('ui' + sep)) {
        assert.ok(!['app', 'features', 'api'].includes(target), file + ' → ' + name)
      }
    }
  }
})

test('the production entry and its lazy chunks exclude Gallery modules and assets', async () => {
  const result = await build({ root, logLevel: 'silent', build: { write: false } })
  const inputs = [result].flat().flatMap(bundle => {
    assert.ok('output' in bundle)
    return bundle.output.flatMap(file => (file.type === 'chunk' ? file.moduleIds : file.originalFileNames))
  })
  const paths = inputs.map(name => name.replaceAll('\\', '/'))
  assert.ok(paths.some(path => path.endsWith('/src/main.tsx')))
  assert.ok(paths.some(path => path.includes('/src/features/')))
  assert.deepEqual(
    paths.filter(path => path.includes('/ui-gallery/')),
    [],
  )
})
