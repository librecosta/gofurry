import { useRef, useState } from 'react'
import { BookmarkSimpleIcon } from '@phosphor-icons/react/dist/ssr/BookmarkSimple'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/ssr/DotsThree'
import { FlagIcon } from '@phosphor-icons/react/dist/ssr/Flag'
import { InfoIcon } from '@phosphor-icons/react/dist/ssr/Info'
import { ExternalLinks, useLinkPreference } from '../../external-links'
import { ContentAccess } from '../../main/content-context'
import { RestrictedContent } from '../../main/content-access'
import ContentUnlockDialog from '../../main/content-confirmation'
import { ExternalLinkDialog } from '../../main/ui/external-link-dialog'
import { Button, IconButton, Link } from '../../main/ui/actions'
import { Checkbox, Switch } from '../../main/ui/choices'
import { ConfirmDialog, Dialog, DialogClose, Sheet } from '../../main/ui/dialogs'
import { TextField } from '../../main/ui/fields'
import { DropdownMenu, MenuCheckboxItem, MenuItem, MenuRadioGroup, MenuRadioItem, MenuSeparator, Popover, Tooltip } from '../../main/ui/overlays'
import { ComboboxField, SelectField } from '../../main/ui/picker-fields'
import { Specimen } from './main-specimen'
import styles from './main-feedback-samples.module.scss'

const sections = [
  { value: 'games', label: 'Independent games' },
  { value: 'sites', label: 'Community sites' },
  { value: 'yearbooks', label: 'Yearbooks' },
]
const tags = [
  'Adventure', 'Animation', 'Arcade', 'Art', 'Browser games', 'Casual', 'Community', 'Co-op', 'Demo', 'Exploration',
  'Fantasy', 'Free to play', 'Multiplayer', 'Open source', 'Platformer', 'Puzzle', 'Racing', 'RPG', 'Sandbox', 'Visual novel',
]

function ContentAccessExample() {
  const [open, setOpen] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  return <section className={styles.card}>
    <h3>Content access</h3>
    <Switch label="Previously accepted" checked={accepted} onCheckedChange={setAccepted} />
    <ContentAccess value={button => { trigger.current = button; setOpen(true) }}>
      <RestrictedContent locale="en" />
    </ContentAccess>
    {open && <ContentUnlockDialog locale="en" acceptedBefore={accepted} finalFocus={trigger}
      onClose={() => setOpen(false)} onAccept={async () => { setAccepted(true); setOpen(false) }} />}
  </section>
}

function ExternalLinkExample({ locale }: { locale: 'en' | 'zh' }) {
  const links = useLinkPreference(locale)!
  return <section className={styles.card} lang={locale}>
    <h3>{locale === 'zh' ? '外链确认' : 'External link dialog'}</h3>
    <div className={styles.row}>
      <Link externalIcon href="https://example.org/" target="_blank">{locale === 'zh' ? '普通链接' : 'External link'}</Link>
      <Link externalIcon href={'https://example.org/games/?source=' + 'international'.repeat(12)} target="_blank">
        {locale === 'zh' ? '长地址' : 'Long URL'}
      </Link>
    </div>
    <Switch label={links.label} checked={links.checked} onCheckedChange={value => links.change(value)} />
  </section>
}

