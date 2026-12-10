import { CopyIcon } from '@phosphor-icons/react/dist/ssr/Copy'
import type { Locale } from '../locale-path'
import { IconButton } from '../main/ui/actions'
import { useToast } from '../main/ui/toast'

export const contactEmail = 'contact@librecosta.com'

export function contactMailto(subject?: string) {
  return `mailto:${contactEmail}${subject ? '?subject=' + encodeURIComponent(subject) : ''}`
}

const copy = {
  zh: { label: '复制邮箱地址', copied: '邮箱地址已复制', failed: '复制失败，请手动复制邮箱地址。' },
  en: { label: 'Copy email address', copied: 'Email address copied', failed: 'Could not copy. Copy the email address manually.' },
}

export function CopyContactEmail({ locale }: { locale: Locale }) {
  const text = copy[locale]
  const toast = useToast()

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(contactEmail)
      toast({ title: text.copied, tone: 'success' })
    } catch {
      toast({ title: text.failed, tone: 'danger' })
    }
  }

  return <IconButton aria-label={text.label} onClick={() => void copyEmail()}><CopyIcon /></IconButton>
}
