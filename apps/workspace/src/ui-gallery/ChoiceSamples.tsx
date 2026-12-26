import { useState } from 'react'
import { ActionRow } from '../ui/actions/ActionRow'
import { Button } from '../ui/actions/Actions'
import { Checkbox, Radio, RadioGroup } from '../ui/choices/Choices'
import { Card } from '../ui/components/Card'
import layout from './Containers.module.scss'
import styles from './ChoiceSamples.module.scss'

type Sample = { zh: boolean }
const sizes = ['md', 'sm'] as const

function Surfaces({ zh }: Sample) {
  function sample(name: string) {
    return (
      <div>
        <h3 className={layout.label}>{name}</h3>
        <Checkbox
          label={zh ? '包含子文件夹' : 'Include subfolders'}
          description={zh ? '按名称查找图片' : 'Find images by name'}
        />
        <Checkbox label={zh ? '显示预览' : 'Show previews'} defaultChecked />
        <RadioGroup aria-label={name} defaultValue="fit" className={styles.horizontal}>
          <Radio value="fit" label={zh ? '适应' : 'Fit'} />
          <Radio value="fill" label={zh ? '填充' : 'Fill'} />
        </RadioGroup>
      </div>
    )
  }
  return (
    <>
      <h2>{zh ? '表面与选中状态' : 'Surfaces and selection'}</h2>
      <div className={styles.surfaces}>
        <div className={styles.panel} data-surface="canvas">
          {sample('Canvas')}
        </div>
        <Card>{sample('Subtle')}</Card>
        <Card variant="surface">{sample('Surface')}</Card>
        <Card variant="outline">{sample('Outline')}</Card>
        <div className={styles.panel} data-surface="elevated">
          {sample('Elevated')}
        </div>
      </div>
    </>
  )
}

function Collection({ zh }: Sample) {
  const items = zh
    ? ['风景图片', '角色插画', '摄影作品', '参考资料', '壁纸素材']
    : ['Landscapes', 'Character art', 'Photography', 'References', 'Wallpapers']
  const [picked, setPicked] = useState([0, 2])
  const all = picked.length === items.length
  return (
    <section>
      <div className={layout.inline}>
        <h2 className={styles.heading}>{zh ? '选择资源' : 'Select resources'}</h2>
        <output>
          {picked.length} / {items.length}
        </output>
      </div>
      <Checkbox
        label={zh ? '全选' : 'Select all'}
        checked={all}
        indeterminate={!all && picked.length > 0}
        onCheckedChange={next => setPicked(next ? items.map((_, i) => i) : [])}
      />
      <div className={styles.items}>
        {items.map((item, i) => (
          <Checkbox
            key={i}
            label={item}
            checked={picked.includes(i)}
            onCheckedChange={next =>
              setPicked(current => (next ? [...current, i] : current.filter(n => n !== i)))
            }
          />
        ))}
      </div>
    </section>
  )
}

function CheckSize({ zh, size }: Sample & { size: (typeof sizes)[number] }) {
  const [states, setStates] = useState<(boolean | 'mixed')[]>([false, true, 'mixed'])
  return (
    <div className={styles.size}>
      <strong>
        {size.toUpperCase()} · {size === 'md' ? 16 : 14} px
      </strong>
      {states.map((state, i) => (
        <Checkbox
          key={i}
          size={size}
          checked={state === true}
          indeterminate={state === 'mixed'}
          onCheckedChange={next =>
            setStates(current => current.map((value, index) => (i === index ? next : value)))
          }
          label={
            state === 'mixed'
              ? zh
                ? '半选'
                : 'Mixed'
              : state
                ? zh
                  ? '已选中'
                  : 'Checked'
                : zh
                  ? '未选中'
                  : 'Unchecked'
          }
        />
      ))}
    </div>
  )
}

export function CheckboxSamples({ zh }: Sample) {
  const [accepted, setAccepted] = useState(false)
  return (
    <article className={layout.page}>
      <h1>Checkbox</h1>
      <h2>{zh ? '尺寸与状态' : 'Sizes and states'}</h2>
      {sizes.map(size => (
        <CheckSize key={size} size={size} zh={zh} />
      ))}
      <div className={styles.size}>
        <strong>{zh ? '禁用' : 'Disabled'}</strong>
        <Checkbox disabled label={zh ? '未选中' : 'Unchecked'} />
        <Checkbox disabled defaultChecked label={zh ? '已选中' : 'Checked'} />
        <Checkbox disabled indeterminate label={zh ? '半选' : 'Mixed'} />
      </div>
      <div className={styles.columns}>
        <Collection zh={zh} />
        <section>
          <h2 className={styles.heading}>{zh ? '标签与说明' : 'Labels and descriptions'}</h2>
          <div className={styles.standalone}>
            <Checkbox aria-label={zh ? '选择图片' : 'Select image'} />
            <span>Hokkaido_0428.jpg</span>
          </div>
          <Checkbox
            label={zh ? '保留原始图片' : 'Keep originals'}
            description={
              zh
                ? '保留完整的原始文件，方便后续下载和重新处理。'
                : 'Keep the full source file for later downloads and editing.'
            }
          />
          <Checkbox
            label={
              zh
                ? '将 Winter Landscape 系列中的照片和插画按拍摄日期分别整理到对应的年份文件夹'
                : 'Organize photographs and illustrations from the Winter Landscape series in separate folders by year'
            }
            description={
              zh
                ? '如果图片不包含拍摄日期，将使用添加到图库的日期。已有的文件夹名称和原始文件名保持不变。'
                : 'Use the date the image was added if the capture date is missing. Existing folder names and original filenames are preserved.'
            }
          />
          <Checkbox
            readOnly
            defaultChecked
            label={zh ? '显示拍摄日期（只读）' : 'Show capture date (read-only)'}
          />
          <Checkbox
            required
            checked={accepted}
            onCheckedChange={setAccepted}
            label={zh ? '同意使用条款' : 'Accept the terms'}
            error={accepted ? undefined : zh ? '请先同意使用条款。' : 'Accept the terms to continue.'}
          />
        </section>
      </div>
      <Surfaces zh={zh} />
    </article>
  )
}