export function Overlays() {
  const [menuStatus, setMenuStatus] = useState('')
  const [archived, setArchived] = useState(false)
  const [sort, setSort] = useState('recent')
  const [draftTags, setDraftTags] = useState<string[]>([])
  const [appliedTags, setAppliedTags] = useState<string[]>([])
  const [confirmed, setConfirmed] = useState(false)

  return <Specimen id="overlays" title="Overlays" description="Reveal short actions, settings and focused tasks beside the content that opens them."
    sources={ [['Menu, popover and tooltip', 'main/ui/overlays.tsx'], ['Dialog, confirm dialog and sheet', 'main/ui/dialogs.tsx'], ['Content access', 'main/content-access.tsx'], ['External link dialog', 'main/ui/external-link-dialog.tsx'], ['Shared surface', 'main/ui/overlays.module.scss']] }
    usage={'<DropdownMenu trigger={<Button>Actions</Button>}>\n  <MenuItem onClick={save}>Save to list</MenuItem>\n</DropdownMenu>\n<Popover title="Settings" trigger={<Button>Settings</Button>}>\n  <TextField label="Display name" />\n</Popover>\n<Dialog title="Edit collection" trigger={<Button>Edit</Button>}>\n  <SelectField label="Section" options={sections} />\n</Dialog>'}>
    <div className={styles.grid}>
      <ContentAccessExample />
      {(['en', 'zh'] as const).map(locale => <ExternalLinks key={locale} locale={locale} dialog={ExternalLinkDialog} preview>
        <ExternalLinkExample locale={locale} />
      </ExternalLinks>)}
      <section className={styles.card}>
        <h3>Dropdown menu</h3>
        <div className={styles.row}>
          <DropdownMenu align="start" trigger={<Button size="compact" variant="secondary" icon={<DotsThreeIcon />}>Collection actions</Button>}>
            <MenuItem icon={<BookmarkSimpleIcon size={16} />} onClick={() => setMenuStatus('Saved to your reading list.')}>Save to reading list</MenuItem>
            <MenuCheckboxItem checked={archived} onCheckedChange={setArchived}>Show archived entries</MenuCheckboxItem>
            <MenuSeparator />
            <MenuRadioGroup value={sort} onValueChange={setSort}>
              <MenuRadioItem value="recent">Most recent</MenuRadioItem>
              <MenuRadioItem value="name">Alphabetical</MenuRadioItem>
            </MenuRadioGroup>
            <MenuSeparator />
            <MenuItem disabled>Export collection</MenuItem>
            <MenuItem tone="danger" icon={<FlagIcon size={16} />} onClick={() => setMenuStatus('Report marked for review.')}>Report collection</MenuItem>
          </DropdownMenu>
        </div>
        <p role="status">{menuStatus || (archived ? 'Including archived entries' : 'Published entries only') + ` · ${sort === 'recent' ? 'Most recent' : 'Alphabetical'}`}</p>
      </section>
      <section className={styles.card}>
        <h3>Popover and tooltip</h3>
        <div className={styles.row}>
          <Popover title="Preview settings" description="Change how this collection is previewed."
            trigger={<Button variant="secondary" size="compact">Preview settings</Button>}>
            <div className={styles.fields}>
              <TextField label="Preview title" defaultValue="Indie discoveries" />
              <SelectField label="Preview section" options={sections} defaultValue="games" />
            </div>
          </Popover>
          <Tooltip trigger={<IconButton aria-label="About collection previews" variant="soft" onClick={() => setMenuStatus('Previews use the collection title and section.')}><InfoIcon /></IconButton>}>
            Previews use your chosen title and section.
          </Tooltip>
        </div>
      </section>
      <section className={styles.card}>
        <h3>Dialog and confirmation</h3>
        <div className={styles.row}>
          <Dialog title="Collection settings" description="Choose where the collection appears." size="wide"
            trigger={<Button size="compact" variant="secondary">Open dialog</Button>}
            footer={<DialogClose render={<Button />}>Done</DialogClose>}>
            <div className={styles.fields}>
              <SelectField label="Directory" options={sections} defaultValue="games" />
              <ComboboxField label="Featured section" options={sections} placeholder="Find a section" />
              <div className={styles.row}>
                <DropdownMenu align="start" trigger={<Button variant="ghost" size="compact">More settings</Button>}>
                  <MenuCheckboxItem defaultChecked>Include in previews</MenuCheckboxItem>
                  <MenuItem onClick={() => setMenuStatus('Preview settings reset.')}>Reset preview</MenuItem>
                </DropdownMenu>
                <Popover title="About directory placement" description="The directory organizes curated collections by section."
                  trigger={<Button variant="ghost" size="compact">About placement</Button>}>
                  <div className={styles.fields}><SelectField label="Example directory" options={sections} /></div>
                </Popover>
              </div>
            </div>
          </Dialog>
          <ConfirmDialog title="Remove this collection?" description="The collection will be removed from this list."
            trigger={<Button size="compact" variant="danger">Remove collection</Button>}
            confirmLabel="Remove" cancelLabel="Cancel" danger onConfirm={() => setConfirmed(true)} />
        </div>
        {confirmed && <p role="status">Collection removed from this preview.</p>}
      </section>
      <section className={styles.card}>
        <h3>Sheet</h3>
        <div className={styles.row}>
          <Sheet title="Filter collections" description="Choose any genres that match your interests."
            trigger={<Button size="compact" variant="secondary" onClick={() => setDraftTags(appliedTags)}>Open filters</Button>}
            footer={<DialogClose render={<Button onClick={() => setAppliedTags(draftTags)} />}>Apply filters</DialogClose>}>
            <div className={styles.filterList}>
              {tags.map(tag => <Checkbox key={tag} label={tag} checked={draftTags.includes(tag)} onCheckedChange={checked =>
                setDraftTags(current => checked ? [...current, tag] : current.filter(item => item !== tag))} />)}
            </div>
          </Sheet>
        </div>
        <p role="status">{appliedTags.length ? `${appliedTags.length} ${appliedTags.length === 1 ? 'filter' : 'filters'} applied` : 'All genres'}</p>
      </section>
    </div>
  </Specimen>
}
