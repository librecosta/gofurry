// Local entry point only. Let the browser and the API's path-style S3
// DeleteObject use the same simulated bucket as the actual upload handler.
import upload from '../src/index'

export default {
  async fetch(request: Parameters<typeof upload.fetch>[0], env: Parameters<typeof upload.fetch>[1]) {
    const path = new URL(request.url).pathname
    const key =
      /^\/gofurry-user-public-dev\/((?:1|[1-9]\d{7})\/avatar\/[a-f0-9-]{36}\/(?:64|256|512)\.webp)$/.exec(
        path,
      )?.[1]
    if (!key) return upload.fetch(request, env)
    if (request.method === 'GET') {
      const object = await env.AVATARS.get(key)
      return object
        ? new Response(object.body, { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'no-store' } })
        : new Response(null, { status: 404 })
    }
    if (
      request.method === 'DELETE' &&
      !request.headers.has('Origin') &&
      request.headers.get('Authorization')?.startsWith('AWS4-HMAC-SHA256 Credential=local/')
    ) {
      await env.AVATARS.delete(key)
      return new Response(null, { status: 204 })
    }
    return new Response(null, { status: 403 })
  },
}
