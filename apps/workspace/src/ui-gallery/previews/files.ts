import { photos } from './photos'

export const files = (
  [
    ['Arctic Wolf — Winter Portrait.webp', '2.8 MB', '2026-12-21', 0],
    ['Husky Reference 2026.png', '18.4 MB', '2026-12-20', 1],
    ['Character Design Collection.jpg', '5.1 MB', '2026-12-18', 12, true],
    ['北境雪原与灰狼.webp', '3.6 MB', '2026-12-15', 9],
    ['表情设定参考资料与冬季服饰配色方案最终修订版.png', '122.6 MB', '2026-12-12', 6],
    [
      'WinterLandscapeExpeditionNorthernLightsPanorama2026ArcticCirclePhotographyCollection.webp',
      '4.2 MB',
      '2026-12-09',
      7,
    ],
    ['雪の森 · 冬の記憶.jpg', '6.8 MB', '2026-12-08', 10],
    ['Midnight.png', '824 KB', '2026-12-07', 8],
    ['Tundra.jpg', '1.2 MB', '2026-12-02', 3],
    ['海岸线.webp', '3.1 MB', '2026-11-30', 5],
    ['Hills.webp', '2.3 MB', '2026-11-27', 14],
    ['冬日落霞.png', '8.5 MB', '2026-11-26', 11],
    ['Sailing.jpg', '486 KB', '2026-11-25', 4],
    ['松林.webp', '4.9 MB', '2026-11-24', 15],
    ['달빛.png', '8.1 MB', '2026-11-23', 2],
  ] as const
).map(([name, bytes, date, image, disabled]) => ({
  name,
  bytes,
  date,
  disabled,
  id: photos[image].name,
  src: photos[image].src,
  width: photos[image].width,
  height: photos[image].height,
}))
