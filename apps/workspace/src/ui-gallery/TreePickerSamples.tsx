import { useMemo, useState } from 'react'
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { Button } from '../ui/actions/Actions'
import { TreePicker } from '../ui/fields/TreePicker'
import { FolderPicker } from '../ui/fields/FolderPicker'
import { Dialog, DialogClose } from '../ui/floating/Dialog'
import { ToastProvider } from '../ui/feedback/Toast'
import { directoryModel } from './treeDirectories'
import { pickerDirectories } from './pickerDirectories'
import { MoveExamples } from './MoveExamples'
import layout from './Containers.module.scss'
import styles from './TreePickerSamples.module.scss'

function Samples({ zh }: { zh: boolean }) {
  const [rows, setRows] = useState(pickerDirectories)
  const [choice, choose] = useState('faces')
  const [value, select] = useState<string | null>('desktop')
  const [draft, setDraft] = useState<string | null>(null)
  const [parent, setParent] = useState<string | null>(null)
  const [destination, exportTo] = useState<string | null>(null)
  const model = useMemo(() => directoryModel(rows, zh), [rows, zh])
  const basic = useMemo(
    () =>
      directoryModel(rows, zh, id =>
        id === 'characters' ? (zh ? '请选择下一级目录' : 'Choose a subfolder') : undefined,
      ),
    [rows, zh],
  )
  const common = {
    searchLabel: zh ? '搜索文件夹' : 'Search folders',
    clearLabel: zh ? '清空搜索' : 'Clear search',
    emptyLabel: zh ? '没有匹配的文件夹' : 'No matching folders',
    placeholder: zh ? '请选择文件夹' : 'Choose a folder',
  }
  const field = { ...common, root: model.items[0], mode: 'popover' as const, onValueChange: select }
  return (
    <>
      <div className={styles.examples}>
        <section>
          <h2>{zh ? '树形单选' : 'Tree selection'}</h2>
          <TreePicker
            label={zh ? '树形单选' : 'Tree selection'}
            emptyLabel={common.emptyLabel}
            items={basic.items}
            value={choice}
            onValueChange={choose}
          />
          <p>{zh ? '「兽设」仅可展开，子目录可以选择。' : 'Expand Characters to select a subfolder.'}</p>
        </section>
        <section>
          <h2>{zh ? '内嵌选择' : 'Embedded'}</h2>
          <FolderPicker
            {...common}
            mode="embedded"
            root={model.items[0]}
            label={zh ? '文件夹' : 'Folders'}
            value={value}
            onValueChange={select}
            pathLabel={zh ? '目标' : 'Target'}
          />
        </section>
        <section>
          <h2>{zh ? '浮层选择' : 'Popover'}</h2>
          <div className={styles.fields}>
            <FolderPicker {...field} label={zh ? '保存位置' : 'Location'} value={value} />
            <FolderPicker
              {...field}
              root={basic.items[0]}
              label={zh ? '父目录' : 'Parent'}
              value={parent}
              onValueChange={setParent}
            />
            <FolderPicker {...field} label={zh ? '禁用' : 'Disabled'} value="inbox" disabled />
            <FolderPicker {...field} label={zh ? '只读' : 'Read only'} value="ref" readOnly />
            <FolderPicker
              {...field}
              label={zh ? '导出位置' : 'Export to'}
              value={destination}
              onValueChange={exportTo}
              error={destination ? undefined : zh ? '请选择可写入的文件夹' : 'Choose a writable folder'}
            />
          </div>
        </section>
      </div>
      <h2>{zh ? '目录操作' : 'Folder actions'}</h2>
      <div className={styles.actions}>
        <MoveExamples zh={zh} rows={rows} setRows={setRows} labels={common} />
        <Dialog
          title={zh ? '选择位置' : 'Choose location'}
          trigger={<Button>{zh ? '弹窗内选择' : 'Pick in dialog'}</Button>}
          onOpenChange={open => {
            if (open) setDraft(value)
          }}
          footer={
            <>
              <DialogClose render={<Button variant="ghost">{zh ? '取消' : 'Cancel'}</Button>} />
              <DialogClose
                onClick={() => select(draft)}
                render={<Button variant="primary">{zh ? '完成' : 'Done'}</Button>}
              />
            </>
          }
        >
          <FolderPicker
            {...field}
            label={zh ? '目标目录' : 'Destination'}
            value={draft}
            onValueChange={setDraft}
          />
        </Dialog>
      </div>
    </>
  )
}

export function TreePickerSamples({ zh }: { zh: boolean }) {
  const [version, reset] = useState(0)
  return (
    <article className={layout.page}>
      <div className={layout.inline}>
        <h1>TreePicker</h1>
        <Button size="sm" icon={<ArrowCounterClockwiseIcon />} onClick={() => reset(v => v + 1)}>
          {zh ? '重置示例' : 'Reset example'}
        </Button>
      </div>
      <ToastProvider
        key={version}
        label={zh ? '操作通知' : 'Notifications'}
        closeLabel={zh ? '关闭通知' : 'Dismiss notification'}
      >
        <Samples zh={zh} />
      </ToastProvider>
    </article>
  )
}
