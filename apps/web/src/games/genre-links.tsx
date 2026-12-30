import { Link } from '@tanstack/react-router'
import type { CSSProperties } from 'react'
import type { Locale } from '../locale-path'
import { gamePath, type EditorialLabel } from './data'
import { genrePalette } from './genre-palette'
import styles from './genre-links.module.scss'

export function GenreLinks({ genres, locale }: { genres: readonly EditorialLabel[]; locale: Locale }) {
  if (!genres.length) return null
  const directory = gamePath('directory', locale)
  return <nav className={styles.grid} aria-label={locale === 'zh' ? '按游戏类型浏览' : 'Browse by Genre'}>
    {genres.map(({ code, name }) => {
      const palette = genrePalette(code)
      const colors = palette && {
        '--genre-surface': `var(--category-${palette}-surface)`,
        '--genre-text': `var(--category-${palette}-text)`,
      } as CSSProperties
      return <Link key={code} className={styles.genre} style={colors}
        to={directory} search={{ tags: code }}>{name}</Link>
    })}
  </nav>
}
