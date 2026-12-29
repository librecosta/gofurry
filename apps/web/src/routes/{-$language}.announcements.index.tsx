import { createFileRoute } from '@tanstack/react-router'
import { loadPublication, publicationHead, Publications } from '../main/publications'

export const Route = createFileRoute('/{-$language}/announcements/')({
  loaderDeps: ({ search }) => ({ page: Number((search as { page?: number }).page ?? 1) }),
  loader: ({ context, params, abortController, deps }) =>
    loadPublication(
      context.preferences.locale,
      params.language,
      '',
      false,
      deps.page,
      abortController.signal,
    ),
  head: ({ loaderData }) => publicationHead(loaderData),
  component: () => <Publications data={Route.useLoaderData()} />,
})
