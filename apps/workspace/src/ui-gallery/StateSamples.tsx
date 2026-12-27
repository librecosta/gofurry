import { useRef, useState } from 'react'
import { ClockCounterClockwiseIcon } from '@phosphor-icons/react/dist/csr/ClockCounterClockwise'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { TagIcon } from '@phosphor-icons/react/dist/csr/Tag'
import { WarningCircleIcon } from '@phosphor-icons/react/dist/csr/WarningCircle'
import { Button } from '../ui/actions/Actions'
import { EmptyState, ErrorState, ResultState, type ResultStateProps } from '../ui/feedback/States'
import { Select } from '../ui/fields/Select'
import { Popover } from '../ui/floating/Popover'
import { Prints } from '../ui/prints'
import { ContentFlow, Recovery, Thumbnails } from './StateFlows'
import layout from './Containers.module.scss'
import styles from './StateSamples.module.scss'

type Sample = { zh: boolean }

function PreviewAction({
  zh,
  label,
  primary,
  details,
  title,
}: Sample & { label: string; primary?: boolean; details?: boolean; title?: string }) {
  return (
    <Popover
      title={title ?? (zh ? '示例图片' : 'Sample images')}
      trigger={<Button variant={primary ? 'primary' : 'secondary'}>{label}</Button>}
      align="center"
      closeLabel={zh ? '关闭' : 'Close'}
    >
      {details ? (
        <div>
          Sunset.tiff
          <br />
          Moonrise.bmp
        </div>
      ) : (
        <Thumbnails />
      )}
    </Popover>
  )
}

function EmptyExamples({ zh }: Sample) {
  return (
    <section>
      <h2>EmptyState</h2>
      <div className={styles.columns}>
        <div className={styles.center}>
          <EmptyState
            variant="illustrated"
            illustration={<Prints />}
            title={zh ? '图库还是空的' : 'Your gallery is empty'}
            description={zh ? '你收藏的图片会显示在这里。' : 'Images you save will appear here.'}
            actions={<PreviewAction zh={zh} primary label={zh ? '上传图片' : 'Upload images'} />}
          />
        </div>
        <div className={styles.compact}>
          <h3>Compact</h3>
          <div data-surface="subtle">
            <EmptyState
              variant="compact"
              heading="p"
              icon={<TagIcon />}
              title={zh ? '暂无标签' : 'No tags yet'}
            />
          </div>
          <div data-surface="surface">
            <EmptyState
              variant="compact"
              heading="p"
              title={zh ? '没有匹配的文件夹' : 'No matching folders'}
            />
          </div>
        </div>
      </div>
    </section>
  )
}

