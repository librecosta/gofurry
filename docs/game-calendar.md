# Games calendar and events

The localized `/games/calendar` uses the current UTC month by default.
Its URL preserves the period and filter. Only exact releases occupy day
cells. The Games Yearbook reads the selected year with `kind=events` and
includes public events that overlap that year, have passed their scheduled
end and have not been cancelled.

`GET /api/v1/games/calendar` uses the current UTC month by default. Select
`year=2026`, `year=2026&quarter=4`, `year=2026&month=12`, or `from=2026-12-01&until=2027-01-01`. Explicit ranges are half-open and span at most one year.
`kind` supports `all`, `games` and `events`. `locale` supports `zh` and `en`
and defaults to English. The response returns `from`,
`until`, `as_of`, `dated_games`, `windowed_games` and `events`.
All three calendar views use the default response with covers. Quarter and
year show up to six and three entries per month respectively, including events.
The Web loader strips excess exact-date covers per month before serialization.
The optional API projection `view=overview` still omits exact-date covers.

Each game uses the authority selected by `game_channel_facts`, including
any confirmed Early Access label. It appears at most once per response.
Phases are `released`, `early_access`, `upcoming` and `upcoming_overdue`.
Only a precise source date gets `day`. Month, quarter and year keep their
inclusive source windows and precision, even when they overlap several
views. `GET /api/v1/games/calendar/tba` returns `upcoming_tba` games without
a reliable window, with up to 30 `items` and an optional `next` cursor for
`after`. A first observation of availability supplies no calendar date.

Overlapping published events appear once in an interval response. An event
has a stable `public_id`, localized `text`, category, organizer, format,
location, official link and optional managed cover. Fetch the same record
with `GET /api/v1/games/events/:publicID?locale=en`. All-day start and end
dates retain their natural dates. Timed events expose UTC instants and the
original IANA zone; their date pair covers the UTC dates they occupy. End
dates and instants are exclusive. `time_status` is computed on read. For an
all-day event it uses the current date in the event's zone. `cancelled` is
independent. An annual activity review can use the event-only calendar
range and exclude cancelled records. An elapsed schedule alone does not
establish that an event took place. A year can be available in the Games
Yearbook solely because it overlaps a visible, non-cancelled event whose
scheduled end has passed.

Public routes use the existing Games visibility middleware. Anonymous reads use
SFW. Authorized NSFW responses are private and non-cacheable. Private Management
accepts both ratings through the existing authenticated Admin relay.
Management all-day input uses dates with an exclusive end. Timed input
accepts local `YYYY-MM-DDTHH:mm` or RFC 3339 with an offset consistent with
the event zone. Nonexistent local times are invalid. An ambiguous time
without a supplied offset uses its first occurrence.
