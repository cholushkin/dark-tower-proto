# Prototype Defaults Log

Every entry here fills a gap `DarkTowerGameDesign.md` §12 ("Open Design Decisions") leaves
unresolved, or documents a prototype behavior the design doc doesn't address at all. None of these
are binding on the eventual Unity game unless marked `adopted`. If the design doc is ever updated to
resolve one of these explicitly, update `src/data/config.ts` / the relevant `src/systems/*.ts`
file to match, and mark the entry below `superseded`.

This log was migrated from the former root `Architecture.md`'s "Defaults chosen for Open Design
Decisions" section (same content, now in the Knowledge-level location it belongs in) and extended
with one implementation-only mechanic discovered during the architecture audit.

### Tower XP timing and thresholds

- **Context:** design doc §8.1 — XP is awarded on completion, thresholds are cumulative, no
  gameplay unlock is tied to level.
- **Decision:** implemented exactly as specified; reaching a new level only logs a message
  (`src/systems/tower.ts`).
- **Status:** prototype default (matches the design doc's own stated rule, not an open gap).

### Upgrade scheduling

- **Decision:** concurrent room-upgrade construction is allowed; a completed upgrade never
  retroactively changes an already-running process.
- **Status:** prototype default, matches design doc §8.2.

### Training Hall: no speed upgrade

- **Decision:** only station count and sequential rank-transition unlocks exist; no training-speed
  upgrade.
- **Status:** **superseded** by the user's decision that every training lasts 4 clocks and three
  Training Efficiency upgrades shorten it (design §4.4). Prototype defaults for the new upgrades:
  costs 150 / 350 / 700 Gold, construction 1 / 1 / 2 clocks; prisoners reveal them at Greyshore
  Landing (Tier 1), Saltmere Shoals (Tier 2), and Ironspire Bastion (Tier 2).

### Recovery priority and bed-eviction clock

- **Decision:** Infirmary strictly takes priority over Quarters for a minion that is both Tired and
  Injured. Both rooms assign free beds to the longest-waiting idle candidate first. The two-day
  bed-eviction clock only runs while a minion is idle and conditioned.
- **Status:** prototype default; design doc §4.3 leaves exact interaction details as a scheduler
  implementation decision. Covered by `selftest.ts` scenario 12.

### Sales: concurrency, duration, instant-sale payout

- **Decision:** multiple normal sales may run concurrently; a sale's stack is removed/reserved the
  instant it starts; `duration = (1h + 0.5h × copies) × saleEfficiencyMultiplier`; instant sale pays
  `floor(0.5 × full value)`.
- **Status:** duration **superseded** by design v0.8 (3 clocks, −1 per Sale Efficiency level);
  concurrency and instant-sale payout unchanged. Code still uses the hour formula until the clock
  model is implemented.

### Claim resolution: overflow and prisoner sort order

- **Decision:** selected loot is accepted in the player's selection order if storage fills
  (surplus silently discarded, per §6.1); captured prisoners are sorted high-to-low Rank before
  filling free Dungeon cells.
- **Status:** prototype default, matches design doc §6.2.

### Dungeon outcome split and duration scaling

- **Status:** Superseded by mission-authored prisoner definitions and manual interrogation Claim. See design §4.6 and §11 for the current contract and provisional formulas.

### Interrogation reward rollout and save compatibility

- **Decision:** Implement mission prisoner rewards and manual Claim from design §4.6. The first four villages provide upgrade prisoners; Ravenswood demonstrates a named secret. Upgrade catalogs are authored in `src/data/upgrades.ts`.
- **Adopted:** Discovery → 50/50 recruitment/death → ransom fallback, with duplicate discovery checks at Claim. Results are shown in a popup and removed from the room's main content. Starting upgrades remain locked.
- **Prototype defaults:** Ransom tuning is documented in design §11. Freeze fallback random choices at completion even for discovery prisoners. Version 5 saves retain unread popups and revealed-location IDs; legacy ready results lacking fallback rolls receive stable choices derived from prisoner IDs. Version 4 acquisition survives; older saves retain completed/running upgrades while former default availability is removed.
- **Status:** Current user-requested rules are adopted for this iteration; ransom balance, content distribution, and legacy migration details remain prototype defaults.

### Payday window

- **Decision:** once payday becomes due, the player has 24 in-game hours to open Payroll and Pay
  All before Bankruptcy.
- **Status:** **superseded** by design v0.8 §2.5 (payday due at the Morning of the week's last day,
  final spin locked until Pay All, explicit Declare Bankruptcy). Code still uses the 24-hour window
  until the clock model is implemented.

### World Map layout

- **Decision:** the prototype currently renders missions on literal concentric rings per world
  tier (`WarRoomAdapter.ts` `missionPosition()`).
- **Status:** **divergence worth re-examining.** Design doc §5.1 describes the *current*
  presentation as "grouped sections," explicitly says concentric rings are *not required*, and
  frames a grouped layout as the simplification. The prototype actually did the opposite — it drew
  rings. Gameplay rules are unaffected either way; this is purely a wording/presentation mismatch
  to reconcile next time §5.1 or the War Room screen is touched. See
  [`../Architecture/CurrentArchitecture.md`](../Architecture/CurrentArchitecture.md)#9-known-implementationdesign-doc-divergences.

### Population cap via Quarters beds

- **Context:** design doc Minions section notes "no confirmed hard population cap"; §12 explicitly
  calls this out as a final-game decision that still needs to be made.
- **Decision:** the prototype caps total population at current Quarters bed count (`bedCount()`),
  checked when a recruitment result is Claimed; a prisoner who would exceed that cap is
  released instead of recruited (`src/systems/dungeon.ts`).
- **Status:** prototype default, **explicitly not adopted** for the final design per §12. Revisit
  when the design doc resolves whether to keep a hard cap or rely solely on the two-day
  bed-deprivation/attrition mechanic.

### Initial battle balance

- **Context** Ranked combat needs starting values for Health and defender composition. Design
  §12 leaves final balance open.
- **Decision** Keep the existing garrison sizes and configured raid times. Use Rank 1 defenders
  in the starting villages and introduce higher ranks at tougher missions. Set Health for Ranks 1–5
  to 5, 8, 12, 17, and 23. Improved Weapons and Improved Armor add one point each. Fury Spell
  adds two to Attack.
- **Status** Prototype default. Tune the rank definitions, upgrades, and mission rosters after
  playtesting the new combat system.

### Payday popup and weekly events

- Weekly events can grant items. See [Payday Start and Weekly Announcement](../DarkTowerGameDesign.md#21-payday-start-and-weekly-announcement) for the current rules.

### Local save compatibility

- **Context:** persistent village damage requires a save path; the previous prototype had none.
- **Decision** Store versioned whole-game JSON in browser local storage. Restore Maps and Sets,
  default omitted village fields, and preserve generated report rewards and recorded injuries.
  Migrate older defender counts by taking that many ranks from the start of the configured list.
  Keep scheduled raid timers already in flight. Resume at the saved game time. Saves from before
  clock turns (version 8) snap forward to the next whole clock, take a missing report week from
  its old walk-back timer, then drop walk-back timers; their reports wait for a manual Claim.
  For saves without a mission roster, prefer pending or running raids and then completed missions
  when picking eligible candidates. Allow excluded raids already in progress to finish and be claimed.
- **Status:** prototype default. Reject malformed and unsupported future saves; browser storage
  availability remains platform-dependent.

### Raid walk-back / auto-claim (newly identified, not a migrated item)

- **Context:** found during the architecture audit, not in the original "Defaults chosen" list and
  not addressed anywhere in `DarkTowerGameDesign.md`.
- **Decision:** `GameEngine` schedules a "walk-back" timer (equal in length to the raid itself)
  when a raid completes; if the player hasn't manually Claimed the Raid Report by the time it
  fires, the engine auto-claims it on their behalf so the squad and rewards aren't stuck
  indefinitely (`GameEngine.ts` `completeRaid`/`completeWalkback`).
- **Status:** **superseded** by design v0.8 §5.3: a raid's clocks include the trip home, there is no
  walk-back, and the squad stays reserved until the player Claims. Removed from the code with the
  clock model.

### Clock turns and Wheel of Fortune

- **Context:** the user replaced the real-time clock with a turn-based clock model (design v0.8 §2).
- **Adopted (user decisions):** 4 named clocks per day; one spin = one clock + one wheel event; the
  wheel event applies after the clock's completions; each week's event defines that week's wheel
  (sector count and weights vary per week) and it's visible to the player; sector kinds are
  Reward, Minion effect, World effect, and Quiet; bad sectors may land on payday; no task queue;
  efficiency upgrades remove one clock each (min 1); sales 3 clocks, instant sale kept; raids
  1–2 clocks with no walk-back; payday due at the last day's Morning with the final spin locked;
  bed deprivation 8 clocks; starting durations as listed in design §4.
  Spin results go to a plain-text Spin Log below the wheel (no result popup), one block per spin,
  with two text colors alternating by in-game day.
- **Prototype defaults (not user decisions):** the per-spin resolution order in design §2.2 beyond
  "event after completions"; one clock = 6 in-game hours for presentation; New Week and Payday
  announcements split into two popups. Converting existing content: raids in world tiers 1–2 take
  1 clock and tiers 3–4 take 2; room upgrades of 5 hours or less take 1 clock and longer ones 2;
  incremental upgrades take 1 clock. Wheel contents (`src/data/wheels.ts`): a standard wheel plus
  dragon, gold, and grim variants picked by weekly event; Week 1 is a fixed "Week of the First
  Spin" event with no gift so the starting inventory stays predictable. The Spin Log keeps the
  last 300 spins. A spin plays in two phases of about 1 s each: the wheel turns freely while the
  drawn time flows to the next clock (timers and progress bars advance), then the engine resolves
  the clock and the wheel slows onto the landed sector, whose log block appears when it stops.
  Forcing a sector is test-only. The Raid Report's Claim button reads "Teleport to the Tower"
  (presentation only; the action is still Claim).
- **Status:** implemented as a prototype default. Open items are in design §12.