function StandardExamples({ zh }: Sample) {
  const examples = [
    {
      State: EmptyState,
      Icon: FolderIcon,
      title: zh ? '文件夹为空' : 'This folder is empty',
      description: zh ? '上传图片或将已有图片移到这里。' : 'Upload images or move them here.',
      action: zh ? '上传图片' : 'Upload images',
    },
    {
      State: EmptyState,
      Icon: MagnifyingGlassIcon,
      title: zh ? '没有找到匹配的图片' : 'No matching images',
      description: zh ? '尝试其他关键词。' : 'Try a different keyword.',
      action: zh ? '清空搜索' : 'Clear search',
      preview: zh ? '已清空搜索' : 'Search cleared',
    },
    {
      State: ErrorState,
      Icon: WarningCircleIcon,
      title: zh ? '无法加载图片' : 'Unable to load images',
      description: zh ? '请稍后重试。' : 'Please try again later.',
      action: zh ? '重试' : 'Retry',
      preview: zh ? '已加载图片' : 'Images loaded',
    },
    { State: EmptyState, Icon: ClockCounterClockwiseIcon, title: zh ? '暂无历史记录' : 'No history yet' },
  ]
  return (
    <section>
      <h2>{zh ? '标准状态图标' : 'Standard icons'}</h2>
      <div className={styles.compare}>
        {(['regular', 'duotone'] as const).map(weight => {
          const label = weight === 'regular' ? 'A · Regular' : 'B · Duotone'
          return (
            <div role="group" aria-label={label} key={weight}>
              <h3>{label}</h3>
              <div className={styles.examples} data-surface="subtle">
                {examples.map(({ State, Icon, title, description, action, preview }) => (
                  <State
                    key={title}
                    heading="h4"
                    title={title}
                    description={description}
                    icon={<Icon weight={weight} />}
                    actions={action && <PreviewAction zh={zh} label={action} title={preview} />}
                  />
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function Results({ zh }: Sample) {
  const [tone, setTone] = useState<ResultStateProps['tone']>('success')
  const control = useRef<HTMLButtonElement>(null)
  function show(next: ResultStateProps['tone']) {
    setTone(next)
    control.current?.focus({ preventScroll: true })
  }
  const options = [
    {
      value: 'success',
      label: zh ? '成功' : 'Success',
      title: zh ? '导入完成' : 'Import complete',
      description: zh ? '已成功导入 24 张图片。' : '24 images were imported.',
      actions: <PreviewAction zh={zh} primary label={zh ? '查看图片' : 'View images'} />,
    },
    {
      value: 'info',
      label: zh ? '提示' : 'Info',
      title: zh ? '导入记录' : 'Import history',
      description: zh ? '已导入的图片可以在图库中查看。' : 'Imported images are available in your gallery.',
    },
    {
      value: 'warning',
      label: zh ? '部分完成' : 'Partial',
      title: zh ? '部分图片未能导入' : 'Some images were skipped',
      description: zh
        ? '已导入 22 张图片，另有 2 张处理失败。'
        : '22 images were imported. 2 could not be processed.',
      actions: (
        <>
          <PreviewAction
            zh={zh}
            label={zh ? '查看详情' : 'View details'}
            title={zh ? '未能导入' : 'Skipped files'}
            details
          />
          <Button variant="ghost" onClick={() => show('info')}>
            {zh ? '完成' : 'Done'}
          </Button>
        </>
      ),
    },
    {
      value: 'error',
      label: zh ? '失败' : 'Failed',
      title: zh ? '无法完成导入' : 'Import failed',
      description: zh ? '请检查文件后重试。' : 'Check your files and try again.',
      actions: <Button onClick={() => show('success')}>{zh ? '重试' : 'Retry'}</Button>,
    },
    {
      value: 'restricted',
      label: zh ? '访问受限' : 'Restricted',
      title: zh ? '无法访问此内容' : 'Access restricted',
      description: zh ? '你没有访问此内容的权限。' : 'You don’t have permission to view this content.',
      actions: (
        <Button variant="ghost" onClick={() => show('info')}>
          {zh ? '返回' : 'Back'}
        </Button>
      ),
    },
  ] as const
  const result = options.find(item => item.value === tone)!
  return (
    <section>
      <div className={styles.toolbar}>
        <h2>ResultState</h2>
        <Select
          ref={control}
          size="sm"
          width="content"
          aria-label={zh ? '结果类型' : 'Result type'}
          options={options}
          value={tone}
          onValueChange={next => setTone(next as ResultStateProps['tone'])}
        />
      </div>
      <div className={styles.stage} data-surface="subtle">
        <ResultState
          tone={tone}
          title={result.title}
          description={result.description}
          actions={'actions' in result ? result.actions : undefined}
        />
      </div>
    </section>
  )
}

export function StateSamples({ zh }: Sample) {
  return (
    <article className={layout.page + ' ' + styles.samples}>
      <h1>States</h1>
      <EmptyExamples zh={zh} />
      <StandardExamples zh={zh} />
      <div className={styles.columns}>
        <Recovery zh={zh} />
        <Results zh={zh} />
      </div>
      <ContentFlow zh={zh} />
    </article>
  )
}
