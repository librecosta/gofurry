import { useRef, useState, type RefObject } from 'react'
import { externalNotice, useLinkPreference } from '../external-links'
import { contentAccessVersion } from '../content-preference'
import { localizedPath, type Locale } from '../locale-path'
import { Button, InternalLink } from './ui/actions'
import { Checkbox } from './ui/choices'
import { Dialog, DialogClose } from './ui/dialogs'
import styles from './content-confirmation.module.scss'

const copy = {
  zh: {
    renewalTitle: '内容访问规则已更新',
    renewalDescription: '请阅读并同意更新后的内容访问规则，以继续使用 NSFW 模式。',
    rules: '内容访问规则',
    switchToSafe: '切换至 SFW',
    title: '开启 NSFW 内容模式',
    description: '此模式可能展示包含成人主题、敏感题材或其他不适合未成年人的作品资料及外部链接。',
    scope: 'GoFurry 对部分官方收录及整理的内容实施分级展示。用户个人资料及社区内容仍须遵守公开内容规范。',
    switch: '您可以随时切换回 SFW 内容模式。',
    terms: '服务条款',
    privacy: '隐私政策',
    age: '我已年满 18 周岁，并符合所在地的法定访问年龄要求。',
    accept: '我已阅读并同意内容访问规则。',
    cancel: '取消',
    confirm: '开启 NSFW',
    close: '关闭',
    error: '无法确认内容模式，请重试。',
  },
  en: {
    renewalTitle: 'Updated content access rules',
    renewalDescription: 'Please review and agree to the updated content access rules to continue using NSFW mode.',
    rules: 'Content access rules',
    switchToSafe: 'Switch to SFW',
    title: 'Enable NSFW mode',
    description: 'This mode may display information about works with adult or sensitive themes, along with external links that may be unsuitable for minors.',
    scope: 'GoFurry applies content ratings to selected catalog and editorial material. User profiles and community contributions remain subject to our public content standards.',
    switch: 'You can switch back to SFW mode at any time.',
    terms: 'Terms of Service',
    privacy: 'Privacy Policy',
    age: 'I am at least 18 years old and meet the legal age requirements in my jurisdiction.',
    accept: 'I have read and agree to the content access rules.',
    cancel: 'Cancel',
    confirm: 'Enable NSFW',
    close: 'Close',
    error: 'Could not confirm the content mode. Try again.',
  },
}

export default function ContentUnlockDialog({ locale, acceptedBefore, destination, settings, renewal, onClose, onAccept, finalFocus }: {
  locale: Locale
  acceptedBefore: boolean
  destination?: URL
  settings?: boolean
  renewal?: boolean
  onClose: () => void | Promise<void>
  onAccept: (acceptance?: { ageConfirmed: true; termsAccepted: true; termsID: string }) => Promise<void>
  finalFocus: RefObject<HTMLButtonElement | null>
}) {
  const text = copy[locale]
  const warnings = useLinkPreference(locale)
  const zh = locale === 'zh'
  const title = renewal ? text.renewalTitle : !acceptedBefore || settings ? text.title : zh ? '解锁内容' : 'Unlock content'
  const action = !acceptedBefore || settings ? text.confirm : zh ? '解锁并继续' : 'Unlock & continue'
  const terms = useRef<HTMLDivElement>(null)
  const [age, setAge] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)

  async function submit(accept: boolean) {
    if (pending || (accept && !acceptedBefore && (!age || !accepted))) return
    setPending(true)
    setFailed(false)
    try {
      if (!accept) await onClose()
      else await onAccept(acceptedBefore ? undefined : { ageConfirmed: true, termsAccepted: true, termsID: contentAccessVersion })
    } catch {
      setFailed(true)
      setPending(false)
    }
  }

  return <Dialog size={acceptedBefore ? undefined : 'wide'} control={{ open: true, onOpenChange: next => {
    if (next || pending) return
    void submit(false)
  } }} finalFocus={finalFocus} initialFocus={acceptedBefore ? undefined : terms}
    title={title} description={renewal ? text.renewalDescription : text.description} closeLabel={text.close} footer={
      <div className={styles.confirmation}>
        {!acceptedBefore && <>
          <Checkbox checked={age} disabled={pending} onCheckedChange={setAge} label={text.age} />
          <Checkbox checked={accepted} disabled={pending} onCheckedChange={setAccepted} label={text.accept} />
        </>}
        {failed && <p role="alert" className={styles.error}>{text.error}</p>}
        <div className={styles.actions}>
          <DialogClose render={<Button variant="secondary" disabled={pending} />}>{renewal ? text.switchToSafe : text.cancel}</DialogClose>
          <Button disabled={!acceptedBefore && (!age || !accepted)} loading={pending} onClick={() => void submit(true)}>{action}</Button>
        </div>
      </div>
    }>
    {destination && <div className={styles.terms}>
      <strong>{destination.host}</strong>
      <p>{destination.href}</p>
      {warnings?.checked && <p>{externalNotice(locale)}</p>}
    </div>}
    {!acceptedBefore && <div className={styles.terms} ref={terms} role="region" aria-label={text.rules} tabIndex={0}>
      {renewal && <p>{text.description}</p>}
      <p>{text.scope}</p>
      <p>{text.switch}</p>
      <div className={styles.intro}>
        <InternalLink to={localizedPath('/terms', locale)} hash="content-ratings" target="_blank" rel="noopener noreferrer" preload={false}>{text.rules}</InternalLink>
        <InternalLink to={localizedPath('/terms', locale)} target="_blank" rel="noopener noreferrer"
          preload={false}>{text.terms}</InternalLink>
        <InternalLink to={localizedPath('/privacy', locale)} target="_blank" rel="noopener noreferrer"
          preload={false}>{text.privacy}</InternalLink>
      </div>
    </div>}
  </Dialog>
}
