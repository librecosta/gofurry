import { useState } from 'react'
import { Button } from '../ui/actions/Actions'
import { ActionRow } from '../ui/actions/ActionRow'
import { Card } from '../ui/components/Card'
import { TextField } from '../ui/fields/TextField'
import { Textarea } from '../ui/fields/Textarea'
import layout from './Containers.module.scss'
import styles from './FieldSamples.module.scss'

type Sample = { zh: boolean }
const notes = '冬季旅行 · Hokkaido\n傍晚的雪落在海边。❄️'
const links =
  'https://example.org/landscape\nhttps://example.org/winter\nhttps://example.org/coast\nhttps://example.org/forest\nhttps://example.org/lake'
const caption = 'Soft winter light over the harbour, with a line of footprints in the fresh snow.'
const lines = [notes, caption, '海岸与树林之间的步道。', links].join('\n')

function Heights({ zh }: Sample) {
  const [value, setValue] = useState('')
  return (
    <>
      <div className={styles.intro}>
        <Textarea
          label="Manual · Vertical"
          defaultValue={notes}
          description={zh ? '拖动右下角调整高度。' : 'Drag the lower corner to resize.'}
        />
        <Textarea
          label="Fixed · None"
          variant="outline"
          resize="none"
          defaultValue={links}
          description={zh ? '固定四行，超出后内部滚动。' : 'Four rows with internal scrolling.'}
        />
      </div>
      <div className={styles.auto}>
        <Textarea
          label="Auto"
          resize="auto"
          rows={2}
          maxRows={8}
          value={value}
          onChange={e => setValue(e.target.value)}
          placeholder={zh ? '输入多行图片整理备注' : 'Write your notes on multiple lines'}
          description={zh ? '按内容自动调整，最少 2 行，最多 8 行。' : 'Grows from two to eight rows.'}
        />
        <ActionRow>
          <Button size="sm" onClick={() => setValue(notes + '\n' + caption)}>
            {zh ? '填入示例' : 'Use example'}
          </Button>
          <Button size="sm" onClick={() => setValue(lines)}>
            {zh ? '填入长文' : 'Use long text'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setValue('')}>
            {zh ? '清空' : 'Clear'}
          </Button>
        </ActionRow>
      </div>
    </>
  )
}

function Counts({ zh }: Sample) {
  const [value, update] = useState('Winter landscape · Hokkaido')
  return (
    <div className={styles.grid}>
      <Textarea
        label={zh ? '接近上限' : 'Near limit'}
        defaultValue="Hokkaido · 北海道风景 🌊"
        rows={2}
        maxLength={20}
        showCount
      />
      <Textarea
        label={zh ? '达到上限' : 'At limit'}
        defaultValue="2026 冬季旅行"
        rows={2}
        maxLength={9}
        showCount
      />
      <Textarea
        label={zh ? '外部值超限' : 'Over limit'}
        value={value}
        onChange={e => update(e.target.value)}
        description={zh ? '保留原文，可直接删减。' : 'Original text retained. Edit to shorten.'}
        keepDescription
        error={
          value.length > 20 ? (zh ? '请缩短至 20 个字符以内。' : 'Shorten to 20 characters.') : undefined
        }
        rows={2}
        maxLength={20}
        showCount
      />
    </div>
  )
}

function EditImage({ zh }: Sample) {
  const [saved, save] = useState(false)
  return (
    <form
      className={styles.stack}
      onSubmit={e => {
        e.preventDefault()
        save(true)
      }}
      onChange={() => save(false)}
      onReset={() => save(false)}
    >
      <div className={styles.grid}>
        <TextField label={zh ? '图片名称' : 'Image name'} name="image" defaultValue="Winter landscape" />
        <TextField label={zh ? '作者' : 'Author'} name="author" defaultValue="Faolan Grey" />
      </div>
      <Textarea
        label={zh ? '图片描述' : 'Image description'}
        name="description"
        defaultValue={notes}
        resize="auto"
        rows={2}
        description={zh ? '可使用多行文字和 Emoji。' : 'Use multiple lines and emoji.'}
        maxLength={500}
        showCount
      />
      <ActionRow>
        <Button variant="ghost" type="reset">
          {zh ? '取消' : 'Cancel'}
        </Button>
        <Button variant="primary" type="submit">
          {zh ? '保存' : 'Save'}
        </Button>
        <output>
          {saved && (zh ? '仅本地演示，未写入资源。' : 'Local example only. No files changed.')}
        </output>
      </ActionRow>
    </form>
  )
}

export function TextareaSamples({ zh }: Sample) {
  return (
    <article className={layout.page}>
      <h1>Textarea</h1>
      <Heights zh={zh} />
      <h2>{zh ? '字符计数' : 'Character counts'}</h2>
      <Counts zh={zh} />
      <h2>{zh ? '状态与表面' : 'States and surfaces'}</h2>
      <div className={styles.grid}>
        <Card>
          <Textarea
            label={zh ? '只读资源信息' : 'Read-only details'}
            readOnly
            resize="none"
            rows={3}
            defaultValue={'IMG-0428.webp\n2048 × 1536\n36.18 MB'}
          />
        </Card>
        <Card variant="surface">
          <Textarea label={zh ? '禁用' : 'Disabled'} disabled rows={3} defaultValue={notes} />
        </Card>
        <Card variant="outline">
          <Textarea
            label={zh ? '插画来源' : 'Illustration source'}
            variant="outline"
            rows={3}
            defaultValue="example."
            error={zh ? '请输入完整的来源地址。' : 'Enter a complete URL.'}
          />
        </Card>
      </div>
      <h2>{zh ? '编辑图片信息' : 'Edit image details'}</h2>
      <EditImage zh={zh} />
    </article>
  )
}
