import { Services } from '../community/services'
import { CoverManager } from '../profile/manager'
import { useCopy } from '../../use-copy'
import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowUpRight'
import { publicPath, useProfileRefresh, visibilityChanged } from '../community/visibility'
import { Status } from '../ui/data-display'
import { useContext, useState } from 'react'
import { useLocation } from '@tanstack/react-router'
import { changeInbox, useInbox } from '@gofurry/account/notifications'
import { CurrentAccount } from '../../account/current'
import { BrowserPreferences, HeaderPreferencesPanel } from '../global-header'
import { send, useCommunity, useRead, type Settings } from '../community/client'
import { Switch } from '../ui/choices'
import { Tooltip } from '../ui/overlays'
import { CheckIcon } from '@phosphor-icons/react/dist/ssr/Check'
import { CopyIcon } from '@phosphor-icons/react/dist/ssr/Copy'
import { WarningCircleIcon } from '@phosphor-icons/react/dist/ssr/WarningCircle'
import { Button, ButtonLink, IconButton } from '../ui/actions'
import { ErrorState, LoadingRegion } from '../ui/feedback'
import { useToast } from '../ui/toast'
import s from './preferences.module.scss'

type Field =
  | 'show_following'
  | 'show_followers'
  | 'show_contribution_history'
  | 'show_membership'
  | 'profile'
  | 'history'
  | 'credit'
  | 'likes'
  | 'announcements'
  | 'updates'
