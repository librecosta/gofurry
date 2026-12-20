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
    choose: 'Choose image', change: 'Change image', cancel: 'Cancel', fill: 'Fill', fit: 'Fit', reset: 'Reset',
    zoom: 'Zoom', guide: 'Circle guide', preview: 'Live preview', background: 'Background',
    transparent: 'Transparent', white: 'White', charcoal: 'Charcoal', custom: 'Custom color',
    shapes: ['Square', 'Soft square', 'Circle'], loading: 'Opening image…', saving: 'Creating images…',
    low: 'For a sharper avatar, use an image at least 512 px on each side.',
    hint: 'Drag to move. Scroll or pinch to zoom.',
    keys: 'Square crop. Use arrows to move and plus or minus to zoom.',
    rules: 'JPEG, PNG or still WebP · 20 MiB max · 128 px minimum per side',
  },
  zh: {
    choose: '选择图片', change: '更换图片', cancel: '取消', fill: '填充', fit: '完整显示', reset: '重置',
    zoom: '缩放', guide: '圆形辅助线', preview: '实时预览', background: '背景',
    transparent: '透明', white: '白色', charcoal: '深灰', custom: '自定义颜色',
    shapes: ['方形', '柔方形', '圆形'], loading: '正在打开图片…', saving: '正在生成图片…',
    low: '建议使用宽高均不低于 512 像素的图片，头像会更清晰。',
    hint: '拖动调整位置，滚轮或双指缩放。',
    keys: '正方形裁剪区。方向键移动，加减键缩放。',
    rules: 'JPEG、PNG 或静态 WebP · 最大 20 MiB · 短边至少 128 像素',
  },
}
