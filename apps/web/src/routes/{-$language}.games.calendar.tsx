import { publicPage } from '../main/navigation-cache'
import { createFileRoute } from '@tanstack/react-router'
import { parseCalendarSearch } from '../games/calendar-data'
import { calendarHead, calendarHeaders, loadCalendar } from '../games/calendar-load'
import { CalendarPage, CalendarPending } from '../games/calendar-page'
import { usePreferences } from '../preferences'

export const Route = createFileRoute('/{-$language}/games/calendar')({
  ...publicPage(10),
  validateSearch: parseCalendarSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ params, deps, location, context, abortController }) =>
    loadCalendar(params.language, location.pathname, deps, abortController.signal, location.searchStr),
  head: ({ loaderData }) => calendarHead(loaderData),
  headers: ({ loaderData }) => calendarHeaders(loaderData),
  pendingComponent: Pending,
  component: Page,
})

function Pending() {
  return <CalendarPending locale={usePreferences().locale} />
}

function Page() {
  const navigate = Route.useNavigate()
  return <CalendarPage page={Route.useLoaderData()} navigate={search => {
    void navigate({ search, resetScroll: false })
  }} />
}
