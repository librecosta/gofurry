import type { SelectOption } from '../ui/fields/Select'

export const tags: SelectOption[] = [
  { value: 'wolf', label: 'Wolf' },
  { value: 'arctic-wolf', label: 'Arctic Wolf' },
  { value: 'grey-wolf', label: 'Grey Wolf', disabled: true },
  { value: 'fox', label: 'Fox' },
  { value: 'arctic-fox', label: 'Arctic Fox' },
  { value: 'tiger', label: 'Tiger' },
  { value: 'lion', label: 'Lion' },
  { value: 'dragon', label: 'Dragon' },
  { value: 'husky', label: 'Husky' },
  { value: 'owl', label: 'Owl' },
  { value: 'snow', label: '雪狼 · Snow Wolf' },
  { value: 'white', label: '白狐 · しろぎつね' },
  { value: 'moon', label: '月光 · 달빛' },
  { value: 'long', label: 'NorthernLightsOverTheArcticMountains · 极光下的雪原与北极狐' },
]
export const authors = [
  'Wolfgang',
  'Wren',
  'Willow',
  'Sora',
  'Arctic Studio',
  '山岚',
  '月白 · Yuki',
  'ひかり',
  '민준',
]
export const hosts = ['art.example.com', 'images.example.org', 'studio.example.net', 'example.org']

export function suggestionLabels(zh: boolean) {
  return {
    clearLabel: zh ? '清空输入' : 'Clear input',
    emptyText: zh ? '暂无匹配建议' : 'No matching suggestions',
  }
}
export function choiceLabels(zh: boolean) {
  return {
    clearLabel: zh ? '清除选择' : 'Clear selection',
    openLabel: zh ? '展开选项' : 'Open choices',
    emptyText: zh ? '没有匹配的选项' : 'No matching options',
    placeholder: zh ? '搜索标签' : 'Search tags',
  }
}
