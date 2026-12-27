import { useEffect, useState, type ReactNode } from 'react'
import { ArrowDownIcon } from '@phosphor-icons/react/dist/csr/ArrowDown'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { FolderOpenIcon } from '@phosphor-icons/react/dist/csr/FolderOpen'
import { ImageIcon } from '@phosphor-icons/react/dist/csr/Image'
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { Button, IconButton } from '../ui/actions/Actions'
import { ActionRow } from '../ui/actions/ActionRow'
import { Checkbox, Switch } from '../ui/choices/Choices'
import { SegmentedControl } from '../ui/choices/SegmentedControl'
import { Card } from '../ui/components/Card'
import { Avatar } from '../ui/display/Avatar'
import { Badge, StatusDot } from '../ui/display/Badge'
import { List, ListItem } from '../ui/display/List'
import { ToastProvider, useToast } from '../ui/feedback/Toast'
import { Spinner } from '../ui/feedback/Loading'
import { ProgressBar } from '../ui/feedback/Progress'
import { MenuItem, MenuSeparator } from '../ui/floating/Menu'
import { members } from './previews/members'
import { photos } from './previews/photos'
import { active, phases, useUploadSimulation } from './useUploadSimulation'
import layout from './Containers.module.scss'
import styles from './ListSamples.module.scss'

type Sample = { zh: boolean }
type Example = Sample & { onAction: (message: string) => void }
type Scene = 'files' | 'people' | 'tasks' | 'card'

function Density({ zh }: Sample) {
  return (
    <section>
      <h2>{zh ? '行高与内容' : 'Row density'}</h2>
      <div className={styles.density}>
        <div>
          <h3>SM</h3>
          <List size="sm" aria-label="SM">
            <ListItem leading={<FolderIcon />} title={zh ? '参考资料' : 'References'} metadata="128" />
          </List>
        </div>
        <div>
          <h3>MD</h3>
          <List aria-label="MD">
            <ListItem leading={<ImageIcon />} title="Winter sky.webp" metadata="2.8 MB" />
          </List>
        </div>
        <div>
          <h3>LG</h3>
          <List size="lg" aria-label="LG">
            <ListItem
              leading={<Avatar avatar={members[0].avatar} />}
              title={members[0].name}
              description={zh ? '插画师 · 角色设计' : 'Illustrator · Character design'}
            />
          </List>
        </div>
      </div>
    </section>
  )
}

function Comparison({ children, card }: { children: ReactNode; card?: boolean }) {
  return (
    <div className={styles.pair}>
      {['A · Clean', 'B · Subtle Divider'].map((label, index) => (
        <div key={label} role="group" aria-label={label} className={index ? styles.divided : undefined}>
          <h3>{label}</h3>
          {card ? <Card size="sm">{children}</Card> : children}
        </div>
      ))}
    </div>
  )
}

const files = [
  ['Arctic Wolf — Winter Portrait.webp', '2.8 MB', '2026-12-21', 0],
  ['Husky Reference 2026.png', '18.4 MB', '2026-12-20', 1],
  ['Character Design Collection.jpg', '5.1 MB', '2026-12-18', 12],
  ['北境雪原与灰狼.webp', '3.6 MB', '2026-12-15', 9],
  ['表情设定参考资料与冬季服饰配色方案最终修订版.png', '122.6 MB', '2026-12-12', 6],
  ['WinterLandscapeExpeditionNorthernLightsPanorama2026.webp', '4.2 MB', '2026-12-09', 7],
  ['雪の森 · 冬の記憶.jpg', '6.8 MB', '2026-12-08', 10],
] as const

function Files({ zh, onAction }: Example) {
  const [checked, setChecked] = useState<Record<string, boolean>>({ [files[1][0]]: true })
  const actions = [
    [zh ? '查看详情' : 'View details', InfoIcon],
    [zh ? '重命名' : 'Rename', PencilSimpleIcon],
    [zh ? '移动到' : 'Move to', FolderOpenIcon],
    [zh ? '下载' : 'Download', ArrowDownIcon],
  ] as const
  const remove = zh ? '删除' : 'Delete'
  return (
    <Comparison>
      <List aria-label={zh ? '图片文件' : 'Image files'}>
        {files.map(([name, bytes, date, image]) => {
          const report = (action: string) => onAction(action + ' · ' + name)
          return (
            <ListItem
              key={name}
              title={name}
              selection={
                <Checkbox
                  size="sm"
                  aria-label={(zh ? '选择 ' : 'Select ') + name}
                  checked={!!checked[name]}
                  onCheckedChange={value => setChecked(old => ({ ...old, [name]: value }))}
                />
              }
              selected={checked[name]}
              leading={<img className={styles.thumb} width={28} height={28} src={photos[image].src} alt="" />}
              onClick={() => report(zh ? '已打开' : 'Opened')}
              metadata={
                <span className={styles.fileInfo}>
                  <span>{bytes}</span>
                  <time dateTime={date}>{date}</time>
                </span>
              }
              menu={{
                label: (zh ? '更多操作 ' : 'More actions for ') + name,
                children: (
                  <>
                    {actions.map(([label, Icon]) => (
                      <MenuItem key={label} icon={<Icon />} label={label} onClick={() => report(label)} />
                    ))}
                    <MenuSeparator />
                    <MenuItem
                      tone="danger"
                      icon={<TrashIcon />}
                      label={remove}
                      onClick={() => report(remove)}
                    />
                  </>
                ),
              }}
            />
          )
        })}
      </List>
    </Comparison>
  )
}

