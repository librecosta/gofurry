import { useContext } from 'react'
import { CurrentAccount } from '../account/current'
import { useInbox, inboxPath } from '@gofurry/account/notifications'
import { usePreferences } from '../preferences'
import { Button, ButtonLink } from './ui/actions'
import { Checkbox } from './ui/choices'
import styles from './publications.module.scss'

export function NotificationSettings() {
  const tag = useContext(CurrentAccount)?.entry.session
  return tag ? <Preferences session={tag} key={tag} /> : null
}
function Preferences({ session }: { session: string }) {
  const { locale } = usePreferences()
  const zh = locale === 'zh'
  const { data, update, failed, writing, refresh } = useInbox(session, 'view=summary')
  return (
    <section className={styles.preferences}>
      <div><ButtonLink variant="secondary" href={inboxPath(locale)}>{zh ? '消息中心' : 'Message Center'}</ButtonLink></div>
      {failed ? (
        <Button onClick={refresh}>{zh ? '重试' : 'Retry'}</Button>
      ) : (
        data && (
          <>
            {(['announcements', 'updates'] as const).map((k) => (
              <Checkbox
                key={k}
                label={
                  k === 'announcements'
                    ? zh
                      ? '官方公告'
                      : 'Official announcements'
                    : zh
                      ? '产品更新'
                      : 'Product updates'
                }
                checked={data[k]}
                disabled={writing}
                onCheckedChange={(value) =>
                  void update({
                    action: 'preferences',
                    announcements: data.announcements,
                    updates: data.updates,
                    [k]: value,
                  })
                }
              />
            ))}
            <small>
              {zh
                ? '重新开启后仅接收新消息。存储提醒和工单回复始终开启。'
                : 'Re-enabling shows new messages only. Storage alerts and ticket replies stay on.'}
            </small>
          </>
        )
      )}
    </section>
  )
}
