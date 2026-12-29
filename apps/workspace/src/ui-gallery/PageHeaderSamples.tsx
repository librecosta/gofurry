import { useRef } from 'react'
import { ArrowsOutSimpleIcon } from '@phosphor-icons/react/dist/csr/ArrowsOutSimple'
import { Button } from '../ui/actions/Actions'
import { PageHeader, Toolbar, ToolbarGroup } from '../ui/components/PageHeader'
import { SearchField } from '../ui/fields/SearchField'
import { ResourceFilter, ResourceChips } from './ResourceControls'
import { resources } from './previews/inspectorResources'
import { useResourceQuery } from './previews/useResourceQuery'
import layout from './Containers.module.scss'
import styles from './ResourceToolbar.module.scss'

export function PageHeaderSamples({ zh }: { zh: boolean }) {
  const query = useResourceQuery(resources, zh)
  const search = useRef<HTMLInputElement>(null)
  const label = zh ? '搜索图片' : 'Search images'
  const locale = zh ? 'zh' : 'en'
  const title = zh
    ? '参考资料 / 桌面壁纸与角色设定 / 北地风光 · 冬季山林与暮色中的狐狸'
    : 'References / Wallpaper and character studies / Northern landscapes and the forest at dusk'
  return (
    <main className={layout.page}>
      <h1>PageHeader &amp; Toolbar</h1>
      <section className={styles.example}>
        <PageHeader
          title={zh ? '全部图片' : 'All images'}
          count={query.count}
          actions={
            <Button
              variant="primary"
              icon={<ArrowsOutSimpleIcon />}
              onClick={() => location.assign('?preview=full#inspector-panel')}
            >
              {zh ? '完整预览' : 'Full preview'}
            </Button>
          }
        />
        <Toolbar label={zh ? '资源工具' : 'Resource tools'}>
          <ToolbarGroup className={styles.query}>
            <SearchField
              ref={search}
              className={styles.search}
              hideLabel
              label={label}
              placeholder={label}
              clearLabel={zh ? '清空搜索' : 'Clear search'}
              value={query.search}
              onValueChange={query.setSearch}
            />
            <ResourceFilter query={query} zh={zh} compact={false} />
          </ToolbarGroup>
        </Toolbar>
        <ResourceChips zh={zh} query={query} search={search} limit={1} />
      </section>
      <section className={styles.example}>
        <PageHeader
          title={title}
          count={(12864).toLocaleString(locale)}
          description={zh ? '最近上传' : 'Recently uploaded'}
        />
      </section>
    </main>
  )
}
