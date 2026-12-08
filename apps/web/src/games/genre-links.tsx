import { Link } from '@tanstack/react-router'
import type { CSSProperties } from 'react'
import type { Locale, Region } from '../locale-path'
import { criteriaQuery, gamePath, type EditorialLabel } from './data'
import { genrePalette } from './genre-palette'
import styles from './genre-links.module.scss'

export function GenreLinks({ genres, locale, region }: { genres: readonly EditorialLabel[]; locale: Locale; region: Region }) {
  const directory = gamePath('directory', locale, region)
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
