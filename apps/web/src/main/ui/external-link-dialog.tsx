import type { LinkDialogProps } from '../../external-links'
import { Button, ButtonLink } from './actions'
import { Checkbox } from './choices'
import { Dialog, DialogClose } from './dialogs'
import styles from './external-link-dialog.module.scss'

export function ExternalLinkDialog({ text, open, warning, checked, setChecked, error, cancel, trigger, close, disable, confirm }: LinkDialogProps) {
  return <Dialog control={{ open, onOpenChange: next => { if (!next) close() } }}
    title={warning ? text.title : text.disable} closeLabel={text.close} initialFocus={cancel} finalFocus={trigger}
    footer={<>
      <DialogClose render={<Button ref={cancel} variant="secondary" />}>{text.cancel}</DialogClose>
      {warning ? <ButtonLink {...warning.visit}>{text.visit}</ButtonLink>
        : <Button disabled={!checked} onClick={confirm}>{text.confirm}</Button>}
    </>}>
    <div className={styles.body}>
      {warning ? <>
        <div className={styles.destination} dir="ltr">
          <strong>{warning.url.hostname}</strong>
          <span>{warning.url.href}</span>
        </div>
        <p>{text.notice}</p>
        <Button variant="ghost" size="compact" className={styles.disable} onClick={disable}>{text.disable}</Button>
      </> : <>
        <p>{text.change}</p>
        <p>{text.risk}</p>
        <Checkbox label={text.accept} checked={checked} onCheckedChange={setChecked} />
        {error && <p role="alert">{text.error}</p>}
      </>}
    </div>
  </Dialog>
}
