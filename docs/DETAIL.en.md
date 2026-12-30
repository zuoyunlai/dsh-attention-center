# Attention center

Aggregates three kinds of "worth a look" content that DSH keeps in separate places into one entry — the session-header bell by default, with an optional left-sidebar entry:

| Section | Source | Notes |
|---|---|---|
| Unread / waiting (top) | Host session status table: unread completions, failed turns, pending interactions | Sessions waiting for approval / answer / plan review come first. |
| Reminders | Host Schedule service catalog (Automation tasks / scheduled reminders) | Active reminders sorted by next occurrence; paused ones are marked "Paused" and are not counted. |
| Todos | `todos` projection of the 30 most recent non-blank, non-subagent sessions (`todo_write` plans) | Only sessions with unfinished items are listed, grouped by session, with in-progress / pending / done labels; fetching, display and counting share one candidate set. |

## Counting

The number on the sidebar row (a dot when collapsed) counts containers:

- active reminders: 1 each
- sessions with unfinished todos: 1 each
- unread / waiting sessions: 1 each

Paused reminders, fully completed checklists and sessions without unread state are not counted. The sidebar badge, the header-bell badge, the section counts and the overview tiles all use one shared attention model; todo projections outside the 30 most recent candidates or belonging to subagent sessions are ignored.

## Visibility settings (plugin settings)

On the **Plugins** page open **Attention center** → click the `attention-center` row → configure page. Two switches under "Where it appears" (a `plugins.row.config` form that writes the Host row config directly; changes apply live, no restart):

| Switch | Field | Default | Effect |
|---|---|---|---|
| Session header bell | `showHeaderBell` | **on** | Shows the bell just before "···" in the session header (numeric badge + hover preview). |
| Left sidebar entry | `showSidebar` | **off** | Shows the Attention center navigation row and count badge in the left sidebar. |

By default only the header bell is shown. Turn on the sidebar entry if you want the navigation row as well; both can be on or off (the panel stays reachable through the bell, and the switches are always in the plugin settings). Values are stored in the profile's `cordis.patch.yml` override row (`- id: attention-center`, `config`) and survive restarts.

## How to use

- With the sidebar entry enabled, the right side of the **Attention center** row shows the pending total (a number expanded, a dot collapsed).
- The default **session header bell** sits left of "···" in the top row of a session: a numeric badge appears while something needs attention (above 99 shows `99+`); without content only the bell is shown. Hovering or keyboard-focusing the bell opens a preview popover listing up to 5 unread / waiting sessions, 3 active reminders and 3 sessions with unfinished todos; selecting an item opens that session. Clicking the bell itself or "Open attention center →" opens the panel; `Esc` closes the popover and returns focus to the bell.
- The panel shows overview tiles and three cards:
  - Below the tiles sits a filter bar: "All / Unread / Reminders / Todos" switches which card(s) are shown; when attention items span multiple working directories a "Workspace" select appears on the right (buckets are derived from each session's `cwd` basename; items without a `cwd` share "Unassigned"). Filtering affects display and counts only — the bell badge and sidebar badge stay global — and "Mark all read" only marks the non-waiting sessions visible under the current filter.
  - Unread / waiting: click a title to open the session; "Mark read" calls the Host's own reading-status API (the same record as the session menu's mark read/unread) and announces the result through an `aria-live` region while moving focus back to the section heading; waiting items show "Go handle". When markable unread sessions exist, a "Mark all read" action appears beside the section heading: it marks every session that is **not waiting for an interaction**, in batches of 4 (rows waiting for approval / answer / plan review keep "Go handle" and are not marked); a partial failure reports how many sessions failed and can be retried.
  - Reminders: click a title or "Open session" to jump to the target session; "Automation tasks ›" opens the Host's scheduled-tasks page. Paused reminders no longer show "Next"; an active reminder whose `scheduledAt` is in the past shows "Due" in the error tone. When a reminder has no openable target session, its title and side button open the Host's Automation tasks page instead.
  - Todos: click a session title to open it; up to 8 items per session; loading shows "Loading…", a full failure offers "Retry", a partial failure is reported on its own line.
- The "Refresh" button reloads the reminder catalog and the recent session list and retries failed or not-yet-loaded todo projections; already loaded todo projections are not force-refetched (the Host's `refreshProjections` is idempotent for ready projections) and update through the Host's projection updates — the button's tooltip says the same. While the page is open reminders refresh every 30 seconds and on `schedule/changed`. Reminder or projection requests that do not settle within 15 seconds end in an error state and can be retried by refreshing.

## Limits

- The plugin creates no data: reminders come from `schedule`, todos from the `todos` projection, unread state from `sessionStatus`. It is a read-only aggregation plus navigation.
- Unread / read state lives in Host memory (cleared when the Host restarts or the Host's session-status service reloads) — that is the Host's existing behaviour.
- Todos are read, displayed and counted only for the 30 most recent non-blank, non-subagent sessions; the `todos` projection clears at the next `turn/start`, so this shows each session's todo list for its current turn. Subagent sessions waiting for approval / answer / plan review still appear under "Unread / waiting" via the Host status table, but never count as todos.
- If reminders cannot be read (for example the current principal lacks `schedule/catalog` access), that card shows an error and the other two cards stay available.
- UI copy follows the Host language and matches the eight languages DSH ships: 简体中文 (zh), English (en), 日本語 (ja), Español (es), Français (fr), Deutsch (de), Русский (ru), Português (pt); the plugin manager title/description ship as `locale/*.json` for the same eight locales. Date and time formatting uses the active Host locale (`locale.active`).
