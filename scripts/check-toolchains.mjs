import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').trim()
const pkg = JSON.parse(read('package.json'))
assert.equal(process.version, `v${read('.node-version')}`, 'Node version')
assert.equal(pkg.engines.node, read('.node-version'))
const pnpm = pkg.packageManager.split('@')[1]
assert.equal(pkg.engines.pnpm, pnpm)
assert.ok(process.env.npm_config_user_agent?.startsWith(`pnpm/${pnpm} `), 'Run via pinned pnpm')
const goVersion = execFileSync('go', ['version'], { encoding: 'utf8', env: { ...process.env, GOTOOLCHAIN: 'local' } }).match(/\bgo(\d+\.\d+\.\d+)\b/)?.[1]
assert.ok(goVersion && goVersion.localeCompare(read('.go-version'), undefined, { numeric: true }) >= 0, 'Installed Go must satisfy the module minimum; no automatic download')
assert.ok(execFileSync('task', ['--version'], { encoding: 'utf8' }).includes(read('.task-version')), 'Task version')
assert.ok(read('services/api/go.mod').includes(`go ${read('.go-version')}`))
assert.ok(read('Taskfile.yml').includes('GOTOOLCHAIN: local'), 'Use the installed host Go toolchain without automatic downloads')
assert.ok(read('apps/web/Dockerfile').includes(`node:${read('.node-version')}-`))
for (const path of ['apps/web/Dockerfile', 'services/api/Dockerfile']) {
  assert.doesNotMatch(read(path), /(?:^|\n)(?:RUN|# syntax=)|golang:|COPY --from=/, `Package host artifacts only: ${path}`)
}
assert.ok(!read('services/api/go.mod').includes('bytedance/sonic'), 'Use standard-library JSON v2')
const checkGo = (dir) => {
  for (const file of readdirSync(new URL(`../${dir}`, import.meta.url), { withFileTypes: true })) {
    const path = `${dir}/${file.name}`
    if (file.isDirectory()) {
      if (file.name !== '.local' && file.name !== 'bin') checkGo(path)
    }
    else if (file.name.endsWith('.go') && !file.name.endsWith('_test.go')) {
      assert.doesNotMatch(read(path), /\b(?:Getenv|LookupEnv|AutomaticEnv|BindEnv|AddConfigPath|SetConfigName|MergeInConfig)\s*\(/, `Single explicit YAML source: ${path}`)
      assert.doesNotMatch(read(path), /"encoding\/json"|bytedance\/sonic|godotenv/, `JSON v2 / no dotenv: ${path}`)
    }
  }
}
checkGo('services/api')
console.log(`Toolchains OK: Node ${process.version}, pnpm ${pnpm}, Go ${goVersion} (minimum ${read('.go-version')}), Task ${read('.task-version')}`)
