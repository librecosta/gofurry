import { Textarea } from '../../main/ui/fields'
import { Specimen } from './main-specimen'
import styles from './main-controls.module.scss'

const entries = [
  'Community sites', 'Independent games', 'New releases', 'Creator profiles', 'Announcements',
  'Public collections', 'Featured projects', 'Site updates', 'Yearbooks', 'Community resources',
]

const notes = `Start with the headline and a clear summary.
Use descriptive links so readers can scan the source list.
Keep publication dates and status in the metadata.
Separate a long article into meaningful sections.
Read an updated release note in its own context.
Leave the document free to scroll as a continuous page.
Use a separate scroll region when a list or field is bounded.
Keep scrolling possible with the keyboard.`

export function Scrollbars() {
  return <Specimen id="scrollbars" title="Scrollbars" description="Layouts places the gauge beside the page when space permits. Profiles track their own scroll viewport."
    sources={ [['Gauge source', 'main/ui/document-scroll-gauge.tsx'], ['Internal scrollbar', 'styles/_scrollbar.scss']] }
    usage={'<DocumentScrollGauge centered label="Page scroll progress" />\n<DocumentScrollGauge centered target={viewport} label="Profile scroll progress" />\n\n@use "styles/scrollbar";\n.list {\n  @include scrollbar.internal;\n  overflow: auto;\n}'}>
    <div className={styles.scrollGrid}>
      <section className={styles.sample}>
        <h3>Scrollable list</h3>
        <ul className={styles.scrollList} tabIndex={0} aria-label="Directory sections">
          {entries.map(entry => <li key={entry}>{entry}</li>)}
        </ul>
      </section>
      <section className={styles.sample}>
        <Textarea label="Textarea" className={styles.scrollNotes} defaultValue={notes} />
      </section>
    </div>
    <div className={styles.readingSample}>
      <section>
        <h3>Scroll the document</h3>
        <p>Use your wheel, keyboard or a touch gesture outside the examples. The percentage follows your position in the entire page.</p>
      </section>
      <section>
        <h3>Find a point on the track</h3>
        <p>Click or tap to seek. Drag the track to move with your pointer. The fill starts at the top and grows toward the bottom.</p>
      </section>
      <section>
        <h3>Use the keyboard</h3>
        <p>Tab to the gauge. Arrow keys move by 2.5%, Page Up and Page Down move by 10%, and Home and End go to the document boundaries.</p>
      </section>
    </div>
  </Specimen>
}
