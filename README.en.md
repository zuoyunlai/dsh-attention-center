# dsh-attention-center

[![npm version](https://img.shields.io/npm/v/dsh-attention-center.svg)](https://www.npmjs.com/package/dsh-attention-center)
[![CI](https://github.com/zuoyunlai/dsh-attention-center/actions/workflows/ci.yml/badge.svg)](https://github.com/zuoyunlai/dsh-attention-center/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![DSH](https://img.shields.io/badge/DSH-0.4.0--rc.2-4d6bfe.svg)](https://www.npmjs.com/package/dsh-attention-center)

> A DeepSeek Harness (DSH) plugin that brings **scheduled reminders**, **session todos** and **unread / waiting sessions** together in one place — a ready-to-use session-header bell with an optional left-sidebar entry.

中文说明：[README.md](README.md)

## Features

- **Three sources, one view**: reminders from Automation tasks, the `todos` projection of the 30 most recent non-blank, non-subagent sessions, and unread / failed / waiting-for-interaction sessions, ordered as Unread / waiting → Reminders → Todos.
- **Session-header bell (on by default)**: sits left of "···" in the top row of a session. A numeric badge appears when something needs attention; hovering or focusing opens a preview popover (up to 5 unread/waiting sessions, 3 reminders, 3 sessions with unfinished todos). Selecting an item opens that session; `Esc` closes the preview and returns focus to the bell.
- **Optional left-sidebar entry (off by default)**: enable it in the plugin settings to show an Attention center row with a count badge. Both entries can be on or off independently; the panel stays reachable through the bell, and the switches stay in plugin settings.
- **Bulk mark-read**: besides per-row "Mark read", the unread card offers "Mark all read" for sessions that are **not waiting for an interaction** (approval / answer / plan review rows keep "Go handle"). Runs in batches of 4 and reports a failed count for partial failures.
- **Filters**: switch between All / Unread / Reminders / Todos cards; when attention items span multiple working directories a Workspace filter appears (derived from each session's `cwd` basename; items without a `cwd` share "Unassigned"). Counts follow the active workspace filter.
- **Reminder usability**: active reminders whose scheduled time is in the past are labelled "Due"; reminders without an openable target session open the Host's Automation tasks page instead.
- **Eight languages** aligned with the DSH host: 简体中文, English, 日本語, Español, Français, Deutsch, Русский, Português. Date / time formatting follows the active Host locale.
- **Read-only and non-intrusive**: no Host routes, tools, stored state, telemetry or network requests. Writes (mark read, open session, open Automation tasks) go through the Host's own APIs.

## Requirements

| Item | Requirement |
|---|---|
| DeepSeek Harness | `0.4.0-rc.2` (`engines.dsh: ^0.4.0-rc.2`) |
| Node.js | `^22.19.0 || >=24.0.0` |
| Runtime dependencies | None beyond the Host; the settings form uses the Host's `@deepseek-ai/schemastery` (`peerDependencies: ^3.18.2`) |

## Installation

### From npm (recommended)

1. Open the **Plugins** page in DSH and click **Add plugin**;
2. Enter the npm package name `dsh-attention-center` and wait for installation;
3. Restart / refresh as prompted — the session-header bell appears. The sidebar entry is off by default and can be enabled in the plugin settings.

You can also install through the plugin manager's `install_bundle` with target `dsh-attention-center`.

From the command line: `npm i dsh-attention-center` (or `npm i dsh-attention-center@0.1.2`). If npmjs.com is unreachable from your network, use the mirror: `npm i dsh-attention-center --registry=https://registry.npmmirror.com` — the package page is at https://npmmirror.com/package/dsh-attention-center .

### From a local checkout (development)

Pick this directory in **Plugins → Add plugin**, or call `plugin_manager`'s `install_bundle` with the absolute path of this directory as `target`.

## Usage

- **Defaults**: header bell on (`showHeaderBell: true`), sidebar entry off (`showSidebar: false`).
- **Preview popover**: opens on hover or keyboard focus; `Esc` closes it and focuses the bell again, and the next focus reopens it. Scrolling inside the popover does not close it; page scrolling does.
- **Open the panel**: click the bell, or "Open attention center →" in the popover.
- **Panel**:
  - overview tiles for Unread / waiting, Reminders and Todos;
  - a filter bar: All N / Unread·waiting / Reminders / Todos; a Workspace select appears when items span more than one working directory. Filtering changes display and counts only — the bell and sidebar badges stay global;
  - Unread / waiting: waiting-for-interaction sessions come first; per-row "Mark read", plus "Mark all read" for visible non-waiting sessions under the current filter; waiting rows keep "Go handle";
  - Reminders: active ones sorted by next occurrence, paused ones shown separately and not counted, past-due ones labelled "Due";
  - Todos: grouped by session, max 8 items shown per session, with in-progress / pending / completed labels.
- **Refresh**: reloads the reminder catalog and the recent session list and retries failed / not-yet-loaded todo projections in the background. Already-loaded (ready) projections are not force-refetched — the Host's `refreshProjections` is idempotent for ready projections, so todos follow the Host's live projection updates. Reminders also refresh every 30 seconds and on `schedule/changed`. Reminder and projection requests time out after 15 seconds and end in an error state that can be retried.

### Counting

Numbers count containers: 1 per active reminder, 1 per candidate session with unfinished todos, 1 per unread / waiting session. Paused reminders, fully completed checklists and sessions without unread state are not counted. The bell badge, sidebar badge, section counts and overview tiles share one attention model, and todos only consider the 30 most recent non-blank, non-subagent candidates.

## Configuration

Open **Plugins → Attention center → the `attention-center` row → Configure**. The `plugins.row.config` form writes the Host row config directly and applies live, without a restart:

| Field | Default | Effect |
|---|---|---|
| `showHeaderBell` | `true` | Session-header bell, numeric badge and hover preview (left of "···") |
| `showSidebar` | `false` | Left-sidebar Attention center row and count badge; the bell still opens the panel when off |

Values persist in the active profile's `cordis.patch.yml` under the `- id: attention-center` row (`config`). Switches are disabled while a save is in flight and repeated clicks are ignored.

## Data sources and privacy

| Section | Source | Notes |
|---|---|---|
| Unread / waiting | Host session status table `uiSession.sessionStatus` (`completionUnread` / `completionFailed` / `pendingInteraction`) | Reading records live in Host memory and clear on Host restart / session-status service reload |
| Reminders | Host Schedule catalog (`ctx.remote.schedule.catalog()`) | Follows `schedule/changed` and polls every 30 seconds |
| Todos | `todos` projection of the 30 most recent non-blank, non-subagent sessions | Requested via `ctx.sessions.refreshProjections(id)` in batches of 4; the projection clears at the next `turn/start`, so it reflects the current turn |

- The plugin creates no data, registers no Host routes / tools / services, performs no telemetry or external network requests, and only uses existing, already-authorized Host capabilities.
- Actions are Host-owned APIs: `uiWorkspace.openSession`, `uiSession.sessionStatus.mark`, `layout.selectPanel`.
- All titles, prompts and todo text are rendered as React text nodes — no `innerHTML`, `eval` or raw DOM injection.

## Internationalization

- UI dictionaries are registered with `ctx.locale.register('attentionCenter', DICTS)` for `zh`, `en`, `ja`, `es`, `fr`, `de`, `ru`, `pt`; switching the Host language updates the UI live.
- Plugin manager title / description ship as `locale/*.json` for the same eight locales; details resolve to `docs/DETAIL.md` (zh) / `docs/DETAIL.en.md` (en), with other locales falling back through the Host language chain to English.
- Date / time formatting uses the active Host locale, falling back to the browser locale.

## Compatibility and known limits

- Targets DSH `0.4.0-rc.2` (`engines.dsh: ^0.4.0-rc.2`); the Host preflight checks `engines.dsh`.
- Unread / read state is Host memory and clears on Host restart; the plugin deliberately does not persist its own copy.
- Loaded todo projections are not force-refetched by Refresh; updates rely on Host pushes, and failed projections can be retried.
- The settings page needs `@deepseek-ai/schemastery` from the Host environment; without it the plugin still loads, the settings page is disabled and a warning is logged by the Host.
- All eight locales keep identical key sets and placeholders (tested), but human native-speaker proofreading is still a follow-up; translation PRs are welcome.

## Development

```
dsh-attention-center/
├─ package.json          # dsh.bundle.patch + dsh.client (web, immediately) + publish metadata
├─ cordis.patch.yml      # inserts the attention-center row (bundle patch)
├─ index.js              # Host half: exports Config (Schemastery); no state/routes/tools
├─ client.js             # Browser half: bell, popover, sidebar entry/badge, panel, settings
├─ locale/               # 8-locale plugin manager title/description
├─ docs/                 # DETAIL.md / DETAIL.en.md
├─ tests/
│  ├─ smoke.test.mjs     # 19 logic tests (vm + fake React)
│  └─ dom.test.mjs       # 4 real-DOM interaction tests (jsdom + real React 18)
├─ icon.svg
├─ LICENSE               # MIT
└─ README.md / README.en.md
```

- No build step: the browser half is plain JS loaded by the DSH client module loader; the Host half is ESM. Styles use only Host CSS tokens (`--dsw-*`); no third-party UI library or stylesheet.
- The Host half exports only `name`, `Config` and an empty `apply`. The two `.volatile()` Config fields are surfaced to the browser half as live config refs; the browser side adds/removes `sidebar.panellist`, `sidebar.panellist.trailing` and `conversation.session.header.utilities` contributions at runtime.

### Tests

```bash
npm install     # devDependencies only: jsdom / react / react-dom
npm test        # node --test tests/smoke.test.mjs tests/dom.test.mjs
npm run check   # node --check on both entries + all tests
```

- `tests/smoke.test.mjs` (19 tests): Host contract (slots, inject, live config toggles, settings write guard), aggregation and counting, refresh / timeouts, i18n key/placeholder parity, bulk read and due reminders.
- `tests/dom.test.mjs` (4 tests): jsdom + real React 18 hooks — type / workspace filters, bell focus → Esc → refocus, bulk mark-read excluding waiting sessions, settings concurrent-write guard and hooks stability across `page ↔ summary`.
- Current total: **23 tests passing**; GitHub Actions runs `npm ci && npm test` on Node 22 and 24.

## Contributing

Issues and pull requests are welcome — bug fixes, additional languages and documentation improvements alike. Please run `npm test` before submitting. By contributing you agree your contributions are released under the MIT license.

## License

[MIT](LICENSE) © 2026 dsh-attention-center contributors
