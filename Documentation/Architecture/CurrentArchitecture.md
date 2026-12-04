# Current Architecture — Phase 1 Prototype (TypeScript / Vite)

**Status: implemented behavior only.** Nothing in this document is proposed or planned — for
proposed changes see [`ImprovementPlan.md`](ImprovementPlan.md), which is explicitly *not*
implemented. This document supersedes the old root-level `Architecture.md` (its "Running it" and
"Defaults chosen" content now lives here and in
[`../Decisions/prototype-defaults-log.md`](../Decisions/prototype-defaults-log.md) respectively).

This is a browser-only, single-player prototype with no backend. The live game uses one
`GameState`. `systems/save.ts` serializes it to a versioned browser-local save. At startup, `main.ts`
checks for a loadable save. With one present, the startup screen offers **Load Game** or **New Game**
before the App starts the clock and autosave. Loading restores the saved game time without offline
progression. Starting fresh replaces the existing save slot. Without a loadable save, the App starts
a new game automatically. Debug's **New Game** button and the Game Over retry suppress autosaves
before clearing stored progress and reloading.

## 1. Module map and dependency direction

```
src/data/        config.ts, types.ts, weeks.json, wheels.ts (static content — the "what")
      ↓
src/model/       GameState.ts, types.ts                (runtime state — the "current")
      ↓
src/systems/     clock.ts, wheel.ts, dungeon.ts...     (pure rule functions — the "how it changes")
      ↓
src/engine/      GameEngine.ts                         (orchestration — "when it changes")
      ↓
src/ui/          shell/, screens/*/, components/        (presentation — "what the player sees/does")
```

Dependencies only point downward in this list. Concretely:

- `src/data/*` has no imports from any other `src/` folder.
- `src/model/GameState.ts` imports only from `src/data/*`.
- `src/systems/*.ts` import `GameState`/`model/types` and `data/config`, never `src/ui/*` or
  `src/engine/*`. Every system file is a set of plain exported functions taking `(state: GameState, ...)`
  and mutating `state` in place — there are no system classes and no system-to-system state hiding.
- `src/engine/GameEngine.ts` is the only file that imports from *every* `systems/*` module (see
  §3). It is the sole place that advances the clock and dispatches process completions.
- `src/ui/**` imports `GameEngine`/`GameState`/`data/config` for reading, and calls methods on a
  `GameEngine` instance to make changes — see §5. No system file imports anything from `src/ui/*`
  or `src/engine/*`; the dependency arrow does not reverse.

This is a conventional one-way layering, not enforced by a build rule (no ESLint
boundaries/dependency-cruiser config exists) — see
[`ImprovementPlan.md`](ImprovementPlan.md#essential-now) for whether that matters yet.

## 2. State: ownership and mutation

All runtime state lives in one class, `GameState` (`src/model/GameState.ts`). It has:

- Plain mutable public fields: `minions`, `prisoners`, `stacks`, `processes`, `gold`, `crystals`,
  `hours`, `purchasedUpgrades`, `incrementalLevels`, `acquiredUpgrades`, `progressionFlags`, `unlockedTiers`,
  `pendingReports`, etc. (`GameState.ts:12-54`).
- Derived read-only getters/methods computed from those fields plus `CONFIG`, e.g. `bedCount()`,
  `storageSlots()`, `saleClocks()`, `effectiveAttack()`, `towerLevel()`
  (`GameState.ts:91-227`). Nothing caches these — they recompute from `purchasedUpgrades` /
  `incrementalLevels` every call, so there is no derived-state invalidation
  to get wrong.

There is no encapsulation boundary preventing code outside `src/systems/` from mutating these
public fields directly — it's a convention, not a type-level guarantee. In practice only
`src/systems/*.ts`, `src/engine/GameEngine.ts`, and `selftest.ts` (intentionally, for test setup)
mutate `GameState` fields; `src/ui/**` never does (verified by inspection — UI code only calls
`engine.*` action methods or pure `systems/*` query functions that take `state` as a read-only
argument, e.g. `canLaunchRaid` in `WarRoomAdapter.ts`).

`GameState`'s constructor seeds starting minions/items from `CONFIG.startingBalance` /
`CONFIG.startingItems` (`GameState.ts:56-71`) — the only place initial state is assembled.

## 3. The engine: clock, scheduling, and the action API

`GameEngine` (`src/engine/GameEngine.ts`) wraps one `GameState` and has two responsibilities:

**a. Advancing time.** Time moves only through `spin()`: one spin advances exactly one clock
(6 internal hours), completes every process due by then, runs the clock's boundary hooks (nightfall,
week start, payday), lands one Wheel of Fortune sector, and appends a Spin Log entry. The full
order is in [`Features/GameClockAndScheduler.md`](Features/GameClockAndScheduler.md). Part of that
order is an implementation choice for something `DarkTowerGameDesign.md` §12 lists as unresolved
(same-clock completion order); see
[`../Decisions/prototype-defaults-log.md`](../Decisions/prototype-defaults-log.md).

