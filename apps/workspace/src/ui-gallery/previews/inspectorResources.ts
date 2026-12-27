import { photos } from './photos'
import { members } from './members'

export type Folder = {
  kind: 'folder'
  id: string
  name: string
  location: string
  created: string
  updated: string
  childCount: number
  imageCount?: number
  bytes?: number
}
export const folders: Folder[] = [
  {
    kind: 'folder',
    id: 'desktop',
    name: 'Desktop',
    location: 'Wallpapers',
    created: '2026-10-14 09:21',
    updated: '2026-12-27 10:30',
    childCount: 2,
    imageCount: 8,
    bytes: 18800000,
  },
  {
    kind: 'folder',
    id: 'mobile',
    name: 'Mobile',
    location: 'Wallpapers',
    created: '2026-11-02 15:40',
    updated: '2026-12-24 08:15',
    childCount: 0,
    imageCount: 2,
  },
  {
    kind: 'folder',
    id: 'ref',
    name: '参考资料 · References',
    location: 'Characters / Faolan / Model sheets / 色彩与光影研究',
    created: '2026-09-16 14:32',
    updated: '2026-12-21 19:03',
    childCount: 3,
  },
]

function photo(
  index: number,
  span: number,
  name: string,
  mb: number | undefined,
  location: string,
  tags: string[],
  zh: string,
  en: string,
) {
  const image = photos[index]
  const addedAt = Date.UTC(2026, 11, 27 - index, 10, 30)
  const author = members[index]
  const scale = index === 0 ? 8 : 4
  return {
    kind: 'image' as const,
    id: image.name,
    name,
    span,
    location,
    tags,
    src: image.src,
    source: index === 3 ? 'USFWS' : 'private',
    format: name.split('.').pop()!,
    width: image.width * scale,
    height: image.height * scale,
    bytes: mb === undefined ? undefined : Math.round(mb * 1e6),
    addedAt,
    added: new Date(addedAt).toISOString().slice(0, 16).replace('T', ' '),
    description: { zh, en },
    author:
      index === 3
        ? { id: 'pearsall', name: 'Peter Pearsall' }
        : index === 0
          ? { ...author, name: 'Faolan' }
          : author,
    contributors: index === 3 ? [] : members.slice(index % 6, (index % 6) + 6),
    url:
      index === 3
        ? undefined
        : 'https://example.org/illustrations/' +
          image.name +
          '/' +
          (index === 0 ? 'AlpineLandscapesAutumnForestRedFoxSunsetRidge2026.webp' : encodeURIComponent(name)),
  }
}

