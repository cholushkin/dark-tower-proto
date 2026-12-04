# Feature: Game Clock and Scheduler

**Why this is a Feature doc:** the spin loop in `GameEngine.spin()` is the one piece of code every
timed system depends on, it fixes an order for events that land on the same clock, and part of
that order is something `DarkTowerGameDesign.md` leaves open (§12). It doesn't belong to any single
Room/system.

**Authoritative rules:** [`../../DarkTowerGameDesign.md`](../../DarkTowerGameDesign.md) §2 (clocks,
the Wheel of Fortune, the Spin Log, weekly events, Payday). Same-clock completion order is still
**unresolved** per §12.

## Owning files

| File | Role |
|---|---|
| `src/systems/clock.ts` | Pure clock math: `clocksToHours`, `clockOfDay`, `dayOfClock`, `weekOfClock`, `dayOfWeekOfClock`, clock and weekday names, `clocksUntil` for UI countdowns. |
| `src/systems/wheel.ts` | `currentWheel`, `spinBlockReason`, weighted `rollSector`, and `applySector` (applies one sector's effect and returns its Spin Log line). |
| `src/systems/lifecycle.ts` | `nightfall`, `checkDepartures`, `startWeek`, `triggerPaydayDue`, `declareBankruptcy`. |
| `src/data/wheels.ts` | Wheel definitions; a weekly event in `weeks.json` picks one with `wheelId`. |
| `src/engine/GameEngine.ts` | `spin()`, the only place time moves. |
| `src/ui/shell/WheelWidget*.ts` | Wheel, week/day/clock display, Spin button, and the Spin Log. |

## How time advances

Time moves only when the player spins. `state.hours` remains the internal time; one clock is
`CONFIG.constants.clockHours` (6) hours, so processes keep `startHour`/`endHour` and durations are
authored in clocks and converted with `clocksToHours`. `GameState.clock` is the number of clocks
elapsed.

`GameEngine.spin({ sectorId? })` returns `null` when `spinBlockReason()` is set (game over, or
payday unpaid before the week's final spin). Otherwise, **in this fixed order**:

1. `completeProcessesUpTo(target)` completes every process ending by the next clock, in `endHour`
   order, and collects Spin Log lines (rest and treatment are counted into one line each).
2. `state.hours` moves to the next clock.
3. Entering the Night clock: `nightfall()`.
4. Entering Monday Morning: `recoverVillages()` then `startWeek({ announce: true })`, which picks
   the week's event and wheel, grants its gift, and queues the New Week popup.
5. Entering Morning of the week's last day: `triggerPaydayDue()` (queues the Payday popup).
6. Bed and cell auto-assignment.
7. The wheel lands a sector (weighted roll, or `sectorId` from debug tools/tests) and
   `applySector()` applies it.
8. Auto-assignment again, so a sector that frees or injures minions takes effect at once.
9. `checkDepartures()` (8 clocks without a bed).
10. The lines become one `SpinLogEntry`, appended to `state.spinLog` (capped at 300).

Processes due on the week boundary resolve before village recovery; their reports keep the
launch-week snapshot. See [`RaidLifecycle.md`](RaidLifecycle.md).

## Why this matters to future changes

Design §2 fixes "event after the clock's completions"; the rest of the order above is a prototype
default recorded in [`../../Decisions/prototype-defaults-log.md`](../../Decisions/prototype-defaults-log.md).
Changing it is a design decision — record it there rather than reordering silently.

## UI

`App.ts` spins from the Spin button or Space and ignores spins while an overlay is open or a spin
is playing. A spin plays in two phases. **Flowing** (about 1 s): the wheel turns freely and
`ui/viewClock.ts`'s display time runs from the current clock to the next, so every timer and
progress bar (adapters read time through `processProgress`/`processRemainingLabel`) visibly
advances; the engine has not changed yet. **Landing** (about 1 s): `engine.spin()` resolves the
clock, and the wheel slows onto the rolled sector; the newest Spin Log block stays hidden until it
stops. Outside a spin the UI refreshes on a 500 ms interval and after every action.

## Debug paths

`GameEngine.forceCompleteProcess(processId)` completes one process immediately without moving the
clock, so it never triggers nightfall, payday, or departures. `selftest.ts` uses it plus
`spin({ sectorId })` to force sectors.
