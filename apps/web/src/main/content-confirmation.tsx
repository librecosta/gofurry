import { useRef, useState, type RefObject } from 'react'
import { TermsForConfirmation } from '../information/terms'
import { termsAcceptanceID } from '../information/terms-copy'
import { localizedPath, type Locale } from '../locale-path'
import { Button, InternalLink } from './ui/actions'
import { Checkbox } from './ui/choices'
import { Dialog, DialogClose } from './ui/dialogs'
import styles from './content-confirmation.module.scss'

const copy = {
  zh: {
    title: '开启 NSFW 内容模式',
    description: '此模式可能包含不适宜未成年人浏览的作品资料及第三方链接。',
    terms: '服务条款',
    read: '阅读完整服务条款',
    privacy: '隐私政策（审核草稿）',
    draft: '待正式法律审阅的拟定稿，仅供开发验收。',
    age: '我已年满 18 周岁，并达到所在地法律要求的访问年龄。',
    accept: '我已阅读并同意服务条款。',
    cancel: '取消',
    confirm: '确认并继续',
    close: '关闭',
    error: '无法确认内容模式，请重试。',
  },
  en: {
    title: 'Enable NSFW Content',
    description: 'This mode may include information about works and third-party links unsuitable for minors.',
    terms: 'Terms of Service',
    read: 'Read the full Terms of Service',
    privacy: 'Privacy Policy (review draft)',
    draft: 'Draft pending legal review, for development review only.',
    age: 'I confirm that I am at least 18 years old and meet the legal age requirements in my jurisdiction.',
    accept: 'I have read and agree to the Terms of Service.',
    cancel: 'Cancel',
    confirm: 'Accept and Continue',
    close: 'Close',
    error: 'Could not confirm the content mode. Try again.',
  },
}

export default function ContentConfirmation({ locale, open, onClose, onAccept, finalFocus }: {
  locale: Locale
  open: boolean
  onClose: () => void
  onAccept: (acceptance: { ageConfirmed: true; termsAccepted: true; termsID: string }) => Promise<void>
  finalFocus: RefObject<HTMLButtonElement | null>
}) {
  const text = copy[locale]
  const terms = useRef<HTMLDivElement>(null)
  const [age, setAge] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)

  async function confirm() {
    if (!age || !accepted || pending) return
    setPending(true)
    setFailed(false)
    try {
      await onAccept({ ageConfirmed: true, termsAccepted: true, termsID: termsAcceptanceID })
    } catch {
      setFailed(true)
      setPending(false)
    }
  }

  return <Dialog size="wide" control={{ open, onOpenChange: next => {
    if (next || pending) return
    onClose()
  } }} finalFocus={finalFocus} initialFocus={terms}
    title={text.title} description={text.description} closeLabel={text.close} footer={
      <div className={styles.confirmation}>
        <Checkbox checked={age} disabled={pending} onCheckedChange={setAge} label={text.age} />
        <Checkbox checked={accepted} disabled={pending} onCheckedChange={setAccepted} label={text.accept} />
        {failed && <p role="alert" className={styles.error}>{text.error}</p>}
        <div className={styles.actions}>
          <DialogClose render={<Button variant="secondary" disabled={pending} />}>{text.cancel}</DialogClose>
          <Button disabled={!age || !accepted} loading={pending} onClick={() => void confirm()}>{text.confirm}</Button>
        </div>
      </div>
    }>
    <div className={styles.terms} ref={terms} role="region" aria-label={text.terms} tabIndex={0}>
      <div className={styles.intro}>
        <span className={styles.age}>18+</span>
        <InternalLink to={localizedPath('/terms', locale, 'INTL')} target="_blank" rel="noopener"
          preload={false}>{text.read}</InternalLink>
        <InternalLink to={localizedPath('/privacy', locale, 'INTL')} target="_blank" rel="noopener"
          preload={false}>{text.privacy}</InternalLink>
      </div>
      <p className={styles.draft}>{text.draft}</p>
      <TermsForConfirmation locale={locale} region="INTL" />
    </div>
  </Dialog>
}
