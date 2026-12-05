import { useEffect, useState } from 'react'
import { getRouteApi } from '@tanstack/react-router'
import { ArrowClockwiseIcon } from '@phosphor-icons/react/dist/ssr/ArrowClockwise'
import { GameControllerIcon } from '@phosphor-icons/react/dist/ssr/GameController'
import { Button } from '../../main/ui/actions'
import { Alert, EmptyState, ErrorState, InlineNotice, Progress, Skeleton, Spinner } from '../../main/ui/feedback'
import { ToastProvider, useToast } from '../../main/ui/toast'
import { Specimen } from './main-specimen'
import styles from './main-feedback-samples.module.scss'

const route = getRouteApi('/lab/ui/main')

export function Feedback() {
  return <Specimen id="feedback" title="Feedback" description="Show progress and outcomes near the relevant content, or briefly notify readers after an action."
    sources={ [['Feedback components', 'main/ui/feedback.tsx'], ['Navigation Progress Bar', 'main/ui/navigation-progress-bar.tsx'], ['Toast provider', 'main/ui/toast.tsx'], ['Styles', 'main/ui/feedback.module.scss']] }
    usage={'<InlineNotice>Prices may vary by region.</InlineNotice>\n<Alert tone="warning">Some entries need review.</Alert>\n<Progress label="Import progress" value={65} showPercentage />\n<EmptyState title="No results" action={<Button onClick={clear}>Clear filters</Button>} />\n// In a persistent layout inside the Router\n<NavigationProgressBar />\n// Inside ToastProvider\nconst notify = useToast()\nnotify({ title: "Changes saved", tone: "success" })'}>
    <div className={styles.grid}>
      <section className={styles.card}>
        <h3>Inline notice and alerts</h3>
        <InlineNotice>Prices and availability may vary by region.</InlineNotice>
        <Alert tone="success">Your changes have been saved.</Alert>
        <Alert tone="info">Two new announcements are available.</Alert>
        <Alert tone="warning">Some entries need review.</Alert>
        <Alert tone="danger">The latest data could not be loaded.</Alert>
        <Alert>Archived entries are hidden by default.</Alert>
      </section>
      <div className={styles.stack}>
        <section className={styles.card}>
          <h3>Toast</h3>
          <ToastProvider><ToastExamples /></ToastProvider>
        </section>
        <ProgressExample />
        <NavigationProgressExample />
      </div>
      <SkeletonExample />
      <StateExamples />
    </div>
  </Specimen>
}

function NavigationProgressExample() {
  const navigate = route.useNavigate()

  return <section className={styles.card}>
    <h3>Navigation progress</h3>
    <p>Start a slow navigation and watch the top edge of the viewport.</p>
    <div className={styles.row}>
      <Button size="compact" variant="secondary" onClick={() => void navigate({
        search: { section: 'feedback', navigationPreview: Date.now() },
        resetScroll: false,
        replace: true,
      })}>Start slow navigation</Button>
    </div>
  </section>
}

function ToastExamples() {
  const notify = useToast()
  const [saved, setSaved] = useState(false)
  return <>
    <div className={styles.row}>
      <Button size="compact" variant="secondary" onClick={() => {
        setSaved(true)
        notify({ title: 'Collection saved', description: 'Added to your reading list.', tone: 'success',
          action: { label: 'Undo', onClick: () => setSaved(false) } })
      }}>Save collection</Button>
      <Button size="compact" variant="ghost" onClick={() => notify({ title: 'Some entries are unavailable', tone: 'warning' })}>Show warning</Button>
    </div>
    <InlineNotice>{saved ? 'This collection is in your reading list.' : 'This collection is outside your reading list.'}</InlineNotice>
  </>
}

function ProgressExample() {
  const [value, setValue] = useState(65)
  const [running, setRunning] = useState(false)
  useEffect(() => {
    if (!running || value === 100) return
    const timer = window.setTimeout(() => {
      const next = Math.min(100, value + 10)
      setValue(next)
      if (next === 100) setRunning(false)
    }, 160)
    return () => window.clearTimeout(timer)
  }, [running, value])

  return <section className={styles.card}>
    <h3>Progress and spinners</h3>
    <Progress label="Import progress" value={value} showPercentage />
    <div className={styles.row}>
      <Button size="compact" variant="secondary" disabled={running} onClick={() => { setValue(0); setRunning(true) }}>Run import</Button>
      {value === 100 && <span role="status">Import finished</span>}
    </div>
    <div className={styles.row} aria-label="Spinner sizes">
      <Spinner /><Spinner size={20} /><Spinner size={24} /><span>Waiting for results</span>
    </div>
  </section>
}

function SkeletonExample() {
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    if (!loading) return
    const timer = window.setTimeout(() => setLoading(false), 2200)
    return () => window.clearTimeout(timer)
  }, [loading])

  return <section className={styles.card}>
    <h3>Skeleton</h3>
    <div className={styles.loadedCard} aria-busy={loading}>
      {loading ? <>
        <Skeleton className={styles.skeletonCover} />
        <div className={styles.skeletonLines}>
          <Skeleton style={{ inlineSize: '75%' }} /><Skeleton /><Skeleton style={{ inlineSize: '58%' }} />
        </div>
      </> : <>
        <div className={styles.exampleCover}><GameControllerIcon size={26} aria-hidden="true" /></div>
        <div><strong>Indie discoveries</strong><p>A collection of independent games.</p></div>
      </>}
    </div>
    <div className={styles.row}><Button size="compact" variant="secondary" disabled={loading} onClick={() => setLoading(true)}>Load preview</Button></div>
  </section>
}

function StateExamples() {
  const [filtered, setFiltered] = useState(true)
  const [failed, setFailed] = useState(true)
  return <section className={styles.card}>
    <h3>Empty and error states</h3>
    <div className={styles.stateGrid}>
      {filtered ? <EmptyState title="No matching games" description="Clear the filters to see more games."
        action={<Button size="compact" variant="secondary" onClick={() => setFiltered(false)}>Clear filters</Button>} />
        : <Alert tone="success" live="polite">Showing every game in this example.</Alert>}
      {failed ? <ErrorState title="Could not load" description="The collection could not be retrieved."
        action={<Button size="compact" variant="secondary" icon={<ArrowClockwiseIcon />} onClick={() => setFailed(false)}>Try again</Button>} />
        : <Alert tone="success" live="polite">The collection has loaded.</Alert>}
    </div>
  </section>
}
