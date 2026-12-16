# Fork notes

Local fork of [kvaliotti/bb-plugin-human-tasks](https://github.com/kvaliotti/bb-plugin-human-tasks), a single BB plugin (**Human tasks**) from the `bb-community` marketplace by Konstantin Valiotti.
`main` is our branch, pushed to `origin` ([huntsyea/bb-plugin-human-tasks](https://github.com/huntsyea/bb-plugin-human-tasks), a GitHub fork of upstream).
The `upstream` remote is fetch-only (push is disabled). Take upstream updates with `git fetch upstream && git merge upstream/main` (or rebase our changes onto a new tag), then `npm install && npm run build`.

- **Base:** upstream `main` at `0a0975f` (one commit past tag `v0.1.1`).
- **Local checkout:** `/Users/huntsyea/Dev/bb-plugins/bb-plugin-human-tasks`.
- **Installed in BB from this fork:** `2026-10-26` (Warden). `bb plugin list` shows the source under this folder.
- **Build:** npm (`package-lock.json`); `npm run build` runs `bb plugin build` → `dist/` (git-ignored). Engines: bb `>=0.51.0`, Plugin SDK `>=0.6.216`. `better-sqlite3` is a transitive dev dep, not used by the built server bundle.
- **Adds:** a `bb human-tasks` CLI (`list`, `show`, `add`), an in-thread app surface, and two internal schedules (`prune` nightly, `resurface` every minute).

## Our changes

### The List groups by project

Inside each List group (Blocking an agent, Waiting on you, The agent is on it, Snoozed, Finished), tasks sit under a heading per project with its count. Projects and tasks keep the server's order, so the project with the most pressing task comes first. A group with one project has no project heading, and its rows name the project as before; under a heading the row drops it. The markup is the same either way, so a card keeps its half-typed note when the headings come or go. The Board, the home section and stored data are unchanged.

- **Upstream-owned files touched:** `ui/page.tsx` (`Group`), `ui/task-card.tsx` (`underProject`), `lib/tasks.ts` (`byProject`). Fork-owned: `ui/card-fold.tsx` (`hideProject`).
- **Tests:** `tests/views.test.tsx` "projects in the List".

### Plugin SDK 0.6.216 (BBP-83, branch `sync/BBP-83`)

Repinned to the SDK the running bb ships: `@get-bb/plugin-sdk` 0.6.49 → 0.6.216 (kept a devDependency, as on `main`: bb shims `@get-bb/plugin-sdk/app` and the pinned packages at runtime, so the built bundles pull in no production SDK tree), the type-only packages bb pins alongside it (`@pierre/diffs` `~1.2.12`, the Radix packages, `tailwind-merge` `^3.7.0`), and engines raised to bb `>=0.51.0` and Plugin SDK `>=0.6.216`. `npm run check` now runs typecheck, the tests and `bb plugin types --check`.

The new declarations needed no source or test fix: this plugin uses none of the removed tab, panel, thread-header, message-action, git-read, goal or path APIs, and the testing harness (`createFakePluginHost`, `makeThreadResponse`, `loadPluginApp`, `renderSlot`) kept its shape. No stored data, setting, tool name, RPC or CLI change.

Adoptions, each replacing code we wrote by hand:

- `app.tsx`: the page is registered through `experimental_lazy(() => import("./ui/page"))`, so the List, Board, filters and cards load in their own chunk instead of the startup bundle (`dist/app.js` 106 KB → 7 KB, plus `chunks/page-*.js`). The home section, in-thread form and composer banner stay eager: they can be on screen at startup, and a composer banner is not a slot bb resolves as lazy.
- `app.tsx`, `ui/alerts.tsx`: the nav count is the panel's `experimental_useBadge` (`useTaskBadge` returns `{ count: open, tone: blocking > 0 ? "critical" : "neutral", label }`) instead of a module-level store, `useSyncExternalStore` and a hand-positioned badge `<span>` over the icon. `NavIcon` is now only the hand glyph and takes the caller's sizing class as given; `AlertsController` keeps the toasts and system notifications and no longer publishes counts. The badge keeps its last good count when a summary request fails, and a count that arrives over realtime is not overwritten by a request that was already in flight.
- `ui/actions.ts`: a failed mutation calls `experimental_showErrorToast({ error, fallbackMessage: "That change didn't go through" })` instead of `toast.error(message(cause))`, so bb supplies the title, the description and the lifecycle wording, and stays quiet for an `AbortError`. The local `message()` helper is gone.
- `ui/task-card.tsx`: Copy uses `experimental_copyToClipboard({ text: task.instructions })` instead of `navigator.clipboard?.writeText`.
- `server.ts`, `ui/bits.tsx`: a task's thread title keeps its precedence — the live title, else the one saved with the task (`threadInfo` returns `thread.title ?? thread.titleFallback` and `withRelations` falls back to `sourceThreadTitle`), so `todos_list`, `todos_get` and `bb human-tasks show --json` are unchanged. `ui/bits.tsx` names the thread chip with `experimental_threadDisplayTitle({ id, title, titleFallback: null })` as the last resort, so a thread with no title anywhere still reads the way bb names it. The notify-failure detail is cut with `experimental_sliceUtf16Head(..., 300)` so an emoji at the cut is dropped whole. Tests: `server.test.ts` "keeps the title saved with the task when the live thread has none, and never invents one" and `tests/views.test.tsx` "names a thread with no live or saved title the way bb does, as the last resort".

Visible changes: the nav badge is bb's own (a count, `9+` on the rail, `99+` in lists, a dot on More, and the count in the tooltip and accessible name) instead of our drawn pill; a failed change shows bb's two-line error toast; Copy now reports success or failure where a browser without `navigator.clipboard` used to give no feedback at all; a notification error longer than 300 characters is cut without splitting an emoji, so a character that straddles the cutoff is dropped whole instead of leaving half of it; a thread with no live or saved title shows bb's display title ("Thread <id prefix>") in the thread chip. Tasks, forms, notifications, settings and stored data behave as before.

### List and Board views, mobile first (BBP-59, branch `sync/BBP-59`)

- **List | Board toggle** on the Human tasks page. The List is unchanged (urgency groups, To do / Finished tabs). The Board has To do (`open`), In progress (`in_progress`) and Done (`done`) columns. Dismissed tasks show in Done only with "Show dismissed". Snoozed cards stay folded at the foot of their column. The choice is kept in `localStorage` (`bb-plugin-human-tasks:view`), so it is per device. No server, schema or stored-data change.
- **Moves reuse the check-off.** `TaskCard` hands the Board its own `moveTo`: Done runs `toggleDone(true)`, which is the checkbox path (reply-prompt and credential-note checks first, then `todos_set_status`, which closes any in-thread form, resumes the agent and sends the `bb secret request` follow-up). Other moves call `setStatus`, the same as the overflow menu. A card that needs an answer opens its reply box instead of completing. The Board offers only the moves the List already does: an open card goes to In progress or Done, an in-progress card goes back to To do or to Done, and a finished card (done or dismissed) reopens only to To do, like Reopen, which is the only move that clears a hand-back. A card the agent is doing (`handedBack`, unfinished) can only go to Done. Moves wait while the card's previous change is still in flight, the same `busy` lock as the checkbox, so a double tap sends one call.
- **Desktop:** columns side by side and dragging (folded cards only). **Phone (< 768px, bb's compact viewport):** one column at a time behind a switcher with counts, and status buttons instead of dragging (inside the unfolded card since BBP-64).
- **Phone cards:** folded to the title plus one key chip ("Agent is on it", else Blocking, else due/overdue; BBP-64 extends this to desktop). Tapping unfolds the steps, badges, relations and hand-off buttons. The quick hand-back button and the expand chevron are hidden, and snooze, dismiss and hand back are in the overflow menu. Under 768px these get 44px touch targets: the controls on the page and cards, the menu items, the filter sheet, and the "It's not a secret" confirm, through its label. Inline text links inside instructions keep their size.
- **Phone filters:** project, bot and kind sit behind one Filter button that opens a bottom sheet (bb's menu since BBP-64).
- **Fixes an upstream bug:** on viewports under 768px, the overflow menu became a sheet with no Radix menu root, but Snooze was still a Radix submenu, so opening the menu on any unsnoozed task threw `MenuSub must be used within Menu`. The phone menu now lists the snooze presets as plain items.
- **New modules:** `ui/view-mode.ts`, `ui/segmented.tsx`, `ui/board.tsx`, `ui/board-card.tsx`, `ui/card-fold.tsx`, `ui/filter-sheet.tsx`.
- **Upstream-owned files touched:**
  - `ui/page.tsx`: the toggle, the Board body, the Filters wrapper, 44px classes and a wider page in Board view.
  - `ui/task-card.tsx`: the board hook, phone folding, 44px targets, snooze items, and an unfolded-body indent only from 768px.
  - `ui/note-field.tsx`: one class, the 44px label for "It's not a secret".
  - `icons.tsx`: two added Lucide icons, `filter` and `arrow-right`.
  - `package.json`: dev deps and the `check` script.
  - `package-lock.json`.
  - `tsconfig.json`.
- **Tests:** `tests/views.test.tsx` drives the registered nav panel through the SDK's `renderSlot` (jsdom). New dev dependencies: `jsdom` and `@testing-library/react`/`dom`. `vitest.config.ts` adds the `@/` alias.

### Design pass on List and Board (BBP-64, branch `sync/BBP-64`)

Design only: no new features, and `server.ts`, `lib/` and stored data are untouched. Benchmark: Linear's issue list and board, in bb's own components and theme tokens.

- **Less chrome.** The page has no text preamble: the intro line is gone whether or not there are tasks, and "Nothing is waiting on you" still explains an empty page. On `/example`, the made-up-tasks notice is a small "Example" chip, with its explanation as the chip's tooltip, and a "Back to your tasks" link. There's no banner: bb's pane title is host chrome, so the chip leads the page's first line.
- **Top cards (`ui/summary.tsx`, after Hunter's review):** three compact buttons, Blocked, Waiting and Done, each with its count. They sit in one row on a phone (44px tall) and are 40px tall on a desktop, with no icons; the Blocked count turns `destructive-text` when it isn't 0. Each count is what its jump lands on, under the current filters: the List's "Blocking an agent" and "Waiting on you" groups, and the tasks that are done. A card scrolls to and focuses its List group heading or its Board column. On a phone Board it first switches to that column (Blocked goes to the first blocked card's column). Done also switches the List to Finished. A jump whose target never renders expires after a second instead of firing later. The group headings keep their counts: a heading is where you read a group's count once you've scrolled, and "The agent is on it", "Snoozed" and the Board columns have no top card, so dropping only some counts would be inconsistent.
- **One control bar:** the To do / Finished scope as quiet pills on the left, then Filter and the List | Board toggle (an outlined icon group, icons only on a phone) on the right. The scope and the toggle no longer look like the same control.
- **List rows are one line:** checkbox, title, one key chip, then the bot's color, the project and the age on the right. Each group is one hairline-divided container. Desktop rows fold to one key chip too, and the kind icon, the quick hand-back button and the chevron are gone: the title row toggles the row, kind shows in the unfolded meta, and hand back is in the menu and the unfolded actions. The overflow menu shows on hover or keyboard focus on a pointer that hovers, and inside the unfolded row on a phone.
- **Board cards:** no checkbox, kind icon or buttons on the face. The title clamps to two lines over the key chip and the meta (an opened row or card drops its face meta, so the project and the age show once, in the meta line), on recessed columns with To do / In progress / Done status icons. **Status moves left the card face:** they live in the unfolded card, as Mark done (which goes through the card's `moveTo`, so the checkbox's check-off path with its reply-prompt and credential holds) and "Move to …" (sighted label "In progress"/"To do"), with the hand-offs on a quieter line beneath. The menu's Mark in progress / Mark not started is unchanged. Moves still honour `movesFor` and the busy lock, and a done card still reopens only to To do.
- **Filters:** one bb `DropdownMenu` of `DropdownMenuCheckboxItem`s (project, bot with "No bot", kind), so a desktop gets a popover and a phone gets bb's bottom sheet; no native selects. bb's `DropdownMenuRadioItem` renders nothing on a phone, hence checkbox items with single-choice behaviour. On a desktop the filters that are on also sit beside the button as chips that clear on click.
- **Chips:** `Badge` is a hairline-outlined chip. Color sits on the icon or a dot (destructive, success), and only danger text is tinted (`destructive-text`). The folded key chip also covers "Reopened" (the agent's note is its tooltip; shortened from "Reopened by agent" so it doesn't squeeze phone titles), "Done by agent" and "Dismissed".
- **Tokens:** `surface-recessed`, `border-hairline`, `subtle-foreground`, `state-hover`/`state-active`, `destructive-text`, `success` and `warning`, all from bb's theme, so the page follows the active theme in light and dark.
- **The note box** (`ui/note-field.tsx`) starts at 3 rows and grows to its placeholder and text (`field-sizing: content`), so the hint reads in full at 390px.
- **Kept:** completion through the checkbox handler with the hold rules, the remembered view, 44px phone targets (measured: 0 of 24 List and 0 of 19 Board controls under 44px at 390px; the top cards are 114×44), one Board column at a time on a phone, the busy lock, done cards reopening only to To do.
- **Tests:** the BBP-59 tests keep their intent but follow the new path: phone status moves and the phone menu are reached by unfolding the card first, Board cards fold by tapping the title (no Collapse button), the move button is named "Mark done", and filters are menu items instead of selects. New tests cover:
  - a folded Board card with no status controls or checkbox;
  - an unfolded desktop card's Mark done holding for a reply;
  - desktop rows folding to one chip;
  - the counts in the headings and the scope;
  - the desktop filter menu with its chips;
  - an opened row or card showing its project and age once;
  - the "Reopened" chip;
  - the top cards: their counts, their List jumps (Done switching to Finished), and their Board jumps on desktop and phone;
  - no text preamble;
  - the example chip and link.
- **Files:**
  - Fork-owned, new: `ui/summary.tsx` (`SummaryCards`, `useJumpFocus`).
  - Fork-owned, rewritten: `ui/filter-sheet.tsx` (now `FilterMenu` and `ActiveFilters`), `ui/segmented.tsx` (pills and toggle looks), `ui/card-fold.tsx` (`KeyChip`, `RowMeta`), `ui/board-card.tsx` (`MarkDoneMove`, `OtherMoves`; the always-on footer is gone), `ui/board.tsx`.
  - Upstream-owned:
    - `ui/page.tsx`: the stat cards and native selects are removed; adds the control bar and the grouped containers.
    - `ui/task-card.tsx`: the row and card layouts and the menu placement. The handlers (`finish`, `toggleDone`, `letAgentDoIt`, `ask`, the menu items) are unchanged.
    - `ui/bits.tsx`: the `Badge` look, and "Reopened".
    - `ui/note-field.tsx`: the note box's rows and growth (plus BBP-59's 44px label class).
    - `icons.tsx`: four Lucide icons, `list`, `board`, `circle`, `circle-half`.
- **Preview method:** the before/after shots are the live page at `/plugins/human-tasks/tasks/example` in a headless bb session. For the after shots, that page alone answered bb's request for this plugin's `app.js`/`app.css` with the candidate build, so the real shell, theme (Hunter's `codex`) and host icons render the candidate with no server change. Dark mode is emulated `prefers-color-scheme`, since bb's mode is the per-browser `localStorage["bb.theme"]` (default `system`).

### The check typechecks the tests (BBP-58)

`tsconfig.json` now includes `tests/` and `vitest.config.ts`; `server.test.ts` was already included. `npm run check` runs `typecheck` and then `test`, and it fails on a deliberate type error in either test file.
