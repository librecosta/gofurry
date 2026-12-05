import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const [kind, region, path] = process.argv.slice(2)
const field = kind === 'api' ? 'deployment.region' : 'region'

function fail(message) {
  console.error(message)
  process.exit(1)
}

if (region !== 'CN' && region !== 'INTL') fail('REGION must be CN or INTL.')

// Use the workspace's existing YAML parser and leave full config validation to each service.
const { load } = createRequire(new URL('../apps/web/package.json', import.meta.url))('js-yaml')
let config
try {
  config = load(readFileSync(path, 'utf8'))
} catch (error) {
  if (error.code === 'ENOENT') fail(`Missing ${region} development config: ${path}`)
  fail(`Unable to read valid development YAML: ${path}`)
}

const actual = kind === 'api' ? config?.deployment?.region : config?.region
if (actual !== region) fail(`Expected ${field}: ${region} in ${path}`)