function People({ zh, onAction }: Example) {
  const view = zh ? '查看资料' : 'View profile'
  return (
    <Comparison>
      <List size="lg" aria-label={zh ? '贡献者' : 'Contributors'}>
        {members.slice(0, 6).map(({ id, avatar, name, subtitle }, i) => {
          const profile = () => onAction(view + ' · ' + name)
          return (
            <ListItem
              key={id}
              title={name}
              description={subtitle}
              leading={<Avatar avatar={avatar} />}
              metadata={
                i === 0 ? (
                  <Badge size="sm">{zh ? '作者' : 'Author'}</Badge>
                ) : i === 2 ? (
                  <Badge size="sm">{zh ? '协作者' : 'Contributor'}</Badge>
                ) : undefined
              }
              onClick={profile}
              menu={{
                label: (zh ? '更多操作 ' : 'More actions for ') + name,
                children: (
                  <>
                    <MenuItem label={view} onClick={profile} />
                    <MenuItem
                      label={zh ? '查看作品' : 'View work'}
                      onClick={() => onAction((zh ? '作品' : 'Work') + ' · ' + name)}
                    />
                  </>
                ),
              }}
            />
          )
        })}
      </List>
    </Comparison>
  )
}

function Folders({ zh, onAction }: Example) {
  return (
    <Comparison card>
      <List aria-label={zh ? '常用文件夹' : 'Favorite folders'}>
        {[
          'Faolan',
          zh ? '插画收藏' : 'Illustrations',
          'Desktop · 4K',
          '壁紙コレクション',
          zh ? '未整理' : 'Unsorted',
        ].map((name, i) => (
          <ListItem
            key={name}
            leading={<FolderIcon />}
            title={name}
            onClick={() => onAction((zh ? '已打开' : 'Opened') + ' · ' + name)}
            metadata={
              <>
                {[128, 24, 512, 36, 9][i]}
                <CaretRightIcon size={14} aria-hidden="true" />
              </>
            }
          />
        ))}
      </List>
    </Comparison>
  )
}

function Tasks({ zh }: Sample) {
  const { jobs, change, mode, canAdvance, running, toggle, reset } = useUploadSimulation()
  return (
    <>
      <Comparison>
        <List size="sm" aria-label={zh ? '上传任务' : 'Upload tasks'}>
          {jobs.map(({ name, progress, state }) => {
            const paused = mode === 'paused' && active(state)
            const failed = state === 'failed'
            const transfer = state === 'uploading' || state === 'confirming' || failed
            const busy = state === 'processing' || state === 'authorizing'
            const label = paused ? (zh ? '已暂停' : 'Paused') : phases[state][zh ? 1 : 0]
            const cancel = busy || state === 'uploading' || state === 'queued'
            return (
              <ListItem
                key={name}
                title={name}
                metadata={
                  <div className={styles.task}>
                    <span>
                      {transfer && (
                        <ProgressBar
                          size="sm"
                          aria-label={name}
                          value={progress}
                          status={failed ? 'error' : paused ? 'paused' : 'running'}
                        />
                      )}
                    </span>
                    <span>{busy && !paused ? <Spinner size="sm" /> : transfer && progress + '%'}</span>
                    <StatusDot
                      size="sm"
                      tone={failed ? 'danger' : state === 'completed' ? 'success' : 'neutral'}
                    >
                      {label}
                    </StatusDot>
                  </div>
                }
                trailing={
                  <div className={styles.taskAction}>
                    {failed ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={(zh ? '重试 ' : 'Retry ') + name}
                        onClick={() => change(name, 'retry')}
                      >
                        {zh ? '重试' : 'Retry'}
                      </Button>
                    ) : cancel ? (
                      <IconButton
                        size="xs"
                        aria-label={(zh ? '取消 ' : 'Cancel ') + name}
                        onClick={() => change(name, 'cancel')}
                      >
                        <XIcon />
                      </IconButton>
                    ) : null}
                  </div>
                }
              />
            )
          })}
        </List>
      </Comparison>
      <ActionRow>
        <Button size="sm" onClick={toggle} disabled={!canAdvance}>
          {running
            ? zh
              ? '暂停模拟'
              : 'Pause simulation'
            : mode === 'paused'
              ? zh
                ? '继续模拟'
                : 'Resume simulation'
              : zh
                ? '开始模拟'
                : 'Start simulation'}
        </Button>
        <Button size="sm" variant="ghost" onClick={reset}>
          {zh ? '重置' : 'Reset'}
        </Button>
      </ActionRow>
    </>
  )
}