function Toggle({
  field,
  label,
  settings,
  description,
  disabled,
  save,
}: {
  field: Field
  label: string
  description?: string
  settings: Partial<Record<Field, boolean>>
  disabled?: boolean
  save: (field: Field, value: boolean) => Promise<void>
}) {
  const [pending, set] = useState<boolean>()
  // Hold only this field's acknowledged value until its query refreshes.
  const [ack, confirm] = useState<{ snapshot: typeof settings; value: boolean }>()
  const checked = ack?.snapshot === settings ? ack.value : !!settings[field]
  const toast = useToast()
  const { t } = useCommunity()
  return (
    <Switch
      aria-label={label}
      label={
        description ? (
          <>
            {label}
            <small>{description}</small>
          </>
        ) : (
          label
        )
      }
      checked={pending ?? checked}
      disabled={disabled || pending !== undefined}
      onCheckedChange={async enabled => {
        set(enabled)
        try {
          await save(field, enabled)
          confirm({ snapshot: settings, value: enabled })
        } catch {
          toast({ title: t('保存失败，请重试。', 'Could not save. Try again.'), tone: 'danger' })
        } finally {
          set(undefined)
        }
      }}
    />
  )
}
function Subscriptions({ session }: { session: string }) {
  const { data, failed, refresh } = useInbox(session, 'view=summary')
  const { t } = useCommunity()
  if (failed)
    return (
      <ErrorState
        title={t('无法加载消息偏好', 'Could not load subscriptions')}
        action={<Button onClick={refresh}>{t('重试', 'Retry')}</Button>}
      />
    )
  if (!data) return <LoadingRegion label={t('加载中', 'Loading')} />
  const save = (field: Field, enabled: boolean) =>
    changeInbox(session, { action: 'preferences', field, enabled })
  return (
    <>
      <Toggle
        label={t('官方公告', 'Official announcements')}
        field="announcements"
        settings={data}
        save={save}
      />
      <Toggle label={t('产品更新', 'Product updates')} field="updates" settings={data} save={save} />
      <p>
        {t(
          '关闭后将隐藏此类消息，重新开启后仅接收新消息。',
          'Turning a category off hides its messages. Turn it back on to receive new messages only.',
        )}
      </p>
    </>
  )
}
export function SettingsPanel({ profile = false }: { profile?: boolean }) {
  const { entry } = useContext(CurrentAccount)!
  const { session, locale, t } = useCommunity()
  const controls = useContext(BrowserPreferences)!
  const returnFocus = () => document.activeElement instanceof HTMLElement ? document.activeElement : null
  const messages = new URLSearchParams(useLocation().searchStr).get('tab') === 'messages'
  const { data, previous, error, reload } = useRead<Settings>(session ? { action: 'settings' } : null)
  useProfileRefresh(reload)
  const values = data ?? previous
  async function save(field: Field, enabled: boolean) {
    await send(locale, session, { action: 'preferences', field, enabled })
    if (typeof BroadcastChannel !== 'function') reload()
    visibilityChanged()
  }
  const loaded = error ? (
    <ErrorState title={error} action={<Button onClick={reload}>{t('重试', 'Retry')}</Button>} />
  ) : !values ? (
    <LoadingRegion label={t('加载中', 'Loading')} />
  ) : null
  if (profile)
    return (
      loaded ??
      (values && (
        <div className={s.public}>
          <PublicLink
            uid={entry.profile!.uid}
            open={!!data?.profile && entry.profile?.services?.main !== 'banned'}
            loading={!data}
          />
          <Services profile />
          <CoverManager key={session} profile={entry.profile!} />
          <Toggle
            field="profile"
            label={t('公开个人主页', 'Public profile')}
            description={t('允许其他用户访问你的个人主页。', 'Let others visit your profile.')}
            settings={values}
            save={save}
          />
          <Toggle
            field="history"
            label={t('展示文字评价历史', 'Show written reviews')}
            description={t('在主页展示已发布的文字评价。', 'Show published written reviews on your profile.')}
            settings={values}
            disabled={!values.profile}
            save={save}
          />
          <Toggle
            field="show_contribution_history"
            label={t('展示公开署名贡献', 'Show contribution history')}
            description={t(
              '在主页展示已公开署名的贡献记录。',
              'List contributions you have publicly credited.',
            )}
            settings={values}
            disabled={!values.profile}
            save={save}
          />
          <Toggle
            field="show_following"
            label={t('公开正在关注列表', 'Show following list')}
            description={t('允许其他用户查看你正在关注的人。', 'Let others see who you follow.')}
            settings={values}
            disabled={!values.profile}
            save={save}
          />
          <Toggle
            field="show_followers"
            label={t('公开关注者列表', 'Show followers list')}
            description={t('允许其他用户查看你的关注者。', 'Let others see who follows you.')}
            settings={values}
            disabled={!values.profile}
            save={save}
          />
          <Toggle
            field="show_membership"
            label={t('展示会员身份', 'Show membership')}
            description={t(
              '允许在公开场景展示你的会员标识。',
              'Allow your membership badge to appear publicly.',
            )}
            settings={values}
            save={save}
          />
        </div>
      ))
    )
  return (
    <div className={s.settings}>
      {messages ? (
        <>
          <div className={s.group}>
            <h2>{t('公告与更新', 'Announcements and updates')}</h2>
            <Subscriptions session={session!} />
          </div>
          <div className={s.group}>
            <h2>{t('社区互动', 'Community interactions')}</h2>
            {loaded ??
              (values && (
                <Toggle
                  field="likes"
                  label={t('评价点赞消息', 'Messages about review likes')}
                  settings={values}
                  save={save}
                />
              ))}
            <p>
              {t(
                '关闭后不再接收新的点赞消息，历史消息会保留。',
                'Turning this off stops new like messages. Existing messages stay in your inbox.',
              )}
            </p>
          </div>
        </>
      ) : (
        <>
          <div className={s.group}>
            <h2>{t('界面与显示', 'Interface and display')}</h2>
            <p>{t('以下设置仅应用于此浏览器。选择语言后，打开其他语言的主站链接也会优先使用所选语言。',
              'These settings apply to this browser. Main will use your chosen language even when you open a link in another language.')}</p>
            <HeaderPreferencesPanel {...controls} section="display" closePreferences={returnFocus} />
          </div>
          <div className={s.group}>
            <h2>{t('浏览偏好', 'Browsing')}</h2>
            <HeaderPreferencesPanel {...controls} section="browsing" closePreferences={returnFocus} />
          </div>
          <div className={s.group}>
            <h2>{t('社区偏好', 'Community preferences')}</h2>
            {loaded ??
              (values && (
                <Toggle
                  field="credit"
                  description={t('跟随当前账号，仅影响新投稿，不会更改已有贡献的署名。',
                    'Applies to new submissions on this account. Existing credits stay unchanged.')}
                  label={t('新投稿默认公开署名', 'Public credit by default on new submissions')}
                  settings={values}
                  save={save}
                />
              ))}
            {values?.limit && (
              <p>
                {t('社区互动受限 · ', 'Community access limited · ')}
                {values.limit}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  )
}

function PublicLink({ uid, open, loading }: { uid: number; open: boolean; loading: boolean }) {
  const { locale, t } = useCommunity()
  const path = publicPath(locale, uid)
  const url = new URL(path, window.location.origin).href
  const { status, busy, copy } = useCopy(url)
  const Icon = status === 'copied' ? CheckIcon : status === 'failed' ? WarningCircleIcon : CopyIcon
  const label = t('复制链接', 'Copy link')
  const feedback = status === 'copied' ? t('已复制', 'Copied') : status ? t('复制失败', 'Copy failed') : ''
  return (
    <div className={s.publicLink}>
      <div>
        <div className={s.heading}>
          <h2>{t('我的公开主页', 'My public profile')}</h2>
          {!loading && (
            <Status tone={open ? 'success' : 'neutral'}>
              {open ? t('已公开', 'Public') : t('未公开', 'Private')}
            </Status>
          )}
        </div>
        <div className={s.address}>
          <span title={url}>{url}</span>
          {open && (
            <Tooltip
              trigger={
                <IconButton aria-label={label} disabled={busy} onClick={copy}>
                  <Icon size={16} />
                </IconButton>
              }
            >
              {feedback || label}
            </Tooltip>
          )}
          <span role="status">{open && feedback}</span>
        </div>
      </div>
      <ButtonLink
        variant="secondary"
        size="compact"
        href={path + '?preview=visitor'}
        target="_blank"
        rel="noopener noreferrer"
      >
        {t('访客视角', 'Visitor preview')}
        <ArrowUpRightIcon size={15} />
      </ButtonLink>
    </div>
  )
}
