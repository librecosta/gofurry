import type { AvatarMember } from '../../ui/display/AvatarGroup'
import { photos } from './photos'

export function sample(src: string) {
  return { small: src, medium: src, large: src }
}
const names = [
  '北辰',
  'Haru',
  '小森',
  'Lumi',
  '青岚 · Aozora — Field Notes from Hokkaido',
  '은하',
  'Noor',
  '凪',
  'Sorrel',
  '雨霁',
  'Yuki',
  'Kaya',
  'Sasha',
  '林间',
  'Akira',
  'Ember',
]
export const members: AvatarMember[] = [0, 1, 12, 9, 6, 13, 3, 11, 15, 4, 10, 7, 2, 5, 8, 14].map(
  (index, i) => ({
    id: photos[index].name,
    name: names[i],
    avatar: sample(photos[index].src),
    subtitle: '@' + photos[index].name,
  }),
)
