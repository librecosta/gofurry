import { useEffect, useRef, useState } from 'react'
import { Button } from '../ui/actions/Actions'
import { ActionRow } from '../ui/actions/ActionRow'
import { Card } from '../ui/components/Card'
import { TextField } from '../ui/fields/TextField'
import { InlineNotice } from '../ui/feedback/InlineNotice'
import layout from './Containers.module.scss'
import styles from './FeedbackSamples.module.scss'

function TagRetry({ zh }: { zh: boolean }) {
  const [state, set] = useState<'error' | 'pending' | 'done'>('error')
  const timer = useRef<number>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const done = state === 'done'
  return (
    <InlineNotice
      variant="subtle"
      tone={done ? 'success' : state === 'pending' ? 'info' : 'error'}
      live={state === 'error' ? undefined : 'polite'}
      action={{
        label: done ? (zh ? '重新演示' : 'Replay') : zh ? '重试' : 'Retry',
        pending: state === 'pending',
        onClick: () => {
          if (done) return set('error')
          set('pending')
          timer.current = window.setTimeout(() => set('done'), 1050)
        },
      }}
    >
      {done
        ? zh
          ? '已加载 24 个标签'
          : 'Loaded 24 tags'
        : state === 'pending'
          ? zh
            ? '正在加载标签…'
            : 'Loading tags…'
          : zh
            ? '无法加载标签，请稍后重试。'
            : 'Could not load tags. Try again later.'}
    </InlineNotice>
  )
}

export function InlineNoticeSamples({ zh }: { zh: boolean }) {
  const [expanded, toggle] = useState(false)
  const [failed, fail] = useState(false)
  return (
    <article className={layout.page}>
      <h1>InlineNotice</h1>
      <div className={styles.columns}>
        {(['plain', 'subtle'] as const).map(variant => (
          <section key={variant} className={layout.stack}>
            <h2>{variant === 'plain' ? 'Plain' : 'Subtle'}</h2>
            <InlineNotice variant={variant}>
              {zh
                ? '只有你可以访问私人图库中的图片。'
                : 'Only you can access images in your private gallery.'}
            </InlineNotice>
            <InlineNotice variant={variant} tone="success">
              {zh ? '图片信息已保存。' : 'Image details saved.'}
            </InlineNotice>
            <InlineNotice variant={variant} tone="warning">
              {zh ? '两个文件与现有图片同名。' : 'Two files have the same names as existing images.'}
            </InlineNotice>
            <InlineNotice variant={variant} tone="error">
              {zh ? '无法读取文件夹内容。' : 'Could not read this folder.'}
            </InlineNotice>
          </section>
        ))}
      </div>
      <h2>{zh ? '存储与标签' : 'Storage and tags'}</h2>
      <div className={styles.examples}>
        <div className={layout.stack}>
          <InlineNotice
            variant="subtle"
            tone="warning"
            title={zh ? '存储空间即将用完' : 'Storage is almost full'}
            action={{
              label: expanded ? (zh ? '收起' : 'Hide details') : zh ? '查看用量' : 'View usage',
              onClick: () => toggle(!expanded),
            }}
          >
            {zh ? '已使用 92 MB / 100 MB。' : '92 MB of 100 MB used.'}
          </InlineNotice>
          {expanded && (
            <InlineNotice icon={false}>
              {zh ? '原图占用 86 MB，预览图占用 6 MB。' : 'Originals use 86 MB and previews use 6 MB.'}
            </InlineNotice>
          )}
        </div>
        <TagRetry zh={zh} />
      </div>
      <h2>{zh ? '表单反馈' : 'Form feedback'}</h2>
      <Card className={styles.form}>
        <form
          className={layout.stack}
          onSubmit={event => {
            event.preventDefault()
            fail(true)
          }}
        >
          <TextField
            label={zh ? '文件夹名称' : 'Folder name'}
            defaultValue={zh ? '冬季收藏' : 'Winter collection'}
          />
          {failed ? (
            <InlineNotice
              tone="error"
              live="assertive"
              close={{ label: zh ? '关闭提示' : 'Dismiss message', onClick: () => fail(false) }}
            >
              {zh
                ? '保存失败，请检查网络连接后重试。当前修改仍然保留。'
                : 'Could not save. Check your connection and try again. Your edits are still here.'}
            </InlineNotice>
          ) : (
            <InlineNotice icon={false}>
              {zh ? '此示例仅模拟保存失败。' : 'This example simulates a failed save.'}
            </InlineNotice>
          )}
          <ActionRow>
            <Button type="submit" variant="primary">
              {zh ? '保存' : 'Save'}
            </Button>
          </ActionRow>
        </form>
      </Card>
    </article>
  )
}
