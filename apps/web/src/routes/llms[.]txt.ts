import { createFileRoute } from '@tanstack/react-router'
import { llmsResponse } from '../catalog/sitemap.server'

export const Route = createFileRoute('/llms.txt')({
  server: { handlers: { GET: llmsResponse } },
})
