import { ServiceLink } from './services'
import { useRef, useState, type RefObject } from 'react'
import { PlusIcon } from '@phosphor-icons/react/dist/ssr/Plus'
import { XIcon } from '@phosphor-icons/react/dist/ssr/X'
import { useListLocation } from '../account/location'
import { Button, IconButton } from '../ui/actions'
import { SegmentedControl } from '../ui/choices'
import { ConfirmDialog, Dialog } from '../ui/dialogs'
import { ErrorState, LoadingRegion } from '../ui/feedback'
import { useToast } from '../ui/toast'
import { s, useCommunity, useRead, type Kind, type Target } from './client'
import { reviewChanged } from './visibility'
import { DeleteReview, ReviewForm, statuses, useReviewForm, type Review } from './reviews'
import { TargetImage, TargetPicker, type SelectedTarget } from './target'

export function QuickReview({ saved }: { saved: () => void }) {
  const { t, main } = useCommunity()
  const { query } = useListLocation('reviews')
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, show] = useState(false)
  if (main !== 'active') return <ServiceLink />
  return (
    <>
      <Button
        ref={trigger}
        variant="secondary"
        size="compact"
        aria-haspopup="dialog"
        onClick={() => show(true)}
      >
        <PlusIcon aria-hidden />
        {t('写评价', 'Write a review')}
      </Button>
      {open && (
        <ReviewDialog
          trigger={trigger}
          initialKind={query.kind === 'site' ? 'site' : 'game'}
          saved={saved}
          close={() => show(false)}
        />
      )}
    </>
  )
}

// A detail page already knows both the target and the viewer's revision.
// Keep the opening snapshot stable until an explicit reload after a conflict.
export function ReviewDialog({
  trigger,
  initialKind,
  fixed,
  saved,
  close,
}: {
  trigger?: RefObject<HTMLButtonElement | null>
  initialKind: Kind
  fixed?: { item: Target; own: Review | null }
  saved: () => void
  close: () => void
}) {
  const { t, session, zh, main } = useCommunity()
  const toast = useToast()
  const [kind, setKind] = useState(initialKind)
  const [selected, select] = useState<SelectedTarget | undefined>(fixed && { item: fixed.item, base: '' })
  const [refresh, requestLatest] = useState(false)
  const [deleting, ask] = useState(false)
  const [discard, confirm] = useState<() => void>()
  const detail = selected && { kind, target: selected.item.id }
  const {
    data: fetched,
    error,
    reload,
  } = useRead<{ own: Review | null }>(
    (!fixed || refresh) && detail && session
      ? { action: 'reviews', ...detail, sort: 'latest', page: 0 }
      : null,
  )
  const data = fixed && !refresh ? fixed : fetched
  const ready = data?.own !== undefined
  const failure = error ?? (data && !ready ? t('无法确认已有评价', 'Could not check your review') : undefined)
  const own = data?.own ?? undefined
  const form = useReviewForm(own)
  const write = fixed ? t('发表评价', 'Write a review') : t('写评价', 'Write a review')
  const cancel = t('取消', 'Cancel')

  function change(next: () => void) {
    if (form.busy || discard) return
    const proceed = () => {
      form.reset()
      next()
    }
    if (form.dirty) confirm(() => proceed)
    else proceed()
  }
  function finish(status: Review['status'] | 'deleted') {
    if (trigger && !trigger.current) return
    form.reset()
    close()
    saved()
    if (detail) reviewChanged(detail.target)
    toast(
      status === 'deleted'
        ? { title: t('评价已删除', 'Review deleted'), tone: 'success' }
        : status === 'published'
          ? {
              title: own ? t('修改已保存', 'Changes saved') : t('评价已发布', 'Review published'),
              tone: 'success',
            }
          : { title: statuses[status]?.[zh ? 0 : 1] ?? t('评价已提交', 'Review submitted'), tone: 'info' },
    )
  }

  if (deleting && own && detail)
    return <DeleteReview detail={detail} own={own} cancel={() => ask(false)} done={() => finish('deleted')} />
  return (
    <>
      {discard ? (
        <ConfirmDialog
          danger
          control={{
            open: true,
            onOpenChange: next => {
              if (!next) confirm(undefined)
            },
          }}
          title={t('放弃未保存的修改？', 'Discard unsaved changes?')}
          confirmLabel={t('放弃修改', 'Discard')}
          cancelLabel={t('继续编辑', 'Keep editing')}
          closeLabel={t('关闭', 'Close')}
          finalFocus={trigger}
          onConfirm={discard}
        />
      ) : (
        <Dialog
          title={own ? t('编辑评价', 'Edit review') : write}
          size="medium"
          finalFocus={trigger}
          closeLabel={t('关闭', 'Close')}
          control={{
            open: true,
            onOpenChange: next => {
              if (!next) change(close)
            },
          }}
        >
          <div className={s.stack}>
            {!fixed && (
              <div>
                <SegmentedControl<Kind>
                  label={t('内容类型', 'Content type')}
                  choices={[
                    { value: 'site', label: t('网站', 'Site') },
                    { value: 'game', label: t('游戏', 'Game') },
                  ]}
                  disabled={form.busy}
                  value={kind}
                  onChange={next => {
                    if (next !== kind)
                      change(() => {
                        select(undefined)
                        setKind(next)
                      })
                  }}
                />
              </div>
            )}
            {!selected ? (
              <TargetPicker
                key={kind}
                kind={kind}
                original=""
                select={(_, target) => {
                  if (target) {
                    // Re-selecting the same target must also revalidate its revision.
                    reload()
                    select(target)
                  }
                }}
              />
            ) : (
              <div className={s.selectedTarget}>
                <div className={s.entity}>
                  <TargetImage {...selected} resolved={fixed?.item.image} />
                  <div>
                    {selected.item.name}
                    {!fixed && <small>{selected.item.domain ?? selected.item.slug}</small>}
                  </div>
                </div>
                {!fixed && (
                  <IconButton
                    disabled={form.busy}
                    aria-label={t('清除选择', 'Clear selection')}
                    onClick={() => change(() => select(undefined))}
                  >
                    <XIcon />
                  </IconButton>
                )}
              </div>
            )}
            {detail &&
              !ready &&
              (failure ? (
                <ErrorState
                  title={failure}
                  action={
                    <Button variant="secondary" onClick={reload}>
                      {t('重试', 'Retry')}
                    </Button>
                  }
                />
              ) : (
                <LoadingRegion label={t('正在检查已有评价', 'Checking for an existing review')} />
              ))}
            {detail && ready ? (
              <>
                {own && own.status !== 'published' && (
                  <small>
                    {statuses[own.status][zh ? 0 : 1]} {own.reason}
                  </small>
                )}
                {main !== 'active' || own?.paused || own?.status === 'banned' ? (
                  <ServiceLink />
                ) : (
                  <ReviewForm
                    remove={own ? () => ask(true) : undefined}
                    form={form}
                    detail={detail}
                    cancel={() => change(close)}
                    done={finish}
                  />
                )}
                {form.error}
                {form.conflict && (
                  <Button
                    variant="secondary"
                    onClick={() =>
                      change(() => {
                        requestLatest(true)
                        reload()
                      })
                    }
                  >
                    {t('重新加载最新评价', 'Reload latest review')}
                  </Button>
                )}
              </>
            ) : (
              <div className={s.reviewActions}>
                <Button variant="ghost" onClick={close}>
                  {cancel}
                </Button>
              </div>
            )}
          </div>
        </Dialog>
      )}
    </>
  )
}
