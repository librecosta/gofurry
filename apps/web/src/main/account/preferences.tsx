import { useContext, useState } from 'react'
import { useLocation } from '@tanstack/react-router'
import { changeInbox, useInbox } from '@gofurry/account/notifications'
import { CurrentAccount } from '../../account/current'
import { BrowserPreferences, HeaderPreferencesPanel } from '../global-header'
import { send, useCommunity, useRead, type Settings } from '../community/client'
import { Switch } from '../ui/choices'
import { Button, ButtonLink } from '../ui/actions'
import { ErrorState, LoadingRegion } from '../ui/feedback'
import { useToast } from '../ui/toast'
import s from './preferences.module.scss'

type Field = 'profile' | 'history' | 'credit' | 'likes' | 'announcements' | 'updates'
function Toggle({
  field,
  label,
  settings,
  disabled,
  save,
}: {
  field: Field
  label: string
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
      label={label}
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
  const { session, locale, root, t } = useCommunity()
  const controls = useContext(BrowserPreferences)!
  const messages = new URLSearchParams(useLocation().searchStr).get('tab') === 'messages'
  const { data, previous, error, reload } = useRead<Settings>(session ? { action: 'settings' } : null)
  const values = data ?? previous
  async function save(field: Field, enabled: boolean) {
    await send(locale, session, { action: 'preferences', field, enabled })
    reload()
  }
  const loaded = error ? (
    <ErrorState title={error} action={<Button onClick={reload}>{t('重试', 'Retry')}</Button>} />
  ) : !values ? (
    <LoadingRegion label={t('加载中', 'Loading')} />
  ) : null
  if (profile)
    return (
      <div className={s.group}>
        {loaded ??
          (values && (
            <>
              <Toggle
                field="profile"
                label={t('公开个人主页', 'Public profile')}
                settings={values}
                save={save}
              />
              <Toggle
                field="history"
                label={t('在公开主页展示文字评价历史', 'Show written reviews on my profile')}
                settings={values}
                disabled={!values.profile}
                save={save}
              />
              <p>
                {t(
                  '关闭主页不会隐藏已发布的评价和已有贡献署名。',
                  'Making your profile private keeps published reviews and existing credits visible.',
                )}
              </p>
              <div>
                <ButtonLink variant="secondary" href={root + '/users/' + entry.profile!.uid}>
                  {t('查看我的主页', 'View my profile')}
                </ButtonLink>
              </div>
            </>
          ))}
      </div>
    )
  return (
    <div className={s.settings}>
      {messages ? (
        <>
          <div className={s.group}>
            <Subscriptions session={session!} />
          </div>
          <div className={s.group}>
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
          <div>
            <ButtonLink variant="secondary" href={root + '/messages'}>
              {t('消息中心', 'Message Center')}
            </ButtonLink>
          </div>
        </>
      ) : (
        <>
          <div className={s.group}>
            <h2>{t('浏览器设置', 'Browser preferences')}</h2>
            <p>
              {t(
                '以下设置仅应用于此浏览器，界面语言随页面地址切换。',
                'These settings apply to this browser. The page address determines the language.',
              )}
            </p>
            <HeaderPreferencesPanel
              {...controls}
              closePreferences={() =>
                document.activeElement instanceof HTMLElement ? document.activeElement : null
              }
            />
          </div>
          <div className={s.group}>
            <h2>{t('社区设置 · 当前账号', 'Community · This account')}</h2>
            {loaded ??
              (values && (
                <Toggle
                  field="credit"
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
