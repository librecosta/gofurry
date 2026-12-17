import { useRef, useState, type RefObject } from 'react'
import { externalNotice, useLinkPreference } from '../external-links'
import { pendingReview } from '../information/legal-reading'
import { TermsForConfirmation } from '../information/terms'
import { termsAcceptanceID } from '../information/terms-copy'
import { localizedPath, type Locale } from '../locale-path'
import { Button, InternalLink } from './ui/actions'
import { Checkbox } from './ui/choices'
import { Dialog, DialogClose } from './ui/dialogs'
import styles from './content-confirmation.module.scss'

const copy = {
  zh: {
    renewalTitle: '服务条款已更新',
    renewalDescription: '请阅读并接受新版服务条款，以继续使用 NSFW 模式。',
    renewalAccept: '我已阅读并同意新版服务条款。',
    switchToSafe: '切换至 SFW',
    title: '开启 NSFW 内容模式',
    description: '此模式可能包含不适宜未成年人浏览的作品资料及第三方链接。',
    terms: '服务条款',
    privacy: '隐私政策',
    age: '我已年满 18 周岁，并达到所在地法律要求的访问年龄。',
    accept: '我已阅读并同意服务条款。',
    cancel: '取消',
    confirm: '确认并继续',
    close: '关闭',
    error: '无法确认内容模式，请重试。',
  },
  en: {
    renewalTitle: 'Updated Terms of Service',
    renewalDescription: 'Please review and accept the updated Terms of Service to continue using NSFW mode.',
    renewalAccept: 'I have read and agree to the updated Terms of Service.',
    switchToSafe: 'Switch to SFW',
    title: 'Enable NSFW Content',
    description: 'This mode may include information about works and third-party links unsuitable for minors.',
    terms: 'Terms of Service',
    privacy: 'Privacy Policy',
    age: 'I confirm that I am at least 18 years old and meet the legal age requirements in my jurisdiction.',
    accept: 'I have read and agree to the Terms of Service.',
    cancel: 'Cancel',
    confirm: 'Accept and Continue',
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
  const title = renewal ? text.renewalTitle : settings ? text.title : zh ? '解锁内容' : 'Unlock content'
  const action = renewal || settings ? text.confirm : zh ? '解锁并继续' : 'Unlock & continue'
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
      else await onAccept(acceptedBefore ? undefined : { ageConfirmed: true, termsAccepted: true, termsID: termsAcceptanceID })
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
          <Checkbox checked={accepted} disabled={pending} onCheckedChange={setAccepted} label={renewal ? text.renewalAccept : text.accept} />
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
    {!acceptedBefore && <div className={styles.terms} ref={terms} role="region" aria-label={text.terms} tabIndex={0}>
      <div className={styles.intro}>
        <span className={styles.age}>18+</span>
        <InternalLink to={localizedPath('/terms', locale)} target="_blank" rel="noopener"
          preload={false}>{text.terms}</InternalLink>
        <InternalLink to={localizedPath('/privacy', locale)} target="_blank" rel="noopener"
          preload={false}>{text.privacy}</InternalLink>
      </div>
      <p className={styles.draft}>{pendingReview[locale]}</p>
      <TermsForConfirmation locale={locale} />
    </div>}
  </Dialog>
}
