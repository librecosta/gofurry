import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import type { Demo } from './Patterns'
import { photos } from './photos'

export function directories(zh: boolean): [string, number][] {
  return [
    ['Artwork', 0],
    ['Character References / 兽设参考', 1],
    ['Wolf', 2],
    ['Landscapes', 1],
    ['Illustrations', 1],
    ['Sketches', 2],
    ['Commissions', 1],
    ['Photography', 0],
    ['2026 冬季旅行 · Hokkaido', 1],
    [zh ? '自然风景与旅行摄影' : 'Nature and travel photography', 2],
    ['2025 · Tokyo', 1],
    ['Seaside', 1],
    ['Wallpapers', 0],
    ['Desktop', 1],
    ['Mobile', 1],
    ['Ultrawide', 1],
    ['References', 0],
    ['Anatomy', 1],
    ['Lighting', 1],
    ['Materials', 1],
    ['Textures', 1],
    ['海边与山野', 0],
    ['Wildlife', 0],
    ['Birds', 1],
    ['Foxes', 1],
    ['Orcas', 1],
    ['Projects', 0],
    ['Winter light', 1],
    ['2026', 2],
    ['Clouds', 1],
    ['个人收藏与长期创作灵感参考资料', 0],
    ['Archive', 0],
    ['Unsorted', 0],
  ]
}
export const longName =
  '2026 冬季旅行 · Hokkaido — Shoreline at sunrise · panoramic-character-reference-final-version-03.jpeg'
const filenames = [
  '晨雾中的狐狸.jpg',
  'Midnight.webp',
  'Silver Moon · 冬.png',
  longName,
  'Sailing.avif',
  '灯塔与海岸线.webp',
  'Orca · 海洋插画.jpg',
  '秋日森林.png',
  '夜景 · Skyline.jpeg',
  'Snow.png',
  '薄雾.webp',
  'Lake Sunrise.avif',
  'Northern Lights.png',
  'Island.jpg',
  'The Quiet Valley.jpeg',
  '松林与月光.webp',
]
const resolutions = [
  '2,048 × 1,536',
  '1,280 × 1,280',
  '1,920 × 1,200',
  '3,840 × 2,560',
  '1,024 × 1,500',
  '2,560 × 1,440',
  '3,840 × 2,160',
  '512 × 512',
]
const sizes = ['2.48 MB', '856 KB', '12.04 MB', '3.16 MB', '604 KB', '1.20 MB', '89 KB', '328 KB']

export function FileList({ zh, selected, select, show }: Demo) {
  return (
    <>
      <div className="heading">
        <h1>{zh ? '文件列表' : 'File list'}</h1>
        <span>{zh ? '文件与元数据示例' : 'Files and metadata sample'}</span>
      </div>
      <div className="file-list">
        <div className="file-row file-head">
          {(zh
            ? ['名称', '类型', '分辨率', '大小', '修改时间']
            : ['Name', 'Type', 'Resolution', 'Size', 'Modified']
          ).map(label => (
            <span key={label}>{label}</span>
          ))}
        </div>
        {Array.from({ length: 28 }, (_, i) => {
          const index = i - 2
          const folder = i < 2
          const name = folder
            ? i
              ? 'Character References / 兽设参考'
              : '2026 冬季旅行 · Hokkaido'
            : index < 16
              ? filenames[index]
              : 'Study ' + String(index + 1) + ' · ' + filenames[index % 16]
          const ext = folder ? '' : name.slice(name.lastIndexOf('.'))
          return (
            <div
              key={i}
              className="file-row"
              data-file-row=""
              data-selected={i === selected}
              data-hover={i === 3}
            >
              <button
                className="file-name"
                title={name}
                aria-pressed={i === selected}
                onClick={() => select(i)}
              >
                {folder ? <FolderIcon /> : <img src={photos[index % 16].src} alt="" />}
                <bdi>{name.slice(0, name.length - ext.length)}</bdi>
                {ext}
              </button>
              <span>{folder ? (zh ? '文件夹' : 'Folder') : ext.slice(1).toUpperCase()}</span>
              <span>{folder ? '—' : resolutions[index % 8]}</span>
              <span>{folder ? '—' : sizes[index % 8]}</span>
              <span>
                2026-12-{String(26 - (i % 24)).padStart(2, '0')} {i % 2 ? '19:08' : '10:42'}
              </span>
              <button aria-label={(zh ? '更多' : 'More') + ' ' + name} onClick={() => show('menu')}>
                <DotsThreeIcon />
              </button>
            </div>
          )
        })}
      </div>
    </>
  )
}
