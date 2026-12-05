import directoryPortrait from '../../../../../docs/figures/d2-b/directory-mobile-dark.jpg'
import { Table } from '../../main/ui/data-display'
import { ArticleHeading, Figure, Prose, SourceReference } from '../../main/ui/reading'
import styles from './main-reading.module.scss'

const headings = ['h1', 'h2', 'h3', 'h4'] as const
const samples = {
  en: {
    articleTitle: 'A field guide to the furry web',
    lead: 'Find independent projects, local events and places to meet other fans.',
    metadata: [{ text: 'GoFurry Editorial' }, { text: 'Field notes' }],
    headings: ['The furry web', 'Community resources', 'Convention programs', 'Recent editions'],
    body: <p>Record the <strong>current public name</strong> and describe the site in <em>one clear sentence</em>. See the <a href="/sites/directory">GoFurry site directory</a> for examples.</p>,
    ordered: ['Open the home page.', 'Verify the public address.'],
    nested: ['Programs', 'Schedules'],
    outsideList: 'Community links',
    quote: 'A good entry gives the reader a clear reason to follow the link.',
    quoteAfter: 'Keep a direct link to the original when you record the entry.',
    figures: {
      landscape: { title: 'Landscape', alt: 'GoFurry wordmark on a warm orange background', caption: 'GoFurry’s public sharing graphic.' },
      portrait: { title: 'Portrait', alt: 'GoFurry’s mobile website directory in dark mode', caption: 'The directory on a narrow screen.' },
      small: { title: 'Small image', alt: 'GoFurry favicon' },
      brand: 'GoFurry brand assets',
      archive: 'Directory documentation',
      credit: 'Image credit',
      error: 'Image unavailable.',
    },
    table: {
      caption: 'Publication checks',
      headers: ['Field', 'What to verify'],
      rows: [['Name', 'Current site title'], ['Language', 'Primary content language']],
    },
    inlineCode: <p>Keep the verified address in the <code>source_url</code> field.</p>,
    code: 'title: "Convention program archive"\nsource_url: "https://example.org/convention/archive/programs-and-handbooks/"',
    codeLabel: 'Example directory record',
    source: { label: 'Source', name: 'GoFurry site directory', href: '/sites/directory' },
  },
  zh: {
    articleTitle: '兽圈网络寻访指南',
    lead: '发现独立创作、本地活动和可以结识同好的社区。',
    metadata: [{ text: 'GoFurry 编辑组' }, { text: '编辑手记' }],
    headings: ['兽圈网站', '社区资源', '展会手册', '最近更新'],
    body: <p>记录网站<strong>当前的正式名称</strong>，再用<em>一句清楚的话</em>说明它提供什么。可以参阅 <a href="/zh/sites/directory">GoFurry 网站目录</a>中的条目。</p>,
    ordered: ['打开网站首页。', '核对公开地址。'],
    nested: ['活动手册', '活动日程'],
    outsideList: '社区链接',
    quote: '一条好的介绍，会让读者知道为什么值得打开这个链接。',
    quoteAfter: '记录条目时，附上一条可以直接打开原文的链接。',
    figures: {
      landscape: { title: '横向图片', alt: '浅橙色背景上的 GoFurry 字标', caption: 'GoFurry 的公开分享图。' },
      portrait: { title: '纵向图片', alt: '暗色主题下的 GoFurry 移动端网站目录', caption: '窄屏上的网站目录。' },
      small: { title: '小尺寸图片', alt: 'GoFurry 网站图标' },
      brand: 'GoFurry 品牌素材',
      archive: '目录设计文档',
      credit: '图片来源',
      error: '图片无法加载。',
    },
    table: {
      caption: '发布前的核对项',
      headers: ['字段', '核对内容'],
      rows: [['名称', '网站当前标题'], ['语言', '主要内容所用语言']],
    },
    inlineCode: <p>把核实过的地址记录在 <code>source_url</code> 字段。</p>,
    code: 'title: "历届展会手册档案"\nsource_url: "https://example.org/convention/archive/programs-and-handbooks/"',
    codeLabel: '目录记录示例',
    source: { label: '来源', name: 'GoFurry 网站目录', href: '/zh/sites/directory' },
  },
}

