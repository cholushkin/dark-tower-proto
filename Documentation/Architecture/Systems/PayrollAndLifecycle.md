# System: Payroll & Lifecycle (cross-cutting)

**Authoritative rules:** [`../../DarkTowerGameDesign.md`](../../DarkTowerGameDesign.md) §2 (clock/payday), §2.2 (Payroll popup).

Grouped as one doc because these files are small, have no dedicated UI room of their own (Payroll
is a popup, not a Room), and are the plumbing every other system's timing depends on.

## Owning files

| File | Role |
|---|---|
| `src/systems/payroll.ts` | `payAll()` — pays `weeklySalary()` in full or not at all, clears `paydayPending`. |
| `src/systems/lifecycle.ts` | `nightfall`, `checkDepartures`, `startWeek`, `triggerPaydayDue`, `declareBankruptcy` — the clock-boundary hooks run by `spin()` (see [`../Features/GameClockAndScheduler.md`](../Features/GameClockAndScheduler.md)). |
| `src/systems/economy.ts` | `canAfford`/`spend`/`creditGold`/`creditCrystals` — shared by every system that spends or earns currency; not payroll-specific. |
| `src/model/GameState.ts` | `weeklySalary()` (`GameState.ts:239-241`); `gold`, `crystals`, `paydayPending`, `paydayNotice`, `weekEvent`, `weekAnnouncement`, `gameOver`. |
| `src/data/weeks.json` | Scheduled and random weekly events with optional item rewards and announcement copy. |
| `src/ui/screens/payroll/*` | Payroll popup UI. |
| `src/ui/screens/new-week/*` | Weekly event and payday announcement UI. |

## State owned

`gold`/`crystals` (shared currency); `paydayPending` (salaries due this week) and `paydayNotice`
(Payday popup not yet dismissed); `weekEvent` (this week's event and wheel) and `weekAnnouncement`
(New Week popup not yet dismissed); `gameOver: "bankruptcy" | null` (terminal state).

## Notes for agents

- `payAll()` is strictly all-or-nothing (`payroll.ts:5`, matches design doc §2.2 "no partial
  payments") — don't add partial-payment support without an explicit decision.
- Payday is due from the Morning of the week's last day. `spinBlockReason()` (`systems/wheel.ts`)
  locks the week's final spin until salaries are paid. When payday is pending and unaffordable,
  Payroll offers Declare Bankruptcy (`declareBankruptcy()`), which ends the game.
- Bankruptcy is permanent: nothing in the codebase clears `gameOver` once set. Design doc §9.2
  confirms this is intended ("the simulation stops permanently").
