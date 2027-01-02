import { createFileRoute } from '@tanstack/react-router'
import { loadPublication, publicationHead, Publications } from '../main/publications'

export const Route = createFileRoute('/{-$language}/articles/$slug')({
  loader: ({ context, params, location, abortController }) =>
    loadPublication(
      context.preferences.locale,
      params.language,
      params.slug,
      true,
      1,
      abortController.signal,
      location,
    ),
  head: ({ loaderData }) => publicationHead(loaderData),
  component: () => <Publications data={Route.useLoaderData()} />,
})
