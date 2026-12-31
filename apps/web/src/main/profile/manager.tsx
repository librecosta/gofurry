import { ReportProfile } from '../community/services'
import { signIn } from '../../account/current'
import { type ReactNode, lazy, Suspense, useEffect, useEffectEvent, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/ssr/PencilSimple'
import { ImageIcon } from '@phosphor-icons/react/dist/ssr/Image'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/ssr/DotsThree'
import { CropIcon } from '@phosphor-icons/react/dist/ssr/Crop'
import { TrashIcon } from '@phosphor-icons/react/dist/ssr/Trash'
import { accountPath, displayName, type Profile } from '../../account/profile'
import { write } from '../../account/client'
import { useCommunity } from '../community/client'
import { Button, IconButton } from '../ui/actions'
import { ConfirmDialog } from '../ui/dialogs'
import { ShareNetworkIcon } from '@phosphor-icons/react/dist/ssr/ShareNetwork'
import { SharePopover } from '../ui/share-popover'
import { publicPath } from '../community/visibility'
import { DropdownMenu, MenuItem, MenuSeparator } from '../ui/overlays'
import { LoadingRegion, ErrorState } from '../ui/feedback'
import { useToast } from '../ui/toast'
import { issueOf } from '../ui/avatar/image'
import { errors } from '../ui/avatar/copy'
import { Banner } from './banner'
import { PreparationError, prepare, saveCover, useDetails, type Presentation } from './details'
import type { Edit } from './editor'
import s from './profile.module.scss'

const Editor = lazy(() => import('./editor').then((m) => ({ default: m.CoverEditor })))

function ProfileMenu({
  uid,
  name,
  trigger,
  children,
}: {
  uid: number
  name: string
  trigger: React.ReactElement
  children?: ReactNode
}) {
  const { locale, t } = useCommunity()
  const [open, set] = useState(false)
  const label = t('分享主页', 'Share profile')
  if (open)
    return (
      <SharePopover
        trigger={trigger}
        control={{ open, onOpenChange: set }}
        label={label}
        locale={locale}
        title={name + ' · GoFurry'}
        url={new URL(publicPath(locale, uid), location.origin).href}
      />
    )
  return (
    <DropdownMenu trigger={trigger}>
      <MenuItem icon={<ShareNetworkIcon />} onClick={() => set(true)}>
        {label}
      </MenuItem>
      {children && <MenuSeparator />}
      {children}
    </DropdownMenu>
  )
}

export function ProfileActions({
  uid,
  name,
  available,
}: {
  uid: number
  name: string
  available?: string[]
}) {
  const { t, session } = useCommunity()
  const [report, show] = useState(false)
  if (report && available && session)
    return <ReportProfile uid={uid} name={name} available={available} close={() => show(false)} />
  return (
    <ProfileMenu
      uid={uid}
      name={name}
      trigger={
        <IconButton aria-label={t('更多操作', 'More actions')}>
          <DotsThreeIcon />
        </IconButton>
      }
    >
      {available && (
        <MenuItem tone="danger" onClick={() => (session ? show(true) : signIn())}>
          {t('举报用户', 'Report user')}
        </MenuItem>
      )}
    </ProfileMenu>
  )
}

export function CoverManager({ profile, onChanged }: { profile: Profile; onChanged?: () => void }) {
  const navigate = useNavigate()
  const { locale, t } = useCommunity()
  const focus = useRef<HTMLButtonElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const [edit, open] = useState<Edit>()
  const [remove, confirm] = useState<Presentation>()
  const [preparing, wait] = useState(false)
  const { data, busy, save, error, clear, failed, reload } = useDetails()
  const toast = useToast()
  const compact = !!onChanged
  const notify = useEffectEvent((title: string) => toast({ tone: 'danger', title }))
  useEffect(() => {
    if (compact && error && !edit) notify(error)
  }, [compact, error, edit])
  const label = t('个人封面', 'Profile cover')
  const adjust = t('调整封面', 'Adjust cover')
  const removeLabel = t('移除封面', 'Remove cover')
  const loading = <LoadingRegion label={t('加载中', 'Loading')} />
  const close = () => {
    clear()
    open(undefined)
    requestAnimationFrame(() => focus.current?.focus())
  }
  const Menu = compact ? ProfileMenu : DropdownMenu
  const locked = busy || preparing
  const upload = data?.cover ? t('更换封面', 'Replace cover') : t('上传封面', 'Upload cover')
  return (
    <section className={onChanged ? undefined : s.manage}>
      <div className={s.toolbar}>
        {!onChanged && <h2>{label}</h2>}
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
            {!onChanged && (
              <Button
                ref={focus}
                variant="secondary"
                size="compact"
                loading={preparing}
                disabled={locked}
                onClick={() => file.current?.click()}
              >
                {upload}
              </Button>
            )}
            {(onChanged || data.cover || data.restricted_cover) && (
              <Menu
                uid={profile.uid}
                name={displayName(profile, locale)}
                trigger={
                  <IconButton
                    ref={onChanged ? focus : undefined}
                    aria-label={
                      onChanged ? t('更多操作', 'More actions') : t('更多封面操作', 'More cover actions')
                    }
                    disabled={locked}
                  >
                    <DotsThreeIcon />
                  </IconButton>
                }
              >
                {onChanged && (
                  <>
                    <MenuItem
                      icon={<PencilSimpleIcon />}
                      onClick={() => void navigate({ to: accountPath(locale, 'profile') })}
                    >
                      {t('编辑个人资料', 'Edit profile')}
                    </MenuItem>
                    <MenuItem icon={<ImageIcon />} onClick={() => file.current?.click()}>
                      {upload}
                    </MenuItem>
                  </>
                )}
                {data.restricted_cover && (
                  <MenuItem tone="danger" icon={<TrashIcon />} onClick={() => confirm(data)}>
                    {removeLabel}
                  </MenuItem>
                )}
                {data.cover && (
                  <>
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
                  </>
                )}
              </Menu>
            )}
          </div>
        )}
      </div>
      {compact ? (
        !data && <ProfileActions uid={profile.uid} name={displayName(profile, locale)} />
      ) : data ? (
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
                onChanged?.()
                toast({ title: t('封面已保存', 'Cover saved'), tone: 'success' })
              }
            }}
          />
        </Suspense>
      ) : (
        !compact &&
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
                  'me/cover/' + (remove.cover?.asset ?? remove.restricted_cover) + '/' + remove.revision,
                  'DELETE',
                  undefined,
                  signal,
                ),
              )
            ) {
              onChanged?.()
              toast({ title: t('封面已移除', 'Cover removed'), tone: 'success' })
            }
          }}
        />
      )}
    </section>
  )
}
