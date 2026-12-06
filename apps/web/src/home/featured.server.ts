import { readGames } from '../games/read.server'
import type { Locale, Region } from '../locale-path'
import { emptyCriteria } from '../navigation/data'
import { readDirectory } from '../navigation/read.server'
import { editorialSelection, type EditorialPick } from './editorial-selection.server'

async function readPicks<T extends { public_id: string }>(
  selection: readonly EditorialPick[], search: (query: string) => Promise<readonly T[]>,
) {
  const results = await Promise.allSettled(selection.map(async ({ id, query }) => {
    const items = await search(query)
    return items.find(item => item.public_id === id)
  }))
  return results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : [])
}

export async function readFeatured(locale: Locale, region: Region, signal: AbortSignal) {
  const selection = editorialSelection(region)
  if (!selection) return { sites: [], games: [] }

  const limit = 6
  const [sites, games] = await Promise.all([
    readPicks(selection.sites, async q => {
      const page = await readDirectory({ ...emptyCriteria, q }, locale, { pageSize: limit, signal })
      return page?.items ?? []
    }),
    readPicks(selection.games, async q => {
      const result = await readGames('directory', locale, region, { q }, signal, { limit })
      return result.state === 'ready' && 'items' in result.data
        ? result.data.items.flatMap(item => 'genres' in item ? [item] : []) : []
    }),
  ])
  return { sites, games }
}