export function ReadingComponents({ language, sharingImage }: {
  language: keyof typeof samples
  sharingImage: { src: string; width: number; height: number }
}) {
  const sample = samples[language]
  const { figures, table } = sample
  return <div className={styles.examples} lang={language === 'zh' ? 'zh-Hans' : 'en'}>
    <section aria-labelledby="reading-heading-example">
      <h3 id="reading-heading-example" lang="en">ArticleHeading</h3>
      <ArticleHeading as="h4" title={sample.articleTitle} lead={sample.lead} metadata={sample.metadata} />
    </section>

    <section aria-labelledby="reading-type-example">
      <h3 id="reading-type-example" lang="en">Typography</h3>
      <div className={styles.typeScale}>
        {headings.map((Heading, index) => <div className={styles.typeRow} key={Heading}>
          <span lang="en">{Heading.toUpperCase()}</span>
          <Prose width="available"><Heading>{sample.headings[index]}</Heading></Prose>
        </div>)}
      </div>
      <Prose className={styles.typeBody}>{sample.body}</Prose>
    </section>

    <section aria-labelledby="reading-lists-example">
      <h3 id="reading-lists-example" lang="en">Lists</h3>
      <div className={styles.lists}>
        <Prose><ol>{sample.ordered.map(item => <li key={item}>{item}</li>)}</ol></Prose>
        <Prose><ul>
          <li>{sample.headings[2]}
            <ul>{sample.nested.map(item => <li key={item}>{item}</li>)}</ul>
          </li>
          <li>{sample.outsideList}</li>
        </ul></Prose>
      </div>
    </section>

    <section aria-labelledby="reading-quote-example">
      <h3 id="reading-quote-example" lang="en">Blockquote &amp; Divider</h3>
      <Prose><blockquote><p>{sample.quote}</p></blockquote><hr /><p>{sample.quoteAfter}</p></Prose>
    </section>

    <section aria-labelledby="reading-figure-example">
      <h3 id="reading-figure-example" lang="en">Figure</h3>
      <div className={styles.images}>
        <div>
          <h4>{figures.landscape.title}</h4>
          <Figure {...sharingImage} alt={figures.landscape.alt} errorLabel={figures.error} caption={figures.landscape.caption}
            credit={<SourceReference label={figures.credit} name={figures.brand} href={sharingImage.src} />} />
        </div>
        <div>
          <h4>{figures.portrait.title}</h4>
          <Figure src={directoryPortrait} width={390} height={850} alt={figures.portrait.alt} errorLabel={figures.error}
            caption={figures.portrait.caption} credit={<SourceReference label={figures.credit} name={figures.archive} href={directoryPortrait} />} />
        </div>
        <div>
          <h4>{figures.small.title}</h4>
          <Figure src="/brand/gofurry-favicon.png" width={96} height={96} alt={figures.small.alt} errorLabel={figures.error} />
        </div>
      </div>
    </section>

    <section aria-labelledby="reading-table-example">
      <h3 id="reading-table-example" lang="en">Table</h3>
      <Prose><Table caption={table.caption} minInlineSize="24rem">
        <thead><tr>{table.headers.map(header => <th key={header} scope="col">{header}</th>)}</tr></thead>
        <tbody>
          {table.rows.map(([field, detail]) => <tr key={field}><th scope="row">{field}</th><td>{detail}</td></tr>)}
        </tbody>
      </Table></Prose>
    </section>

    <section aria-labelledby="reading-code-example">
      <h3 id="reading-code-example" lang="en">Inline Code &amp; Preformatted Text</h3>
      <Prose>{sample.inlineCode}<pre tabIndex={0} role="region" aria-label={sample.codeLabel}><code>{sample.code}</code></pre></Prose>
    </section>

    <section aria-labelledby="reading-source-example">
      <h3 id="reading-source-example" lang="en">SourceReference</h3>
      <Prose><p><SourceReference {...sample.source} /></p></Prose>
    </section>
  </div>
}