function Interactions({ zh, onAction }: Example) {
  const [selected, setSelected] = useState(true)
  const [loading, setLoading] = useState(false)
  const sync = zh ? '自动同步' : 'Auto sync'
  const file = 'Portrait.png'
  useEffect(() => {
    if (!loading) return
    const timer = window.setTimeout(() => setLoading(false), 1600)
    return () => window.clearTimeout(timer)
  }, [loading])
  return (
    <section>
      <h2>{zh ? '交互状态' : 'Interaction states'}</h2>
      <div className={styles.interactions} data-surface="subtle">
        <List aria-label={zh ? '信息与操作' : 'Information and actions'}>
          <ListItem title={zh ? '文件格式' : 'File format'} metadata={<Badge size="sm">WEBP</Badge>} />
          <ListItem
            title={zh ? '内容状态示例' : 'Content states'}
            href="#content-states"
            metadata={<CaretRightIcon aria-hidden="true" size={14} />}
          />
          <ListItem
            title={zh ? '读取图片信息' : 'Read image details'}
            loading={loading}
            onClick={() => setLoading(true)}
            metadata="3840 × 2160"
          />
        </List>
        <List aria-label={zh ? '独立控件' : 'Independent controls'}>
          <ListItem
            title={file}
            selected={selected}
            onClick={() => onAction((zh ? '已打开' : 'Opened') + ' · ' + file)}
            selection={
              <Checkbox
                size="sm"
                checked={selected}
                aria-label={(zh ? '选择 ' : 'Select ') + file}
                onCheckedChange={setSelected}
              />
            }
          />
          <ListItem
            title={sync}
            onClick={() => onAction(zh ? '同步设置' : 'Sync settings')}
            trailing={<Switch size="sm" aria-label={sync} defaultChecked />}
          />
          <ListItem
            disabled
            title="Archive.webp"
            onClick={() => onAction('Archive.webp')}
            selection={
              <Checkbox size="sm" disabled aria-label={zh ? '选择 Archive.webp' : 'Select Archive.webp'} />
            }
            metadata={zh ? '不可用' : 'Unavailable'}
          />
        </List>
      </div>
    </section>
  )
}

function Examples({ zh }: Sample) {
  const [scene, setScene] = useState<Scene>('files')
  const toast = useToast()
  const props = {
    zh,
    onAction: (message: string) =>
      toast.show({ id: 'list', message: (zh ? '演示 · ' : 'Demo · ') + message }),
  }
  return (
    <article className={layout.page + ' ' + styles.samples}>
      <h1>List</h1>
      <Density zh={zh} />
      <section>
        <div className={styles.toolbar}>
          <h2>{zh ? '行分隔' : 'Row separators'}</h2>
          <SegmentedControl
            size="sm"
            aria-label={zh ? '列表场景' : 'List scenario'}
            value={scene}
            onValueChange={setScene}
            options={[
              { value: 'files', label: zh ? '文件' : 'Files' },
              { value: 'people', label: zh ? '用户' : 'People' },
              { value: 'tasks', label: zh ? '任务' : 'Tasks' },
              { value: 'card', label: zh ? '轻卡片' : 'Card' },
            ]}
          />
        </div>
        {scene === 'files' ? (
          <Files {...props} />
        ) : scene === 'people' ? (
          <People {...props} />
        ) : scene === 'tasks' ? (
          <Tasks zh={zh} />
        ) : (
          <Folders {...props} />
        )}
      </section>
      <Interactions {...props} />
    </article>
  )
}

export function ListSamples({ zh }: Sample) {
  return (
    <ToastProvider
      label={zh ? '操作通知' : 'Notifications'}
      closeLabel={zh ? '关闭通知' : 'Dismiss notification'}
    >
      <Examples zh={zh} />
    </ToastProvider>
  )
}
