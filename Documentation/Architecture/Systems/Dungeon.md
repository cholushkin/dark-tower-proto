# System: Dungeon

**Authoritative rules:** [`../../DarkTowerGameDesign.md`](../../DarkTowerGameDesign.md) §4.6; population-cap caveat in §12.

## Owning files

| File | Role |
|---|---|
| `src/data/types.ts`, `src/data/worlds/world-1A.ts` | `PrisonerDef`, mission capture entries and upgrade/location reward configuration. |
| `src/systems/world.ts`, `src/systems/raidReport.ts` | Snapshot prisoner definitions into weekly stock and raid reports; admit them on raid Claim. |
| `src/systems/dungeon.ts` | `admitPrisoner`, `assignCells`, `completeDungeonProcess` (freeze outcome), `claimInterrogation` (apply outcome and free cell). |
| `src/engine/GameEngine.ts` | Schedules completion and exposes the interrogation Claim action. |
| `src/systems/recovery.ts` | Assigns recruited minions to recovery/treatment. |
| `src/systems/save.ts` | Prisoner reward, fallback and popup validation. Version 7 migrates single upgrade rewards into lists across prisoners, villages, raids, and reports. |
| `src/ui/screens/dungeon/*`, `src/ui/components/PrisonCell/*` | Timer and Claim button. |
| `src/ui/screens/interrogation-result/*` | Result popup adapter and view; `App.ts` owns modal lifecycle and pause. |

## State owned

`GameState.prisoners` contains captured definitions, a processing ID while running, and frozen `PrisonerOutcome` / `fallbackOutcome` choices when ready. `interrogationResult` holds an unread popup result and the prior pause state until the engine dismiss action clears it. `revealedLocations` tracks secret IDs without changing mission selection. All persist in local saves. Upgrade rewards feed `GameState.acquiredUpgrades`; see [Upgrades](../Features/Upgrades.md).

## Notes for agents

- The population cap remains a prototype-only rule, not an adopted final-design rule; see design §12. It is evaluated on Claim.
- Completion and Claim are distinct. Do not release the prisoner or apply rewards in the scheduler.
- The duration and ransom curves remain provisional; see design §11.
- Pre-version-4 saves retain completed upgrades, repeatable levels, and ongoing construction. Old default acquisition is removed. Numeric village/report rewards use a matching mission prisoner definition when possible. Version 4 ready prisoners receive deterministic fallback choices derived from their IDs; saved recruitment/death results are preserved, and unnamed reveals fall back. Previous claimed info-box results are not reopened as popups.
- The cell migration preserves built capacity and in-flight construction, including its original timer and XP. Saved prisoner rewards refer to the repeatable upgrade after migration.
