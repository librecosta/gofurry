import type { ReactNode } from 'react'
import { cnDeploymentFilings, icpFilingLookup } from '../deployment-filings'
import { localizedPath, type Locale, type Region } from '../locale-path'
import { libreCostaOrigins } from '../main/destinations'
import { ButtonLink, InternalLink, Link } from '../main/ui/actions'
import { Table } from '../main/ui/data-display'
import { contactEmail, contactMailto, CopyContactEmail } from './contact-email'
import { legalCopy, legalUpdatedOn } from './legal-copy'
import { LegalReading } from './legal-reading'
import styles from './legal.module.scss'

export const legalDescription = {
  zh: 'GoFurry 法律声明拟定稿，说明运营主体、知识产权、内容与数据来源、第三方许可、广告合作和权利通知。',
  en: 'Draft GoFurry legal notice covering the website operator, intellectual property, data sources, third-party licenses, advertising, and rights notices.',
}

const repository = 'https://github.com/librecosta/gofurry'
const ccBy = 'https://creativecommons.org/licenses/by/4.0/'
const sources = [
  null,
  'https://store.steampowered.com/',
  null,
  null,
  null,
  'https://www.qweather.com/',
  'https://db-ip.com/db/download/ip-to-city-lite',
  'https://www.geonames.org/export/',
]

function LegalTable({ caption, headers, rows }: {
  caption: string
  headers?: readonly [string, string]
  rows: readonly (readonly [ReactNode, ReactNode])[]
}) {
  return <div className={styles.table}>
    <Table caption={caption} hideCaption size="compact">
      {headers && <thead><tr><th scope="col">{headers[0]}</th><th scope="col">{headers[1]}</th></tr></thead>}
      <tbody>{rows.map(([name, detail], index) => <tr key={index}>
        <th scope="row">{name}</th>
        <td>{detail}</td>
      </tr>)}</tbody>
    </Table>
  </div>
}