**b. Dispatching process completions and exposing the action API.** Every timed activity (raid,
rest, treatment, training, sale, room upgrade, incremental upgrade, dungeon processing) is a
`Process` (`model/types.ts:33-106`) with a `startHour`/`endHour`. `GameEngine`'s
`dispatchCompletion()` (`GameEngine.ts:79-92`) is a switch over `Process.type` that calls into the
matching `systems/*` completion function. This switch is the one place that knows about every
system — see [`ImprovementPlan.md`](ImprovementPlan.md) for the cost of that.

`GameEngine` also exposes a thin **action API** — `buyUpgrade`, `buyIncremental`, `startTraining`,
`acquireUpgrade`, `startNormalSale`, `instantSale`, `launchRaid`, `claimReport`, `payPayroll`
(`GameEngine.ts:126-162`) — each a one-line pass-through to the matching `systems/*` function. This
is the *only* sanctioned way to mutate `GameState` from outside `src/systems/`/`src/engine/`; the
UI layer calls these and nothing else to change state (see §5).

## 4. Systems: one module per gameplay area

`src/systems/*.ts` are plain-function modules, each owning one gameplay area and the `Process`
subtype(s) it schedules:

| File | Owns | Process types |
|---|---|---|
| `storehouse.ts` | stacking, selling | `sale` |
| `recovery.ts` | Quarters + Infirmary bed assignment | `rest`, `treatment` |
| `trainingHall.ts` | rank training | `training` |
| `upgradeRequirements.ts` | Generic upgrade condition evaluation and explanations | none |
| `dungeon.ts` | prisoner cells, processing outcome | `dungeon` |
| `world.ts` | village recovery, raid launch, and report creation | `raid` |
| `battle.ts` | simultaneous battle turns and log messages | — (called by raid resolution) |
| `raidReport.ts` | Claim resolution (loot/prisoner intake) | — (acts on `pendingReports`, not a `Process`) |
| `upgrades.ts` | one-shot room upgrades | `upgrade` |
| `incrementalUpgrades.ts` | repeatable room upgrades (beds/cells/stations) | `incrementalUpgrade` |
| `payroll.ts` | `payAll()` | — |
| `lifecycle.ts` | nightfall, bed-deprivation departures, payday-due, bankruptcy check | — |
| `economy.ts` | shared gold/crystal spend/credit helpers | — |
| `tower.ts` | Tower XP/level bookkeeping | — |

Each system file is self-contained: to understand or change one gameplay area, an agent generally
needs only that file, `model/GameState.ts` (for the fields it touches), the relevant slice of
`data/config.ts`, and the matching `Documentation/Architecture/Systems/*.md` entry point. This is
the main source of **context locality** in this codebase (see
[`AIDevelopmentWorkflow.md`](../Workflow/AIDevelopmentWorkflow.md)).

Global minion-stat effects are derived in `GameState.effectiveStat()` from completed upgrades,
with additive modifiers before multipliers. Laboratory uses the same upgrade construction and
completion systems as other rooms. [Upgrade acquisition and requirements](Features/Upgrades.md)
describes collectible unlocks, serializable conditions, and UI/engine validation.

## 5. UI: shell, screens, components

```
src/ui/
├── shell/        AppShell, WheelWidget, RoomNav, PayrollButton, DebugPanel — app chrome, mounted once
├── components/   AssignmentPicker, BedSlot, ItemComponent, MinionComponent,
│                 MissionPin, PopupFrame, PrisonCell, RoomOverviewCard,
│                 TagFilterBar, TrainingStation, UpgradeCard, ItemTile      — reusable "dumb" view widgets
├── screens/<room>/   <Room>View.ts + <Room>ViewModel.ts + <Room>Adapter.ts + .css   — one per Room/popup
├── screens/shared.ts   cross-screen formatting + flavor-generation helpers
└── App.ts        the single controller tying all of the above to one GameEngine
```

Each screen follows the same **View / ViewModel / Adapter** triad (e.g.
`src/ui/screens/dungeon/{DungeonView.ts, DungeonViewModel.ts, DungeonAdapter.ts}`):

- `*ViewModel.ts` — plain interfaces: the shape of data the view renders, and the action union the
  view can emit. No logic.
- `*View.ts` — DOM rendering only (string templates / direct DOM calls). Takes a model, renders it,
  emits actions via a callback. Never imports `GameEngine` or `systems/*`.
- `*Adapter.ts` — the only file that imports both the view model types and `GameEngine`/`systems/*`.
  `build<Room>ViewModel(engine, uiState?)` reads `engine.state` and can call `systems/*` query functions
  to build previews. For example, `WarRoomAdapter.ts` calls `canLaunchRaid` and `missionDef` from
  `systems/world.ts` before mapping the results to a ViewModel. Room adapters reuse the fixed and
  incremental upgrade card builders in `screens/shared.ts`.
  `handle<Room>Action(engine, uiState?, action)` is the only place that turns a UI action into a
  mutation — always via an `engine.*` action-API method (§3), never by touching `GameState` fields
  directly.

