import { ChatsCircleIcon } from '@phosphor-icons/react/dist/ssr/ChatsCircle'
import { GithubLogoIcon } from '@phosphor-icons/react/dist/ssr/GithubLogo'
import { PaperPlaneTiltIcon } from '@phosphor-icons/react/dist/ssr/PaperPlaneTilt'
import { XLogoIcon } from '@phosphor-icons/react/dist/ssr/XLogo'

import { goFurryRepository, goFurryTelegram, libreCostaX } from '@gofurry/browser/community'
export { goFurryRepository, goFurryTelegram, libreCostaX }

export const communityLinks = [
  { label: 'GitHub', icon: GithubLogoIcon, href: goFurryRepository },
  { label: 'QQ', icon: ChatsCircleIcon, href: 'https://qm.qq.com/q/EBtWC3DH5C' },
  { label: 'Telegram', icon: PaperPlaneTiltIcon, href: goFurryTelegram },
  { label: 'X', icon: XLogoIcon, href: libreCostaX },
] as const
