import type { Region } from '../locale-path'

export type EditorialPick = { id: string; query: string }
type Selection = { sites: readonly EditorialPick[]; games: readonly EditorialPick[] }

// Enter approved public IDs in display order. The query locates the ID in the public directory.
const published: Partial<Record<Region, Selection>> = {}

const development: Partial<Record<Region, Selection>> = {
  CN: {
    sites: [
      { id: 's7k0cfz76acahs2m', query: 'Wolvden' },
      { id: '2xze37qaw9mv1wtc', query: 'FurryWritersGuild' },
      { id: '050zap2rkpgm2yhg', query: 'FurryGroup' },
      { id: '25xp2qy9w75bpd8p', query: 'Midwest FurFest' },
      { id: 'd21hd0b7a0c2wjd2', query: 'FursuitCommissions.com' },
    ],
    games: [
      { id: '3212psyaebx85nt2', query: 'My Little Puppy' },
      { id: 'rg45kx92h7y5cxq8', query: 'Root' },
      { id: 'qs82zhn83xdc7y95', query: 'inbento' },
      { id: '8ncv1433s2a7p4kz', query: 'Critter Cove' },
      { id: 'n8mghk0exc5nxmnb', query: 'Beacon Pines' },
      { id: 'bschrdc9anfj6xsn', query: 'Pipistrello and the Cursed Yoyo' },
    ],
  },
}

export function editorialSelection(region: Region) {
  return published[region] ?? (import.meta.env.DEV ? development[region] : undefined)
}
