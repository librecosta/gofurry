import { useState } from 'react'
import { SegmentedControl } from '../../main/ui/choices'
import { Table } from '../../main/ui/data-display'
import { ArticleHeading, Figure, Prose, SourceReference } from '../../main/ui/reading'
import { ReadingComponents } from './main-reading-components'
import { Specimen } from './main-specimen'
import styles from './main-reading.module.scss'

const views = [{ value: 'components', label: 'Components' }, { value: 'article', label: 'Article preview' }] as const
const languages = [{ value: 'en', label: 'English' }, { value: 'zh', label: <span lang="zh-Hans">简体中文</span> }] as const
const sharingImage = { src: '/brand/gofurry-og.png', width: 1200, height: 630 }
const titleId = 'reading-article-title'

export function Reading() {
  const [view, setView] = useState<'components' | 'article'>('components')
  const [language, setLanguage] = useState<'en' | 'zh'>('en')
  return <Specimen id="reading" title="Reading" surface="canvas"
    description="Long-form typography and article components in English and Simplified Chinese."
    sources={ [['Prose and reading components', 'main/ui/reading.tsx'], ['Reading styles', 'main/ui/reading.module.scss'], ['Shared table', 'main/ui/data-display.tsx']] }
    usage={`<Prose as="article" aria-labelledby="article-title">
  <ArticleHeading id="article-title" title={title} lead={lead} metadata={metadata} />
  <h2>Section title</h2>
  <p>Article text with <a href="/sites/directory">a native link</a>.</p>
  <Figure src={image} alt={alt} width={1200} height={630} caption={caption}
    credit={<SourceReference label="Image credit" name={publisher} href={image} />} />
  <Table caption="References" minInlineSize="32rem">{rows}</Table>
  <pre tabIndex={0} role="region" aria-label="Example markup"><code>{example}</code></pre>
  <p><SourceReference name={sourceName} href={originalURL} /></p>
</Prose>`}>
    <div className={styles.controls}>
      <SegmentedControl label="Reading display" choices={views} value={view} onChange={setView} />
      <SegmentedControl label="Example language" choices={languages} value={language} onChange={setLanguage} />
    </div>
    {view === 'components' ? <ReadingComponents language={language} sharingImage={sharingImage} />
      : <ReadingArticle language={language} />}
  </Specimen>
}

export function ReadingArticle({ language }: { language: 'zh' | 'en' }) {
  return language === 'en' ? <EnglishArticle /> : <ChineseArticle />
}

function EnglishArticle() {
  return <Prose as="article" aria-labelledby={titleId} lang="en">
    <ArticleHeading id={titleId} title="A useful directory entry starts with the reader"
      lead="A name and a link can get someone to a site. A few well-chosen details can help them decide whether to go."
      metadata={[{ text: 'GoFurry Editorial' }, { text: 'Field notes' }]} />

    <h2>Write for a first visit</h2>
    <p>A reader browsing a directory may be looking for a convention schedule, a forum to join or something to read on the way home. Start with <strong>what they can find</strong> and who keeps it available. A short description can be more useful than a detailed account of how the site began.</p>
    <p>Use the words people would look for themselves. <em>A volunteer-run archive of past convention programs</em> gives the reader a clear destination. In the <a href="/sites/directory">GoFurry site directory</a>, that also helps distinguish an archive from the current organizer’s website.</p>

    <h3>Check the destination</h3>
    <p>Follow the public link and see what a new visitor actually lands on. If a useful resource lives several steps from the homepage, describe the route in plain language.</p>
    <ol>
      <li>Open the entry’s public website in a fresh tab.</li>
      <li>Check the parts a new visitor might need first.
        <ul>
          <li>Look for a schedule, a project index or a clear place to get started.</li>
          <li>Note whether the relevant page needs an account.</li>
        </ul>
      </li>
      <li>Use the site's current name and link to the canonical address.</li>
    </ol>
    <blockquote><p>A good description gives the reader enough context to decide whether the next click is worth making.</p></blockquote>

    <h4>Keep the name visible in shared images</h4>
    <p>A listing may reach readers as a preview in a chat or a feed. Check that its name remains legible when the image is small, and keep the title available as text.</p>
    <Figure {...sharingImage} alt="GoFurry wordmark on a warm orange background"
      caption="GoFurry’s public sharing graphic keeps the wordmark clear at preview size."
      credit={<SourceReference label="Image credit" name="GoFurry brand assets" href={sharingImage.src} />} />

    <h2>Record details that can be checked</h2>
    <p>Use a brief set of fields to record what you observed. The same fields should make sense for a single site or for several entries being reviewed together.</p>
    <Table caption="Information to verify before publication" minInlineSize="36rem">
      <thead><tr><th scope="col">Field</th><th scope="col">What to verify</th><th scope="col">Where to look</th></tr></thead>
      <tbody>
        <tr><th scope="row">Name</th><td>The current public name</td><td>Homepage or about page</td></tr>
        <tr><th scope="row">Category</th><td>The site's main purpose</td><td>Public navigation</td></tr>
        <tr><th scope="row">Language</th><td>The language of the primary content</td><td>Representative public pages</td></tr>
      </tbody>
    </Table>

    <h3>Make the source easy to revisit</h3>
    <p>Keep the original address in the record’s <code>source_url</code> field. A direct link gives future editors a way to verify the entry when the site moves, changes its name or publishes a new schedule.</p>
    <pre tabIndex={0} role="region" aria-label="Example directory record"><code>{`title: "Convention program archive"
category: "Events and organizations"
source_url: "https://example.org/convention/archive/programs-and-handbooks/"
languages: ["en", "zh"]`}</code></pre>
    <hr />
    <p><SourceReference name="GoFurry site directory" href="/sites/directory" /></p>
  </Prose>
}

