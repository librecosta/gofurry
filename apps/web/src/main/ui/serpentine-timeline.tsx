import { Children, isValidElement, type CSSProperties, type ReactNode } from 'react'
import styles from './serpentine-timeline.module.scss'

function position(index: number, columns: 2 | 3) {
  const row = Math.floor(index / columns)
  const offset = index % columns
  const reversed = row % 2 === 1
  return {
    row: row + 1,
    column: reversed ? columns - offset : offset + 1,
    direction: offset === columns - 1 ? 'down' : reversed ? 'left' : 'right',
  }
}

export function SerpentineTimeline({ children, motion = 'flow', horizontalMediaRatio }: {
  children: ReactNode; motion?: 'flow' | 'static'; horizontalMediaRatio?: number
}) {
  const nodes = Children.toArray(children)
  return <div className={styles.container}>
    <ol className={styles.sequence} role="list" data-motion={motion}
      style={horizontalMediaRatio ? { '--horizontal-anchor': `calc(var(--member-inset, 0px) + (50cqi - var(--member-inset, 0px)) / ${horizontalMediaRatio})` } as CSSProperties : undefined}>
      {nodes.map((node, index) => {
        const two = position(index, 2)
        const three = position(index, 3)
        return <li key={isValidElement(node) ? node.key : index} className={styles.node}
          data-two={two.direction} data-three={three.direction}
          style={{ '--row-two': two.row, '--column-two': two.column, '--row-three': three.row, '--column-three': three.column } as CSSProperties}>
          {node}
        </li>
      })}
    </ol>
  </div>
}
