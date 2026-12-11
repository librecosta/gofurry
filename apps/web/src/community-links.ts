import { ChatsCircleIcon } from '@phosphor-icons/react/dist/ssr/ChatsCircle'
import { GithubLogoIcon } from '@phosphor-icons/react/dist/ssr/GithubLogo'
import { PaperPlaneTiltIcon } from '@phosphor-icons/react/dist/ssr/PaperPlaneTilt'
import { XLogoIcon } from '@phosphor-icons/react/dist/ssr/XLogo'

export const goFurryTelegram = 'https://t.me/GoFurryOfficial'
export const libreCostaX = 'https://x.com/LibreCostaHQ'

export const goFurryRepository = 'https://github.com/librecosta/gofurry'

export const communityLinks = [
  { label: 'GitHub', icon: GithubLogoIcon, href: goFurryRepository },
  { label: 'QQ', icon: ChatsCircleIcon, href: 'https://qm.qq.com/q/EBtWC3DH5C' },
  { label: 'Telegram', icon: PaperPlaneTiltIcon, href: goFurryTelegram },
  { label: 'X', icon: XLogoIcon, href: libreCostaX },
] as const