export function Legal({ locale, region }: { locale: Locale; region: Region }) {
  const text = legalCopy[locale]
  const zh = locale === 'zh'
  const email = <Link href={contactMailto()}>{contactEmail}</Link>
  const operatorValues = [
    <><span lang="zh-Hans">成都远岸开物科技有限公司</span>{!zh && ' (Chengdu Yuanan Kaiwu Technology Co., Ltd.)'}</>,
    'LibreCosta',
    'GoFurry',
    <Link href="https://go-furry.com/">go-furry.com</Link>,
    <Link href="https://gofurry.com/">gofurry.com</Link>,
    <Link href={libreCostaOrigins[region]}>{new URL(libreCostaOrigins[region]).hostname}</Link>,
    email,
  ]
  const operatorRows = text.operatorRows.map((label, index): [string, ReactNode] => [label, operatorValues[index]])
  if (region === 'CN') {
    const { icp, publicSecurity } = cnDeploymentFilings
    if (icp) operatorRows.push([text.icp, <Link href={icpFilingLookup}>{icp.number}</Link>])
    if (publicSecurity) operatorRows.push([text.security, <Link href={publicSecurity.queryUrl}>{publicSecurity.number}</Link>])
  }
  const bsd = 'BSD 3-Clause'
  const licenseRows = [
    ['GoFurry', <Link href={repository + '/blob/develop/LICENSE'}>{bsd}</Link>],
    ['LibreCosta Website', <Link href="/License/librecosta-website.txt">{bsd}</Link>],
    ['Tool4Furry', <Link href="/License/tool4furry-editorial-links.txt">{bsd}</Link>],
    ['TuneShape', <span className={styles.links}>
      <Link href="/License/tuneshape-liquid-carousel.txt">{zh ? '轮播渲染（MIT）' : 'Carousel renderer (MIT)'}</Link>
      <Link href={repository + '/blob/develop/apps/web/src/main/ui/TuneShape.LICENSE.txt'}>{zh ? '阅读进度条（MIT）' : 'Scroll gauge (MIT)'}</Link>
    </span>],
    ['QWeather Icons', <span className={styles.links}>
      <Link href="https://icons.qweather.com/en/about/">© QWeather</Link>
      <Link href="/weather/LICENSE.txt">{zh ? '代码（MIT）' : 'Code (MIT)'}</Link>
      <Link href={ccBy}>{zh ? '图标设计（CC BY 4.0）' : 'Icon design (CC BY 4.0)'}</Link>
    </span>],
    ['Phosphor Icons', <Link href="/License/phosphor-icons.txt">MIT</Link>],
    [zh ? '字体及字标' : 'Fonts and wordmark', <span className={styles.links}>
      <Link href="/License/inter-OFL.txt">Inter</Link>
      <Link href="/License/noto-sans-sc-OFL.txt">Noto Sans SC</Link>
      <Link href="/License/manrope-OFL.txt">Manrope</Link>
      <Link href="/brand/nunito-OFL.txt">Nunito</Link>
      <span>SIL OFL 1.1</span>
    </span>],
  ] as const

  return <LegalReading locale={locale} updatedOn={legalUpdatedOn}
    notice={zh ? '待正式法律审阅的拟定稿，仅供开发验收。' : 'Draft pending legal review, for development review only.'}
    sections={[
    { id: 'website-operator', title: text.operator, body: <LegalTable caption={text.operator} rows={operatorRows} /> },
    { id: 'intellectual-property', title: text.intellectualProperty, body: text.brand.map(p => <p key={p}>{p}</p>) },
    { id: 'data-sources', title: text.sources, body: <>
      <p>{text.sourceIntro}</p>
      <LegalTable caption={text.sources} headers={text.sourceHeaders} rows={text.sourceRows.map(([name, description], index) => {
        const href = sources[index]
        return [
          href ? <Link href={href}>{name}</Link> : name,
          <>{description}{index === 5 && <> <Link href={zh ? 'https://dev.qweather.com/docs/terms/attribution/' : 'https://dev.qweather.com/en/docs/terms/attribution/'}>
            {zh ? '和风天气署名规则' : 'QWeather attribution requirements'}
          </Link></>}{index >= 6 && <> <Link href={ccBy}>CC BY 4.0</Link></>}</>,
        ]
      })} />
      <p>{text.sourceLimits}</p>
    </> },
    { id: 'licenses', title: text.licenses, body: <>
      <p>{text.licenseIntro} <Link href={repository}>{text.repository}</Link></p>
      <LegalTable caption={text.licenses} headers={text.licenseHeaders} rows={licenseRows} />
      {text.licenseCopy.map(p => <p key={p}>{p}</p>)}
    </> },
    { id: 'third-party-content', title: text.independence, body: text.thirdParty.map(p => <p key={p}>{p}</p>) },
    { id: 'commercial-disclosure', title: text.advertising, body: <>
      {text.commercial.map(p => <p key={p}>{p}</p>)}
      <p><InternalLink to={localizedPath('/advertising', locale, region)}>{text.advertisingLink}</InternalLink></p>
    </> },
    { id: 'rights-notices', title: text.notices, body: <>
      <h3>{text.submission}</h3>
      <p>{text.submissionText}</p>
      <div className={styles.email}>
        <Link href={contactMailto(text.subject)}>{contactEmail}</Link>
        <CopyContactEmail locale={locale} />
        <ButtonLink href={contactMailto(text.subject)} size="compact">{text.send}</ButtonLink>
      </div>
      <p>{text.subjectLabel} <strong>{text.subject}</strong></p>
      <h3>{text.information}</h3>
      <ul>{text.items.map(item => <li key={item}>{item}</li>)}</ul>
      <p>{text.necessary}</p>
      <h3 id="rights-notices-review">{text.review}</h3>
      <div className={styles.timeline}>
        <ol role="list" aria-labelledby="rights-notices-review">
          {text.steps.map((label, index) => <li key={label}>
            <span aria-hidden="true">0{index + 1}</span>
            <strong>{label}</strong>
          </li>)}
        </ol>
      </div>
      {text.procedure.map(p => <p key={p}>{p}</p>)}
    </> },
    { id: 'legal-contact', title: text.contact, body: <ul>
      <li>{email}</li>
      <li><InternalLink to={localizedPath('/contact', locale, region)}>{text.contactLink}</InternalLink></li>
      <li><InternalLink to={localizedPath('/terms', locale, region)}>{text.terms}</InternalLink></li>
      <li><InternalLink to={localizedPath('/privacy', locale, region)}>{text.privacy}</InternalLink></li>
    </ul> },
  ]} />
}
