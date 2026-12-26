import { SquaresFourIcon } from '@phosphor-icons/react/dist/csr/SquaresFour'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { overviewPath, galleryPath, follow } from '../../app/routes/navigation'
import { copy, type Locale } from '../../i18n/preferences'
import { NavigationItem, PageHeader } from '../../ui/components/Layout'

export function Directory({
  locale,
  close,
  compact,
}: {
  locale: Locale
  close?: () => void
  compact: boolean
}) {
  const text = copy[locale]
  return (
    <nav aria-label={text.navigation}>
      <NavigationItem
        compact={compact}
        href={overviewPath}
        selected
        onClick={event => follow(event, close)}
        icon={<SquaresFourIcon />}
      >
        {text.overview}
      </NavigationItem>
      <NavigationItem
        compact={compact}
        href={galleryPath}
        onClick={event => follow(event, close)}
        icon={<ImagesSquareIcon />}
      >
        {text.gallery}
      </NavigationItem>
    </nav>
  )
}

export function Overview({ locale }: { locale: Locale }) {
  return (
    <main>
      <PageHeader>{copy[locale].overview}</PageHeader>
    </main>
  )
}
