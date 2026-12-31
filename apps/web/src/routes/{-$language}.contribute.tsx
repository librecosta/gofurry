import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { PaperPlaneTiltIcon } from '@phosphor-icons/react/dist/ssr/PaperPlaneTilt'
import { ChatTeardropTextIcon } from '@phosphor-icons/react/dist/ssr/ChatTeardropText'
import { excludedHead, pageTitle } from '../catalog/metadata'
import { ButtonLink } from '../main/ui/actions'
import styles from '../main/support.module.scss'

export const Route = createFileRoute('/{-$language}/contribute')({
  loader: ({ params }) => {
    if (params.language === 'en') throw redirect({ href: '/contribute', statusCode: 301 })
    if (params.language && params.language !== 'zh') throw notFound()
    return params.language === 'zh' ? '投稿与反馈' : 'Submissions and feedback'
  },
  head: ({ loaderData }) => excludedHead(pageTitle(loaderData ?? 'Submissions and feedback')),
  component: Choices,
})

function Choices() {
  const zh = Route.useParams().language === 'zh'
  const root = zh ? '/zh' : ''
  return (
    <nav className={styles.choices} aria-label={Route.useLoaderData()}>
      <ButtonLink variant="secondary" href={root + '/submit'}>
        <PaperPlaneTiltIcon size={36} aria-hidden />
        {zh ? '内容投稿' : 'Submit content'}
      </ButtonLink>
      <ButtonLink variant="secondary" href={root + '/support'}>
        <ChatTeardropTextIcon size={36} aria-hidden />
        {zh ? '问题反馈' : 'Send feedback'}
      </ButtonLink>
    </nav>
  )
}