function Comparison({ zh }: Sample) {
  const [sort, setSort] = useState('recent')
  const [fit, setFit] = useState('fit')
  return (
    <>
      <h2>{zh ? '选中效果对照' : 'Selected appearance'}</h2>
      <p className={styles.note}>
        {zh
          ? '两侧选项同步。点击标签或按方向键切换，按 Tab 移到下一组。'
          : 'Both columns stay in sync. Click a label or use the arrow keys, then Tab to the next group.'}
      </p>
      <div className={styles.compare}>
        {['A · Solid', 'B · Ring'].map((name, i) => (
          <section key={name} className={i ? styles.ring : undefined}>
            <h3 className={styles.heading}>{name}</h3>
            <RadioGroup
              label={zh ? 'MD · 图片排序' : 'MD · Sort images'}
              aria-label={name + (zh ? ' 图片排序' : ' Sort images')}
              value={sort}
              onValueChange={setSort}
            >
              <Radio value="recent" label={zh ? '最近添加' : 'Newest first'} />
              <Radio value="old" label={zh ? '最早添加' : 'Oldest first'} />
              <Radio value="name" label={zh ? '文件名称' : 'File name'} />
              <Radio value="size" label={zh ? '文件大小' : 'File size'} />
            </RadioGroup>
            <RadioGroup
              label={zh ? 'SM · 图片适配' : 'SM · Image sizing'}
              aria-label={name + (zh ? ' 图片适配' : ' Image sizing')}
              value={fit}
              onValueChange={setFit}
            >
              <Radio size="sm" value="fit" label={zh ? '适应' : 'Fit'} />
              <Radio size="sm" value="fill" label={zh ? '填充' : 'Fill'} />
              <Radio size="sm" value="original" disabled label={zh ? '原始尺寸' : 'Original size'} />
            </RadioGroup>
          </section>
        ))}
      </div>
    </>
  )
}

function Settings({ zh }: Sample) {
  const [saved, setSaved] = useState('')
  return (
    <form
      onReset={() => setSaved('')}
      onChange={() => setSaved('')}
      onSubmit={e => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        const order = data.get('order') === 'date' ? (zh ? '添加日期' : 'Date added') : zh ? '名称' : 'Name'
        const preview = data.has('preview')
          ? zh
            ? '显示预览'
            : 'Show previews'
          : zh
            ? '隐藏预览'
            : 'Hide previews'
        setSaved(order + ' · ' + preview)
      }}
    >
      <h2 className={styles.heading}>{zh ? '本地显示设置' : 'Local display settings'}</h2>
      <RadioGroup
        name="order"
        required
        defaultValue="date"
        label={zh ? '文件夹排序' : 'Folder order'}
        className={styles.horizontal}
      >
        <Radio value="date" label={zh ? '添加日期' : 'Date added'} />
        <Radio value="size" disabled label={zh ? '大小' : 'Size'} />
        <Radio value="name" label={zh ? '名称' : 'Name'} />
      </RadioGroup>
      <Checkbox
        name="preview"
        value="preview"
        defaultChecked
        label={zh ? '显示封面预览' : 'Show cover previews'}
      />
      <ActionRow>
        <Button type="reset" variant="ghost">
          {zh ? '重置' : 'Reset'}
        </Button>
        <Button type="submit">{zh ? '应用示例' : 'Apply example'}</Button>
        <output>{saved}</output>
      </ActionRow>
    </form>
  )
}

export function RadioSamples({ zh }: Sample) {
  const [quality, setQuality] = useState('')
  return (
    <article className={layout.page}>
      <h1>Radio</h1>
      <Comparison zh={zh} />
      <div className={styles.columns}>
        <section>
          <h2 className={styles.heading}>{zh ? '可用性与错误' : 'Availability and errors'}</h2>
          <RadioGroup
            label={zh ? '缩略图（禁用）' : 'Thumbnails (disabled)'}
            disabled
            className={styles.horizontal}
            defaultValue="square"
          >
            <Radio value="square" label={zh ? '方形' : 'Square'} />
            <Radio value="natural" label={zh ? '原始比例' : 'Original ratio'} />
          </RadioGroup>
          <RadioGroup
            label={zh ? '方向（只读）' : 'Orientation (read-only)'}
            readOnly
            defaultValue="landscape"
            className={styles.horizontal}
          >
            <Radio value="landscape" label={zh ? '横向' : 'Landscape'} />
            <Radio value="portrait" label={zh ? '纵向' : 'Portrait'} />
          </RadioGroup>
          <RadioGroup
            label={zh ? '预览质量' : 'Preview quality'}
            required
            name="quality"
            value={quality}
            onValueChange={setQuality}
            error={!quality ? (zh ? '请选择预览质量。' : 'Choose a preview quality.') : undefined}
          >
            <Radio
              value="full"
              label={
                zh
                  ? '始终使用原始分辨率显示图库中的大幅插画和全景照片'
                  : 'Always show large illustrations and panoramas at their original resolution'
              }
              description={
                zh
                  ? '图片保留更多细节，加载时间可能更长。'
                  : 'Preserve more detail at the cost of longer loading times.'
              }
            />
            <Radio value="auto" label={zh ? '按窗口大小自动适配' : 'Match the window'} />
          </RadioGroup>
        </section>
        <Settings zh={zh} />
      </div>
      <Surfaces zh={zh} />
    </article>
  )
}