export const images = [
  photo(
    0,
    5,
    'Red Fox — Sunset Ridge.webp',
    2.8,
    'Desktop',
    ['Fox', 'Sunset', 'Mountains', 'Red Fox', 'Forest', 'Landscape', '黄昏', '夕焼け'],
    '夕阳落向山脊，赤狐迎着暮色望向远方。远山的轮廓逐渐淡入晚霞，几只飞鸟掠过天际。这幅横向插画以暖色的天空衬托深蓝的山谷。',
    'A red fox at dusk, framed by layers of mountain ridges. A small flock crosses the sunset sky. The last warm light above the peaks contrasts with the deep blue valley.',
  ),
  photo(
    1,
    3,
    'Dusk — 林间暮色.png',
    3.4,
    'Desktop',
    ['Forest', 'Sunset', 'Portrait'],
    '暮色中的松林和一双明亮的眼睛。',
    'Bright eyes among the pines at dusk.',
  ),
  photo(
    2,
    4,
    '月升 · Moonrise.webp',
    1.6,
    'Desktop',
    ['Forest', 'Moon', 'Night'],
    '月光穿过山间的松林。',
    'Moonlight through a pine forest.',
  ),
  photo(
    4,
    2,
    '帆影 · Sail at Dawn.png',
    1.2,
    'Mobile',
    ['Sea', 'Sail'],
    '晨雾中，一艘帆船经过平静的海湾。',
    'A sailboat crosses a quiet bay in the morning mist.',
  ),
  photo(
    12,
    3,
    'Fjord.webp',
    2.2,
    '海岸 · Coast',
    ['Sea', 'Orca'],
    '峡湾的月光下，虎鲸跃出水面。',
    'An orca breaches in a moonlit fjord.',
  ),
  photo(
    5,
    4,
    '白い灯台 — Coast.jpg',
    2.5,
    '海岸 · Coast',
    ['Sea', 'Lighthouse'],
    '海岸线上的红白灯塔。',
    'A red and white lighthouse on the coast.',
  ),
  photo(
    7,
    3,
    '秋日山野 · 夕焼けの稜線 · 가을 산맥 — AutumnForestGoldenHourLandscapeCollection2026.webp',
    2.4,
    'Desktop',
    ['Forest', 'Sunset'],
    '松树剪影与傍晚的天空。',
    'Silhouettes of pines in the evening sky.',
  ),
  photo(
    6,
    5,
    'Violet Sea.png',
    4.1,
    '海岸 · Coast',
    ['Sea', 'Orca', 'Sunset'],
    '紫色海面上的虎鲸。',
    'An orca above a violet sea.',
  ),
  photo(
    13,
    2,
    '등대 · Island.webp',
    1.7,
    'Mobile',
    ['Sea', 'Lighthouse'],
    '岛上的灯塔在暮色中亮起。',
    'An island lighthouse at dusk.',
  ),
  photo(
    10,
    5,
    '山间薄雾.jpg',
    1.5,
    'Desktop',
    ['Mountains', 'Landscape'],
    '薄雾笼罩山峦。',
    'Morning mist above the hills.',
  ),
  photo(
    8,
    6,
    'Midnight City.png',
    2.9,
    'Desktop',
    ['City', 'Night'],
    '午夜城市的天际线。',
    'A city skyline at midnight.',
  ),
  photo(
    11,
    6,
    'Sunset Sailing.jpg',
    1.8,
    '海岸 · Coast',
    ['Sea', 'Sunset', 'Sail'],
    '夕阳下的归帆。',
    'Sailing home at sunset.',
  ),
  photo(
    3,
    4,
    'Red fox — Tundra.jpg',
    undefined,
    'References',
    ['Fox', 'Red Fox'],
    '草地上的赤狐。',
    'A red fox in the grass.',
  ),
  photo(15, 4, 'Pines.webp', 1.9, 'Desktop', ['Forest', 'Sunset'], '日落前的松林。', 'Pines before sunset.'),
  photo(
    14,
    4,
    'Hills.webp',
    2.3,
    'Desktop',
    ['Mountains', 'Landscape'],
    '暮色中层层叠叠的山丘。',
    'Rolling hills in the evening light.',
  ),
]
export type Photo = (typeof images)[number]
export type Resource = Photo | Folder
// The local studies reuse the same illustrations with distinct identities and dates.
function studies(series: string, batch: number): Photo[] {
  return images.map((_, index) => {
    const original = images[(index + batch * 4) % images.length]
    const addedAt = Date.UTC(2026, 11, 10 - index - batch * images.length, 9, 15)
    return {
      ...original,
      id: series + '-' + index,
      name:
        series + ' ' + String(index + 1).padStart(2, '0') + ' — ' + original.location + '.' + original.format,
      addedAt,
      added: new Date(addedAt).toISOString().slice(0, 16).replace('T', ' '),
      bytes: original.bytes ?? 2100000,
    }
  })
}
export const additionalPhotos = studies('Seasons', 2)
export const resources: Resource[] = [
  ...folders,
  ...images,
  ...studies('光影习作', 0),
  ...studies('Northern studies', 1),
]

export function summarize(items: readonly Resource[]) {
  const pictures = items.filter(item => item.kind === 'image')
  const tags = pictures[0]?.tags.filter(label => pictures.every(item => item.tags.includes(label))) ?? []
  const known = pictures.filter(item => item.bytes !== undefined)
  const locations = new Set(items.map(item => item.location))
  return {
    pictures: pictures.length,
    folders: items.length - pictures.length,
    known: known.length,
    total: known.reduce((sum, item) => sum + item.bytes!, 0),
    formats: [...new Set(pictures.map(item => item.format))],
    location: locations.size === 1 ? items[0].location : undefined,
    tags,
  }
}
