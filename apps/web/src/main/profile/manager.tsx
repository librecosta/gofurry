import { lazy, Suspense, useRef, useState } from 'react'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/ssr/DotsThree'
import { CropIcon } from '@phosphor-icons/react/dist/ssr/Crop'
import { TrashIcon } from '@phosphor-icons/react/dist/ssr/Trash'
import { displayName, type Profile } from '../../account/profile'
import { write } from '../../account/client'
import { useCommunity } from '../community/client'
import { Button, IconButton } from '../ui/actions'
import { ConfirmDialog } from '../ui/dialogs'
import { DropdownMenu, MenuItem } from '../ui/overlays'
import { LoadingRegion, ErrorState } from '../ui/feedback'
import { useToast } from '../ui/toast'
import { issueOf } from '../ui/avatar/image'
import { errors } from '../ui/avatar/copy'
import { Banner } from './banner'
import { PreparationError, prepare, saveCover, useDetails, type Presentation } from './details'
import type { Edit } from './editor'
import s from './profile.module.scss'

const Editor = lazy(() => import('./editor').then((m) => ({ default: m.CoverEditor })))

export function CoverManager({ profile }: { profile: Profile }) {
  const { locale, t } = useCommunity()
  const focus = useRef<HTMLButtonElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const [edit, open] = useState<Edit>()
  const [remove, confirm] = useState<Presentation>()
  const [preparing, wait] = useState(false)
  const { data, busy, save, error, clear, failed, reload } = useDetails()
  const toast = useToast()
  const label = t('个人封面', 'Profile cover')
  const adjust = t('调整封面', 'Adjust cover')
  const removeLabel = t('移除封面', 'Remove cover')
  const loading = <LoadingRegion label={t('加载中', 'Loading')} />
  const close = () => {
    clear()
    open(undefined)
    requestAnimationFrame(() => focus.current?.focus())
  }
  const locked = busy || preparing
  return (
    <section className={s.manage}>
      <div className={s.toolbar}>
        <h2>{label}</h2>
        {data && (
          <div className={s.actions}>
            <input
              hidden
              type="file"
              ref={file}
              accept="image/jpeg,image/png,image/webp"
              onChange={async (e) => {
                const chosen = e.currentTarget.files?.[0]
                e.currentTarget.value = ''
                if (!chosen || locked) return
                clear()
                wait(true)
                try {
                  open({ base: data, image: await prepare(chosen, locale) })
                } catch (e) {
                  toast({
                    tone: 'danger',
                    title:
                      e instanceof PreparationError ? e.message : errors[locale][issueOf(e, 'corrupt')],
                  })
                } finally {
                  wait(false)
                }
              }}
            />
            <Button
              ref={focus}
              variant="secondary"
              size="compact"
              loading={preparing}
              disabled={locked}
              onClick={() => file.current?.click()}
            >
              {data.cover ? t('更换封面', 'Replace cover') : t('上传封面', 'Upload cover')}
            </Button>
            {data.cover && (
              <DropdownMenu
                align="end"
                trigger={
                  <IconButton aria-label={t('更多封面操作', 'More cover actions')} disabled={locked}>
                    <DotsThreeIcon />
                  </IconButton>
                }
              >
                <MenuItem
                  icon={<CropIcon />}
                  onClick={() => {
                    clear()
                    open({ base: data })
                  }}
                >
                  {adjust}
                </MenuItem>
                <MenuItem tone="danger" icon={<TrashIcon />} onClick={() => confirm(data)}>
                  {removeLabel}
                </MenuItem>
              </DropdownMenu>
            )}
          </div>
        )}
      </div>
      {data ? (
        <Banner privateView uid={profile.uid} avatar={profile.avatar?.medium} cover={data.cover} />
      ) : failed ? (
        <ErrorState
          title={t('封面加载失败', 'Could not load cover')}
          action={<Button onClick={reload}>{t('重试', 'Retry')}</Button>}
        />
      ) : (
        loading
      )}
      {edit ? (
        <Suspense fallback={loading}>
          <Editor
            edit={edit}
            uid={profile.uid}
            name={displayName(profile, locale)}
            {...{ focus, close, busy, error }}
            latest={() => {
              close()
              reload()
            }}
            save={async (framing) => {
              if (await save((tag, signal) => saveCover(tag, signal, edit.base, framing, edit.image))) {
                close()
                toast({ title: t('封面已保存', 'Cover saved'), tone: 'success' })
              }
            }}
          />
        </Suspense>
      ) : (
        error && (
          <p role="alert" className={s.error}>
            {error}
          </p>
        )
      )}
      {remove && (
        <ConfirmDialog
          title={t('移除封面并恢复默认背景？', 'Remove cover and restore the default background?')}
          control={{
            open: true,
            onOpenChange: (v) => {
              if (!v) confirm(undefined)
            },
          }}
          finalFocus={focus}
          danger
          closeLabel={t('关闭', 'Close')}
          cancelLabel={t('取消', 'Cancel')}
          confirmLabel={removeLabel}
          onConfirm={async () => {
            if (
              await save((tag, signal) =>
                write<Presentation>(
                  tag,
                  'me/cover/' + remove.cover!.asset + '/' + remove.revision,
                  'DELETE',
                  undefined,
                  signal,
                ),
              )
            )
              toast({ title: t('封面已移除', 'Cover removed'), tone: 'success' })
          }}
        />
      )}
    </section>
  )
}