function ChineseArticle() {
  return <Prose as="article" aria-labelledby={titleId} lang="zh-Hans">
    <ArticleHeading id={titleId} title="写一条能帮助读者做决定的目录介绍"
      lead="名称和链接能把读者带到网站。几条选得恰当的信息，能帮助他们判断这个网站是否值得打开。"
      metadata={[{ text: 'GoFurry 编辑组' }, { text: '编辑手记' }]} />
    <h2>从第一次访问的体验出发</h2>
    <p>浏览目录的人可能在找一份展会日程、一个可以加入的论坛，或是一篇能在回家路上读完的作品。先说明<strong>网站能提供什么</strong>，以及目前由谁维护。让读者先找到方向，再了解网站的来历。</p>
    <p>用读者平时会搜索的词。比如<em>由志愿者维护的历届展会手册档案</em>，就能在<a href="/zh/sites/directory">GoFurry 网站目录</a>里与当届主办方的官网区分开来。</p>
    <h3>核对打开链接后的页面</h3>
    <p>从一个新的标签页打开公开地址，像第一次访问的人一样检查它。如果资源藏在几层菜单里，在简介里简要写明怎么找到。</p>
    <ul>
      <li>确认网站显示的正式名称和目前可用的地址。</li>
      <li>检查新读者最可能寻找的内容。
        <ol><li>找到日程、作品索引或使用指引。</li><li>确认阅读相关页面是否需要登录。</li></ol>
      </li>
    </ul>
    <blockquote><p>一段好的简介，会在读者点击之前先回答一个问题：打开这个网站，我能找到什么？</p></blockquote>
    <h4>让分享图里的名称保持清晰</h4>
    <p>目录条目常以聊天预览的形式传播。检查名称缩小后是否可辨认，同时保留文本标题。</p>
    <Figure {...sharingImage} alt="浅橙色背景上的 GoFurry 字标" errorLabel="图片无法加载。"
      caption="GoFurry 的分享图在缩小后仍能看清字标。"
      credit={<SourceReference label="图片来源" name="GoFurry 品牌素材" href={sharingImage.src} />} />
    <h2>记录能够复核的信息</h2>
    <p>把名称、分类和语言写成可以逐项核对的资料。将原始链接存入 <code>source_url</code>，方便之后回到页面检查变动。</p>
    <table>
      <caption>发布前的核对项</caption>
      <thead><tr><th scope="col">字段</th><th scope="col">核对内容</th></tr></thead>
      <tbody>
        <tr><th scope="row">名称</th><td>网站当前使用的正式名称</td></tr>
        <tr><th scope="row">分类</th><td>站点主要提供的内容</td></tr>
        <tr><th scope="row">语言</th><td>主要公开页面所用的语言</td></tr>
      </tbody>
    </table>
    <pre tabIndex={0} role="region" aria-label="目录记录示例"><code>{`title: "历届展会手册档案"
category: "活动组织"
source_url: "https://example.org/convention/archive/programs-and-handbooks/"`}</code></pre>
    <hr />
    <p><SourceReference label="来源" name="GoFurry 网站目录" href="/zh/sites/directory" /></p>
  </Prose>
}
