// Read go test -json as a stream, without publishing fixture output.
import { createInterface } from 'node:readline'
const required = new Set([
  'TestAccountDependencies', 'TestStorageUpgrade', 'TestGovernance', 'TestReadSnapshotFences',
  'TestGalleryComplete', 'TestGalleryCleanup', 'TestGalleryCoverScope', 'TestShareStatsRecovery',
  'TestShareOrderAndLimit', 'TestShareHistoryDeadlines', 'TestRetirementCommitsFenceBeforeCleanup',
])
let completed = false
const passed = new Set()
for await (const line of createInterface({ input: process.stdin })) {
  const { Action, Test, Package, Elapsed } = JSON.parse(line)
  if (Action === 'fail' || Action === 'skip') {
    throw Error(`Unexpected ${Action} in ${Test ?? Package}`)
  }
  if (Package !== 'github.com/librecosta/gofurry/services/api/internal/account' || Action !== 'pass') continue
  if (!Test) completed = true
  else if (!Test.includes('/')) {
    passed.add(Test)
    if (required.delete(Test)) console.log(`PASS ${Test} (${Elapsed}s)`)
  }
}
if (!completed || required.size) throw Error(`Missing account suite or tests: ${[...required]}`)
console.log(`Account suite passed ${passed.size} top-level tests`)