`App.ts` (391 lines) owns one `GameEngine`, mounts the shell once, and on navigation
(`navigate()`, `App.ts:167-218`) tears down the previous screen's view and mounts the new one by
calling its `mount<Room>View` + `build<Room>ViewModel` + `handle<Room>Action`. There is no
animation-frame loop: time moves only on a spin, and `refresh()` (rebuilding every visible
ViewModel and pushing `setModel`) runs after actions and on a 500 ms interval
(`REFRESH_INTERVAL_SECONDS`). The interval stays coarse on purpose so popups and buttons don't lose
their click target mid-click. Popups (Payroll/RaidReport/NewWeek/GameOver/Victory) are not screens: they share one overlay
slot (`showOverlay`/`hideOverlay`, `App.ts:220-228`) and are opened by five near-identical
open/close method pairs — see [`ImprovementPlan.md`](ImprovementPlan.md) for the duplication this
causes.

UI "flavor" data — minion names/portraits, mission location art/weather/difficulty icons
(`src/ui/screens/shared.ts:155-195`) — is generated deterministically from id hashes or array
index, not stored in `GameState` or `CONFIG`. It is cosmetic only and has no gameplay effect.

## 6. Configuration and content

`src/data/config.ts` (471 lines) is the single `CONFIG: GameConfig` object and the only source of
tunable values: ranks, items, missions, world tiers, upgrades, incremental upgrades, requirement trees,
training transitions, starting balance/items, and global constants (`data/types.ts:154-167` defines
the `GameConfig` shape). Adding a mission, item, or upgrade is a pure data edit to this file; no
code changes are required unless the new content needs a new `UpgradeEffect`/`Process` type.
`src/data/weeks.json` holds the weekly events (flavor, gifts, and `wheelId`); `src/data/wheels.ts`
holds the Wheel of Fortune definitions.

## 7. Testing

`selftest.ts` (root) is a headless, browser-free test run via `npm run selftest` (`tsx selftest.ts`).
It exercises engine/system behavior and selected Adapter/ViewModel output, including raid
snapshots, retries, defender/minion recovery, concurrent raids, week-boundary claims, and save
migration. It uses spins (with forced sectors where needed) and force-completion with deterministic
`state.rng` fixtures.
There is no DOM/layout verification or separate test framework; browser checks remain required
for visible UI changes.

## 8. Build and deployment

- `npm run dev` — Vite dev server.
- `npm run build` — `tsc --noEmit` (strict typecheck, no emit) then `vite build` → `dist/`.
- `npm run selftest` — the headless engine test above.
- `quick-test.cmd` — Windows convenience script: installs deps if missing, runs `tsc --noEmit`,
  then `selftest`.
- `quick-run.cmd` — Windows convenience script: runs `npm run dev`.
- `.github/workflows/deploy.yml` — on push to `wheel-of-fortune` (or manual dispatch), runs `npm ci`, `npm run
  build`, and publishes `dist/` to GitHub Pages. `vite.config.ts` sets `base: "/dark-tower-proto/"`
  to match the Pages path; the live build is linked from `readme.md`.
- `tsconfig.json` targets ES2022, `strict: true`, `noEmit: true` (Vite handles actual transpilation).

There is no CI step that runs `npm run selftest` before deploying — only the typecheck + build is
gated; see [`ImprovementPlan.md`](ImprovementPlan.md#useful-later).

## 9. Known implementation/design-doc divergences

These are implementation facts, not recommendations to change either side. Where
`DarkTowerGameDesign.md` already tracks a divergence as an Open Design Decision (§12), it's noted
as such rather than repeated as new information.

- **Dungeon population cap.** The prototype refuses recruitment once `minions.length >= bedCount()`
  (`dungeon.ts:60-61`). `DarkTowerGameDesign.md` §12 already lists this as an unresolved,
  not-yet-adopted rule — no new divergence here, just confirming the code matches what the design
  doc says the prototype does.
- **Dev-only debug tools.** The `DebugPanel` adds force-complete and other shortcuts
  for development convenience (`src/ui/shell/DebugPanel.ts`); they are not part of the design.
- **World Map layout.** Already documented in `DarkTowerGameDesign.md` §5.1 as a deliberate
  "presentation simplification" (grouped sections instead of literal concentric rings); the
  prototype in fact renders mission pins on literal concentric rings per world tier
  (`WarRoomAdapter.ts:36-42`), which is the opposite simplification direction from what §5.1
  describes (code draws rings; the doc says rings aren't required and a grouped-list is the
  simplification). Worth a design-doc wording fix next time that section is touched, but not an
  application-code change made by this task.
