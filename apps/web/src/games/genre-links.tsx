import { Link } from '@tanstack/react-router'
import type { CSSProperties } from 'react'
import type { Locale } from '../locale-path'
import { criteriaQuery, gamePath, type EditorialLabel } from './data'
import { genrePalette } from './genre-palette'
import styles from './genre-links.module.scss'

export function GenreLinks({ genres, locale }: { genres: readonly EditorialLabel[]; locale: Locale }) {
  const directory = gamePath('directory', locale)
  return <div className={styles.grid}>
    {genres.map(({ code, name }) => {
      const palette = genrePalette(code)
      const colors = palette && {
        '--genre-surface': `var(--category-${palette}-surface)`,
        '--genre-text': `var(--category-${palette}-text)`,
      } as CSSProperties
      return <Link key={code} className={styles.genre} style={colors}
        to={directory} href={directory + criteriaQuery({ genre: code })}>{name}</Link>
    })}
  </div>
}
