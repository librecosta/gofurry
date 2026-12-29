import { Fragment, type ReactNode } from 'react'
import { follow } from '../../app/routes/navigation'
import { guideLink } from './registry'
import styles from './Guide.module.scss'

// Small authoring subset. Literal text (including HTML) always stays a React text node.
function inline(text: string) {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g).map((s, i) => {
    if (i % 2 === 0) return s
    if (s.startsWith('**')) return <strong key={i}>{s.slice(2, -2)}</strong>
    if (s.startsWith('*')) return <em key={i}>{s.slice(1, -1)}</em>
    if (s.startsWith('`')) return <code key={i}>{s.slice(1, -1)}</code>
    const [label, href] = s.slice(1, -1).split('](')
    return guideLink(href) ? (
      <a key={i} href={href} onClick={e => follow(e)}>
        {label}
      </a>
    ) : (
      label
    )
  })
}
const cells = (line: string) =>
  line
    .slice(1, -1)
    .split('|')
    .map(cell => cell.trim())
function block(source: string): ReactNode {
  const heading = /^(##|###) (.+?)(?: \{#([a-z][a-z0-9-]*)\})?$/.exec(source)
  if (heading) {
    const Tag = heading[1] === '##' ? 'h2' : 'h3'
    return (
      <Tag id={heading[3]}>
        {heading[3] ? (
          <a href={'#' + heading[3]} onClick={e => follow(e)}>
            {heading[2]}
          </a>
        ) : (
          heading[2]
        )}
      </Tag>
    )
  }
  const lines = source.split('\n')
  if (lines.every(line => /^(-|\d+\.) /.test(line))) {
    const List = source.startsWith('-') ? 'ul' : 'ol'
    return (
      <List>
        {lines.map((line, i) => (
          <li key={i}>{inline(line.slice(line.indexOf(' ') + 1))}</li>
        ))}
      </List>
    )
  }
  if (
    lines.length >= 3 &&
    lines.every(line => line.startsWith('|') && line.endsWith('|')) &&
    cells(lines[1]).every(s => /^:?-{3,}:?$/.test(s))
  ) {
    return (
      <div className={styles.table}>
        <table>
          <thead>
            <tr>
              {cells(lines[0]).map((x, i) => (
                <th key={i} scope="col">
                  {inline(x)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.slice(2).map((line, i) => (
              <tr key={i}>
                {cells(line).map((x, j) => (
                  <td key={j}>{inline(x)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }
  return <p>{inline(lines.join(' '))}</p>
}
export function Markdown({ text }: { text: string }) {
  return text
    .trim()
    .replaceAll('\r', '')
    .split(/\n{2,}/)
    .map((s, i) => <Fragment key={i}>{block(s)}</Fragment>)
}
