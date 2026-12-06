# Virgin Queen board UI

The board is phone-first, uses no component library, and is rendered by one
DOM tree at every width; media queries and the `data-open` drawer/sheet
attributes do all the adapting.  This note is the contract the panel code,
the Jest suites and the Playwright specs rely on.

## Tokens and primitives

- `src/virginQueen/ui/tokens.css` — the parchment palette, type scale, spacing,
  radii, tap target and shell heights as `--vq-*` custom properties on
  `:where(.vq-surface)`.  No stylesheet carries a bare colour.
- `src/virginQueen/ui/ui.css` — `.vq-btn`, `.vq-chip`, `.vq-field`, `.vq-select`,
  `.vq-input`, `.vq-stack`/`.vq-row`, `.vq-card`, `.vq-notice`, `.vq-disclosure`,
  `.vq-table`, `.vq-segment`, `.vq-backdrop`/`.vq-dialog`, `.vq-drawer`,
  `.vq-sheet`, `.vq-toast`, `.vq-icon-btn`.
- `src/virginQueen/ui/index.tsx` — the React side: `VqButton`, `VqChip`,
  `VqStack`, `VqText`, `VqGroup`, `VqDialog`, `VqDrawer`, `VqSheet`, `VqToast`,
  `VqIcon`/`VqIconButton`, `useVQMediaQuery`, plus MUI-shaped `FormControl`,
  `InputLabel`, `Select`, `MenuItem`, `TextField` and `Tooltip` so the panels
  read the same as before.
- `src/virginQueen/components/theme.tsx` — `VQSurface` is a plain div; it imports
  the three stylesheets in token → primitive → board order.

`VqButton` accepts the old MUI variants (`contained`/`outlined`/`text`) as
aliases, and `VqText` accepts MUI's `color` names, because the migration kept
call sites unchanged where it could.  `sx` objects still work for the small
subset in `ui/sx.ts`; new code should use a `.vq-*` class instead.

`src/virginQueen/uiKit.test.ts` fails the build if an `@mui/` import or a
`.Mui*` CSS hook returns, or if the board stylesheet regains a gradient or an
animation.

## Layout

Phone (the primary target, 390×844):

```
skip link
status row            44 px: scenario · turn · phase · active power · scores
response banner       only while a decision is owed
map panel             fills the rest
  space card          selected city/sea, in normal flow, never over a target
space card actions    "detail ops" opens Orders
bottom dock           Map · Orders · Hand · Intel, 44 px targets
```

Tapping a dock tab brings that pane up as a fixed sheet over the map
(`.vq-actions`, `.vq-hand`, `.vq-intel`, 52 dvh, rounded top).  The map stays
mounted and visible behind it.  A pending decision, a battle step or the
tutorial's current lesson switches the dock to Orders automatically, so a
blocker is never hidden.  Selecting a space no longer opens a sheet: the card
under the map is the only copy, which also keeps Playwright's region queries
unambiguous.

Desktop (≥1024 px):

```
status row
map panel             | sidebar (Orders, then Intel/Log)
space card            |
hand tray             |
```

The sidebar and hand tray are permanent there; the dock is hidden.  The
sidebar is one scroll column (360 px, 400 px from 1440 px) so Orders and Intel
share a single scrollbar instead of nesting two, each pane's heading sticks to
the top of that column, and the Intel disclosures open without an inner
scrollbar.

## Interaction contracts

- Every panel stays mounted.  Phone panes are hidden with the `hidden`
  attribute; the phone keeps the map visible under the sheets.
- `VqDrawer`/`VqSheet` stay mounted with `data-open="false"`, `visibility:
  hidden` and `inert`, so their internal state survives and Playwright's
  `:visible` set matches the screen.
- Escape closes the topmost surface first (dialog, card drawer, formation
  sheet), then cancels a staged origin, then leaves the action mode.
- The skip link moves focus to the Orders pane and opens it on a phone.
- `.vq-response` banners live outside every sheet so a rejected move is never
  hidden.  The action error notice stays inside `.vq-actions` with
  `role="alert"`.

## Selectors and ARIA the tests read

`.vq-board--my-turn` / `.vq-board--waiting`, `.vq-status`, `.vq-map-panel`,
`.vq-sidebar`, `.vq-actions`, `.vq-hand`, `.vq-intel`, `.vq-space-detail`
(with the region labels `选中地区详情` / `选中海域详情`), `.vq-action-picker`
(only while it is this seat's turn), `.vq-waiting`, `.vq-response`,
`.vq-naval-orders`, `.vq-battle-results`, `.vq-guide`, `.vq-log-list`,
`.vq-log-mine`, `.vq-log-space`, `.vq-vp-history`, `.vq-vp-leader`,
`.vq-disclosure`/`.vq-disclosure-badge`/`.vq-disclosure--available`,
`.vq-hit`, `.vq-map-controls`, `.vq-card`.

The select contract is unchanged: `labelId` ids (`vq-diplo`, `vq-event-target-*`,
`vq-menendez-target`, …) land on the native `<select>` and the label span with
the same id, so `[aria-labelledby="vq-diplo"]` still matches.  Playwright drives
them with `selectOption` instead of `click` + `option`.

The hotseat seat strip is a `role="tablist"` named `本地玩家面板` with
`P{n} {power}` tabs and `aria-selected`, plus the 1–6 / `[` / `]` shortcuts.

## Test map

| Suite | What it locks |
|---|---|
| `boardUsability.test.tsx` | status-first shell, turn framing, off-turn `vq-waiting`, ActionGroup badge, named sidebar and intel heading |
| `board.test.tsx` | panels, VP tables, event targets, card text, tutorial headings |
| `boardPanels.test.tsx` | log filters and space links |
| `board.i18n.test.tsx` | English chrome carries no CJK |
| `board-map.test.tsx` | `viewBox`, unique `vq-board-*` paint ids, map classes |
| `uiKit.test.ts` | no MUI imports/class hooks, no gradients or animations |
| `e2e/vq-playthrough.spec.ts` | formation edits, naval orders, the full tutorial match, 390 px width |
| `e2e/diplomacy.spec.ts` | `vq-diplo` native select, war/peace/alliance gating |

The browser runs at 1440×900 unless a test sets 390×844; the 390 px case
asserts `document.documentElement.scrollWidth === 390`.
