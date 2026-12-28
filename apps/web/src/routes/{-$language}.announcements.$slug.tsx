import { createFileRoute } from '@tanstack/react-router'
import { loadPublication, publicationHead, Publications } from '../main/publications'

export const Route = createFileRoute('/{-$language}/announcements/$slug')({
  loader: ({ context, params, abortController }) =>
    loadPublication(
      context.preferences.locale,
      params.language,
      params.slug,
      false,
      1,
      abortController.signal,
    ),
  head: ({ loaderData }) => publicationHead(loaderData),
  component: () => <Publications data={Route.useLoaderData()} />,
})
