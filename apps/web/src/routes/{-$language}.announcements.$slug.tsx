import { createFileRoute } from '@tanstack/react-router'
import { loadPublication, publicationHead, Publications } from '../main/publications'

export const Route = createFileRoute('/{-$language}/announcements/$slug')({
  loader: ({ context, params, location, abortController }) =>
    loadPublication(
      context.preferences.locale,
      params.language,
      params.slug,
      false,
      1,
      abortController.signal,
      location,
    ),
  head: ({ loaderData }) => publicationHead(loaderData),
  component: () => <Publications data={Route.useLoaderData()} />,
})
