import type { Locale } from '../../../locale-path'
import type { ImageIssue } from './image'

export const errors = {
  en: {
    format: 'Choose a JPEG, PNG or still WebP image.',
    animated: 'GIF and animated images aren’t supported. Choose a still image.',
    bytes: 'Choose an image no larger than 20 MiB.',
    pixels: 'Choose an image with up to 32 million pixels.',
    small: 'Both sides must be at least 128 pixels.',
    corrupt: 'Unable to read this image. Try another file.',
    encode: 'This browser could not create WebP files. Try a different browser.',
    limit: 'The files are still too large. Try a simpler image.',
  },
  zh: {
    format: '请选择 JPEG、PNG 或静态 WebP 图片。',
    animated: '不支持 GIF 和动态图片，请选择静态图片。',
    bytes: '图片不能超过 20 MiB。',
    pixels: '图片不能超过 3200 万像素。',
    small: '图片宽高均需至少 128 像素。',
    corrupt: '无法读取这张图片，请尝试其他文件。',
    encode: '当前浏览器无法生成 WebP，请换用其他浏览器。',
    limit: '生成的文件仍然过大，请选择细节较少的图片。',
  },
} satisfies Record<Locale, Record<ImageIssue, string>>

export const editorText = {
  en: {
    visibility: 'Your avatar is accessible through a public URL.',
    title: 'Crop avatar', close: 'Close', save: 'Save avatar', background: 'Background',
    transparent: 'Transparent', white: 'White', dark: 'Dark', custom: 'Custom color',
    select: 'Crop selection. Use arrow keys to move and plus or minus to resize.',
    frequent: 'Too many uploads. Try again in a minute.', daily: 'You’ve reached today’s avatar limit. Try again after midnight UTC.',
    failed: 'Couldn’t save your avatar. Try again.',
  },
  zh: {
    visibility: '头像可通过公开链接访问。',
    title: '裁剪头像', close: '关闭', save: '保存头像', background: '背景色',
    transparent: '透明', white: '白色', dark: '深色', custom: '自定义颜色',
    select: '裁剪选区。方向键移动，加减键调整大小。',
    frequent: '上传过于频繁，请稍等一分钟再试。', daily: '今天的头像修改次数已用完，请在 UTC 零点后再试。',
    failed: '头像保存失败，请重试。',
  },
}
