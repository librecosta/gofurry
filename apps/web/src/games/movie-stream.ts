import type { PublicGameMovie } from './profile-data'
import { editorialMovieID, officialMediaURL, publishedMediaURL } from './published-media'

const loadPolicy = {
  default: { maxTimeToFirstByteMs: 6500, maxLoadTimeMs: 12000, timeoutRetry: null, errorRetry: null },
}

export function movieStream({ default: Hls, FetchLoader }: typeof import('hls.js/light'), movie: PublicGameMovie, url: string, previewTime?: number) {
  return new Hls({
    enableWorker: false,
    loader: FetchLoader,
    fetchSetup: async (context, init: RequestInit) => {
      const allowed = editorialMovieID(movie.movie_id)
        ? officialMediaURL(context.url) && new URL(context.url).origin === new URL(url).origin
        : publishedMediaURL(context.url, 'stream')
      if (!allowed) throw new Error('Invalid stream URL')
      // Keep loader-owned abort signals and Range headers for fMP4.
      return new Request(context.url, { ...init, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' })
    },
    manifestLoadPolicy: loadPolicy,
    playlistLoadPolicy: loadPolicy,
    fragLoadPolicy: loadPolicy,
    keyLoadPolicy: loadPolicy,
    ...(previewTime === undefined
      ? { maxBufferLength: 15, maxMaxBufferLength: 30, backBufferLength: 15 }
      : { startPosition: previewTime, startLevel: 0, maxBufferLength: 1, maxMaxBufferLength: 2, backBufferLength: 0 }),
  })
}
