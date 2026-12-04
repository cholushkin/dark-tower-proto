# Dark Tower — Game Mechanics Design

**Version:** 0.8 — Working specification (clock turns and Wheel of Fortune)  
**Genre:** Fantasy time-management / strategy  
**Engine:** Unity  
**Companion:** `dark_tower_config_catalog.md`  
**Scope:** Gameplay rules, interfaces between systems, and designer-configurable mechanics. Art direction, detailed UI layouts, implementation details, and final numerical balance are outside this specification.

Rules stated as facts describe the intended game design. Unresolved questions are listed in **Open Design Decisions**. Explicitly identified **prototype defaults** are not automatically binding on the final design. Illustrative combat formulas are marked **provisional**.

## 1. Premise, Vocabulary, and Core Loop

The player controls the **Dark Lord**, who manages a tower, sends minions to raid individual missions, receives loot and prisoners, develops facilities, trains the army, and pays weekly salaries.

The game is **turn-based**. Time advances only when the player spins the **Wheel of Fortune**; each spin moves time forward by exactly one **clock** and then applies one wheel event (§2).

**Turn loop:** **Plan** (assign raids, training, sales, and upgrades with the minions and resources available now) → **Spin** → **Resolve** (finished activities and the wheel event) → **Adapt** → repeat.

**Progression loop:** Open the **War Room** → Choose a mission and assign a squad → Launch a raid → Open its **Raid Report** popup and **Claim** → Recover, train, and recruit minions → Manage items in the **Storehouse** and purchase upgrades → Unlock World Tiers → Pay weekly salaries.

### 1.1 Tower Rooms

A **Room** is a functional facility inside the tower. Each Room contains its own activities and individually purchased **Upgrades**.

| Room | Purpose |
| --- | --- |
| **Storehouse** | All stored physical items, item filtering, stack sales, storage and selling upgrades |
| **Quarters** | Sleeping beds and automatic recovery from `Tired` |
| **Infirmary** | Treatment beds and automatic recovery from `Injured` |
| **Training Hall** | Manual minion rank training at training stations |
| **Laboratory** | Global minion upgrades and Alchemy |
| **Dungeon** | Prisoner cells, processing, interrogation, and recruitment |
| **War Room** | World Map, full minion roster, raid planning, raid progress, and intelligence upgrades |

There is **no separate Inventory screen**: physical items are managed in the Storehouse, and the full minion roster is in the War Room. There is **no separate World Map screen**: the World Map is part of the War Room.

Rooms have no individual room levels. **Tower Level** is a tower-wide progression value based on hidden XP earned from configured completed upgrades.

### 1.2 Popups

A **Popup** is an overlay for a specific event, action, or report; it is not a standalone Room.

| Popup | Purpose |
| --- | --- |
| **New Week Announcement** | Announce the week's event, its gift if any, and show the week's Wheel of Fortune |
| **Payday Announcement** | Explain that salaries are due before the week's final spin |
| **Payroll** | Display current financial and salary statistics, spins remaining before the week ends, a large **Pay All** button, and **Declare Bankruptcy** |
| **Raid Report** | Show a War Room raid's outcome, item quantities, prisoners, and squad statuses; confirm everything with **Claim** |
| **Victory** | Announce conquest of every mission and the appearance of a portal to another world |
| **Game Over — Bankruptcy** | Show end-of-game statistics and the bankruptcy outcome; reopenable from the persistent HUD Game Over widget |
| **Minion Departure** | Notify the player when minions abandon the tower after prolonged bed deprivation |

The Dark Lord remains present at the tower base. Payday and Game Over have prominent player-facing interaction widgets; the Game Over widget appears on the **left side of the HUD** after defeat.

### 1.3 Starting State and End States

- The game begins with **three minions**; other starting values come from `StartingBalance`.
- **Victory** occurs when every mission on the current world's map has been successfully completed and **Claimed** at least once. Victory opens a portal at the base but does not end play or prevent further raids.
- **Game Over — Bankruptcy** occurs when the player declares bankruptcy because weekly payroll cannot be paid before the week's final spin (§2.5). No further spins are possible, but the player can inspect Rooms.
- Minions can abandon the tower through prolonged bed deprivation. Raids themselves do not kill minions.

## 2. Clocks, the Wheel of Fortune, and Payday

### 2.1 Clocks

- Game time is divided into **clocks**. A day has exactly **four clocks**: **Morning**, **Day**, **Evening**, and **Night**. A week is seven days, so **28 clocks**.
- Every timed activity lasts a whole number of clocks, never less than **1**. Rooms and cards show durations and remaining time with a clock icon and a clock count.
- Time never advances on its own. Between spins, the player can view Rooms, start activities, Claim, sell, buy, and pay without any time passing.
- An activity started between spins counts its first clock on the next spin. An activity of N clocks finishes on the Nth spin after it starts.
- The world has a day/night cycle, a day counter, a week counter, and the current clock of the day.
- The prototype saves locally in the browser. Loading resumes at the saved clock.
- A shared scheduler handles raids, resting, treatment, training, sales, Dungeon processing, Room upgrades, and payday, all counted in clocks.
- **Real-time presentation.** Internally a clock is six in-game hours. A spin may animate those hours passing (minions walking, bars filling, the sky darkening) as a visual aid. No rule depends on any time smaller than a clock, and nothing the player does during the animation can change the result.
- A developer-only debug panel may list ongoing processes, spin repeatedly, and force completion.

### 2.2 The Wheel of Fortune

The **Wheel of Fortune** is the only way to advance time. Its widget is always visible from the HUD, with the **Spin Log** (§2.3) directly below it.

- **One spin = one clock + one event.** Every spin advances time by exactly one clock and then lands on one sector, whose event is applied.
- **Weekly wheel.** Each week has its own wheel. The week's event (§2.4) defines the wheel's sectors, their number, and their weights. The wheel stays the same for the whole week.
- **Visible odds.** The player can inspect the current week's wheel and each sector's chance before spinning.
- **Sector kinds.** A sector is one of:
  - **Reward**: Gold, Crystals, or items. Items go straight to the Storehouse, even beyond capacity, as with weekly gifts.
  - **Minion effect**: a good or bad change to minions, such as clearing `Tired` from every minion or making a random minion `Injured`.
  - **World effect**: a change to villages, raids, or the map, such as a Dragon attack, extra defenders at a village, or a running raid finishing one clock early.
  - **Quiet**: nothing happens.
- Bad sectors may land on any spin, including the week's last day. Because the wheel is visible all week, preparing for its risks is part of planning.

**Spin resolution order.** One spin resolves in this order:

1. Advance one clock.
2. Finish every activity whose last clock this was.
3. If the new clock is **Night**, apply nightfall (§3.2).
4. If the new clock starts a new week, run weekly village recovery (§5.4), switch to the new week's wheel, and show the **New Week Announcement**.
5. If the new clock is the **Morning of the week's last day**, payday becomes due (§2.5).
6. Automatically assign beds and cells.
7. Land on a wheel sector and apply its event.
8. Check bed deprivation departures.
9. Append this spin's entry to the **Spin Log**.

The order among several activities that finish on the same clock remains open (§12).

### 2.3 Spin Log

Spin results are not shown in popups. The **Spin Log** is a plain-text window directly below the Wheel of Fortune widget.

- After each spin, the log appends one text block listing everything that happened during that spin: activities that finished (raids ready to Claim, rest, treatment, training, sales, processing, upgrades), nightfall, weekly recovery, payday becoming due, departures, and the wheel sector and its effect. A Quiet spin with nothing else to report is a single short line.
- Each block is headed with its day and clock, for example `Day 3 · Evening`.
- Earlier blocks stay in the log; the newest block is added at the bottom and scrolled into view.
- All blocks from the same in-game day share one text color. When a new day begins, the color switches to the other of **two alternating colors**, so days are easy to tell apart.
- Popups that need a decision or show more detail (New Week, Payday, Payroll, Raid Report, Interrogation result, Minion Departure, Victory, Game Over) still open as described elsewhere. Their events also appear in the log.

### 2.4 Weekly Events and the New Week Announcement

At the start of each week, the game uses the event scheduled for that calendar week or draws a random event from the unscheduled entries in `weeks.json`. The **New Week Announcement** shows the event's flavor text, any gift, and the week's wheel. Each configured gift goes straight to the Storehouse, even if its stacks take the inventory over capacity.

**Week of the Dragon** is scheduled for Week 3 and grants one Dragon. The random rotation includes **Week of the King**, which grants an Ancient Crown, as well as the Wizard, Hero, and Gold events, which grant an Enchanted Gem, a Steel Sword, and a Golden Cup respectively.

A week's wheel is illustrated below; actual sector lists are content (§12).

| Sector | Kind | Weight |
| --- | --- | --- |
| Quiet | Quiet | 4 |
| Tribute: +30 Gold | Reward | 2 |
| Restful Night: every minion loses `Tired` | Minion effect | 1 |
| Accident: a random idle minion becomes `Injured` | Minion effect | 1 |
| Reinforcements: a random village gains one Rank 1 defender | World effect | 1 |
| Dragon Sighting: a Dragon attacks a village as if used from the Storehouse | World effect | 1 |

### 2.5 Payday

- Payday becomes due at the **Morning of each week's last day**. The game shows the **Payday Announcement**, and the player has that day's **four clocks** to raise the Gold.
- The first three spins of that day are free. The **fourth, final spin of the week** (from that day's Night into the next week's Morning) is **locked until the player presses Pay All**.
- A visible **Payday** widget lets the player reopen **Payroll** while payment is outstanding.
- If the player cannot pay, Payroll offers **Declare Bankruptcy**, which triggers **Game Over — Bankruptcy**. With the final spin locked, this is the only way forward without paying.

### 2.6 Payroll Popup

**Payroll** is the place where the player actually pays weekly salaries. It presents the current figures, not a one-time informational notification:

- Current available **Gold**.
- Total **weekly salary/upkeep** owed, with current population and optionally a Rank breakdown.
- **Spins remaining** before the locked final spin of the week.
- One prominent **Pay All** button and a smaller **Declare Bankruptcy** button.

The coins in the HUD show total weekly upkeep and its Rank breakdown on hover.

Rules:

- Salary is paid in **Gold** and depends on each owned minion's **Rank**.
- Every owned minion counts regardless of condition or current activity. Unrecruited prisoners do not count.
- **Pay All** pays the whole amount in one operation; there are no partial payments.
- **Pay All** is enabled only when available Gold covers the entire amount.
- Closing Payroll without paying lets the player, for example, sell Storehouse items and return. Instant Sale (§4.1) is the way to raise Gold without spending clocks.
- Payment occurs only when the player presses **Pay All**.
- Unclaimed raid rewards do not count as available Gold.

`weekly_salary = sum(rank_data[minion.rank].salary_gold_per_week for each owned minion)`

Normal purchases require sufficient resources and cannot create negative currency balances.

## 3. Minions, Ranks, and Conditions

### 3.1 Ranks

Each minion has a Rank from **1 to 5**. Rank defines weekly salary and the base combat stats `Health`, `Attack`, and `Defense`. The game UI keeps all three combat stats hidden.

| Rank | Name |
| --- | --- |
| 1 | Rookie |
| 2 | Grunt |
| 3 | Raider |
| 4 | Veteran |
| 5 | Captain |

A completed Training Hall session increases Rank by exactly one, using the target Rank's configured base characteristics.

### 3.2 Conditions and Activity

- **`Tired`** prevents starting a raid or training. It may follow raids, training, Dungeon recruitment, and other configured events.
- **`Injured`** also prevents starting a raid or training. Both conditions may coexist.
- Every raid participant becomes `Tired` on Claim. Minions defeated in the battle also become `Injured` (see §5.3).
- Recruited prisoners become `Tired` and have a **50%** chance to become `Injured`.
- At **nightfall**, when a spin enters the **Night** clock, all owned minions receive `Tired`.
- A minion cannot occupy multiple activities simultaneously. A completed raid whose Raid Report has not been Claimed still reserves its squad.
- There is **no task queue**. A busy minion cannot be pre-assigned to a later activity. Activities finish on clock boundaries and the player always acts between spins, so a freed minion is never idle before the player can use it.

Recovery and treatment assignment are automatic. Squad assignment occurs in the War Room; manual training assignment occurs in the Training Hall.

### 3.3 Population, Roster, and Upkeep

The **War Room** displays the entire owned minion roster: one entry/card per minion, showing Rank, conditions, current activity, and raid availability. It also displays total population and aggregate weekly salary. Occupied and unavailable minions remain visible.

The intended design currently has **no confirmed hard population cap**. Sustainable population is constrained indirectly by available recovery beds and the two-day bed-deprivation rule. A prototype-specific recruitment cap based on Quarters beds is documented as an **open design decision**, not an adopted rule (§12).

## 4. Rooms and Their Activities

### 4.1 Storehouse

The **Storehouse** manages physical items, stacks, available capacity, item use, and sales.

**Storage:**

- Treasures and ordinary Items share **one pool of Storehouse storage slots**.
- Each item **stack** occupies one slot; its maximum number of copies is `max_stack_size`.
- Example maximum stack sizes: **Golden Cup: 5**, **Cow: 1**, **Cobblestone: 30**.
- The `treasure` tag supplies the **Treasures** filter; other physical items appear under **Items**. Both filters display the same storage pool.
- An item definition has an ID, tags, `max_stack_size`, and a configured per-copy `base_value_gold`.
- Identical copies may occupy multiple stacks. Items may be sold or consumed as costs for upgrades.
- Loot that cannot fit during Claim is **silently discarded** under the ordered acceptance rule (§6.2).
- **Gold and Crystals** are currencies shown in the HUD; they do not occupy Storehouse slots.

**Item use**

- Items with an activation effect show **Use** in the Storehouse. A successful use consumes one copy and frees the slot when the stack is empty.
- **Dragon** chooses a random available village with at least two defenders and leaves its weakest defender alive. A popup names the village. The village's rewards and mission completion follow the normal raid and Claim flow. If there is no eligible village, the player keeps the Dragon.

**Sales:**

- Any physical item can be sold for Gold, one **entire stack** at a time.
- **Normal Sale:** the selected stack is removed/reserved **immediately** when the sale starts. Multiple normal sales may run concurrently. The full Gold value is credited only on sale completion.
- A normal sale takes **3 clocks**, regardless of stack size. Each Sale Efficiency upgrade removes one clock: **3 → 2 → 1**.
- **Instant Sale:** immediately credits `floor(0.5 * full_stack_value_gold)` Gold and takes no clocks.
- Sale Efficiency applies to **newly started** sales. A sale already in progress keeps its duration when an upgrade finishes.

**Upgrades:**

- **Storage Capacity:** each purchase adds a configured number of Storehouse slots after its construction duration.
- **Sale Efficiency I–II:** each reduces normal sale duration by one clock, to a minimum of 1.

### 4.2 Quarters

Quarters supplies beds for automatic recovery from `Tired`.

- An idle, eligible minion with `Tired` is automatically assigned to a free Quarters bed unless `Injured` requires Infirmary treatment first.
- Rest takes **1 clock**, clears `Tired`, and releases the bed. A minion who rests through Night wakes up rested in the Morning.
- Daytime rest accommodates minions who become Tired after raids, training, recruitment, or other events.
- At nightfall, every owned minion becomes `Tired`, and eligible idle minions are automatically assigned beds.
- **Bed queue:** free beds are assigned to the **longest-waiting idle, eligible** minion first.
- **Bed deprivation:** a minion who remains **idle and conditioned** without a suitable bed for **more than 8 clocks** (two days) leaves the tower. The timer runs only while the minion is idle and waiting for the needed bed; time spent in an occupied activity (such as a raid or training) does **not** count. A departure popup reports affected minions.
- **Extra Bed:** each completed purchase adds exactly one Quarters bed after 1 clock of construction. The first extra bed costs 100 Gold. Each subsequent bed costs twice as much as the previous one.

### 4.3 Infirmary

Infirmary automatically treats injured minions.

- Any idle minion with `Injured` is assigned to an available **Treatment Bed**, with **strict priority over Quarters** when both `Injured` and `Tired` are present. Such a minion cannot be assigned to Quarters while still Injured.
- **Treatment bed queue:** assign available beds to the **longest-waiting idle, eligible** injured minion first.
- Treatment starts at **3 clocks**. Each Treatment Efficiency upgrade removes one clock: **3 → 2 → 1**.
- Tired patients rest during treatment. Rest takes **1 clock**, as in Quarters, and clears `Tired` while treatment continues.
- Treatment completion clears `Injured`, clears any remaining fatigue, and frees the bed.
- **Extra Treatment Bed:** each completed purchase adds one bed after 1 clock of construction. The first extra treatment bed costs 100 Gold. Each subsequent treatment bed costs twice as much as the previous one.
- **Treatment Efficiency I–II:** each reduces treatment duration by one clock for newly started treatment, to a minimum of 1.

The 8-clock deprivation limit follows the same **idle and conditioned** eligibility principle when an appropriate treatment bed is unavailable. Details of interactions with multiple simultaneous condition changes remain a scheduler implementation decision.

### 4.4 Training Hall

Training Hall increases Rank through **manual assignments**.

- The player assigns an eligible minion to an available **Training Station**.
- One completed session advances Rank by **exactly one**.
- Cost is configured separately for each Rank transition. Every training lasts **4 clocks**; only Training Efficiency upgrades shorten it.
- Training may start only when the target transition upgrade has been acquired through interrogation and completed, including Rookie→Grunt (1→2).
- Minions with `Tired` or `Injured` cannot start training.
- A trained minion becomes `Tired` and can automatically recover in Quarters.

**Upgrades:**

- **Extra Training Station:** each completed upgrade adds one station after 1 clock of construction.
- **Advanced Training:** sequentially unlocks Rank transitions: 1→2, then 2→3, then 3→4, then 4→5.
- **Jiu-Jitsu:** once completed, gives each minion attack a chance to kill its target instantly. Configure a base chance at Rank 1 and an additive bonus for each rank above it. Discover it by interrogating a prisoner from Thornwall Garrison in Tier 2.
- **Training Efficiency I–III:** each removes 1 clock from training (4 → 3 → 2 → 1, minimum 1). Each requires the previous one. A completed upgrade does not change trainings already running.

### 4.5 Laboratory

Laboratory provides ordinary upgrades with **permanent, global** effects and an **Alchemy** area.

- **Improved Weapons**, **Improved Armor**, and **Fury Spell** use the same acquisition, requirement, cost, construction, completion, and XP rules as every other upgrade (§8.2).
- Different Laboratory upgrades can run concurrently, including alongside Laboratory Tier Unlock and upgrades in other rooms. The same upgrade cannot be started twice while running or after its one-time completion.
- **Laboratory Tier Unlock** sequentially unlocks eligibility for higher-tier upgrades. Tier is a configured requirement, not a separate research scheduler.
- Upgrade durations come directly from configuration, in clocks. Laboratory has no efficiency upgrades or research-speed multiplier.
- Combat upgrades grant additive bonuses to all minions on completion (§8.3).
- All upgrades use the common header cards, with their own progress and remaining clocks. Room parameters show Laboratory tier and active upgrade count.

**Alchemy** shows two empty input slots and one output slot: **element + element = result**. This is a non-interactive placeholder for future element combination. Recipes, item selection, consumption, and crafting are not implemented.

### 4.6 Dungeon

Dungeon holds prisoners captured during raids and processes them automatically.

- One prisoner occupies one **Cell**.
- Prisoners enter the Dungeon on Raid Report **Claim**, sorted by **descending Rank (highest first)** before assigning free cells. Excess prisoners are lost.
- Processing/torture starts automatically when a prisoner enters a cell.
- Processing takes **2 clocks**, or **3 clocks** for Rank 4–5 prisoners. Each **Torture Efficiency** upgrade removes one clock, to a minimum of 1.

When processing finishes, the prisoner stays in their cell and a **Claim** button appears under their card. Completion freezes the discovery and the recruitment/death, injury, and ransom rolls. Claim checks current discovery ownership and bed capacity, applies one result, frees the cell, and opens an **Interrogation result popup** describing what happened. Continue, Close, or Escape dismisses the popup. The unread popup result persists through reload and cannot be overwritten by another Claim.

Each mission defines a `prisoners` list. Each entry specifies a fixed **Rank** and **captureChance** (a fraction from 0 to 1), with optional `upgradeIds` and `revealLocationId`. Entries roll independently when weekly village rewards are generated. Captured definitions travel through the raid report into the Dungeon. Interrogation uses the following reward order.

1. **Discovery.** At completion, pick one upgrade uniformly from the distinct, unacquired IDs in the prisoner's pool. If the pool has no eligible upgrades, try the configured secret location. An upgrade reward makes its card available for paid construction. Effects and XP apply on construction completion. A location reveal is recorded in the log and the revealed-location set.
2. **Recruit or die:** if no new discovery remains, roll **50% recruitment / 50% death**. Death ends the chain without any reward. Recruitment needs total owned population below total Quarters beds at Claim. A recruit retains Rank, becomes `Tired`, and has a **50%** chance of `Injured`; automatic recovery/treatment follows.
3. **Ransom:** if recruitment wins but no population capacity remains, receive a rank-based amount of Gold and release the prisoner. The provisional formula is **25 × Rank Gold, randomized by ±10% and rounded to a whole Gold**.

- Claim rechecks ownership. If the selected upgrade was acquired while the result was waiting, try the prisoner's unrevealed secret, then the stored fallback. If a selected secret was already revealed, use the stored fallback. Claim and reload preserve all rolls made at completion.
- Waiting, processing, and finished-unclaimed prisoners all occupy cells. Highest Rank is admitted first when a raid report is claimed; overflow is lost.
- In Tier 1, Millbrook guarantees a prisoner with Rookie→Grunt training and Fallow Creek guarantees one with Add Bed. Stonebridge's prisoner can reveal Improved Weapons or Improved Armor. Oakhollow's prisoner can reveal Add cell, Torture Efficiency I, or Storage Shelves I. In Tier 2, Ravenswood has separate prisoners for upgrades and the Thornwall secret, and Thornwall guarantees a prisoner with Grunt→Raider training.
- Every current upgrade, including repeatable upgrades, is available in the first two tiers of World 1A. Alternate missions carry the same upgrade pool as the active mission in their group.

**Dungeon upgrades:** The repeatable Add cell upgrade adds one cell per completed purchase after 1 clock of construction. Torture Efficiency reduces processing duration by one clock per level. Recruitment Efficiency upgrades have been removed because recruitment/death now uses the fixed 50/50 split.

**Prototype-only population policy:** recruitment checks `minions.length < bedCount()` on Claim. A successful recruitment roll without capacity yields ransom. Whether to retain the bed-based hard population cap in the final game remains open (§12).

### 4.7 War Room

The **War Room** is the home for **both** the full minion roster and the **World Map**. The player can inspect all minions, select a mission, assemble an eligible squad, see raid progress, and open the Raid Report popup. Neither the roster nor the World Map is a separate screen.

Two independent upgrade series improve mission information:

- **Enemy Intelligence** I reveals defender counts and the rank breakdown of the active garrison. The first attack on a village also reveals its active defender count beneath the map flag. Enemy Intelligence II reveals the village's current weekly Gold and Crystal stock.
- **Loot Intelligence:** upgrades progressively reveal possible loot item types, resources, and estimated drop probability ranges. Early levels may conceal item types entirely.

The War Room always displays the configured raid duration in clocks.

## 5. War Room World Map, Mission Progression, and Raids

### 5.1 World Tiers and Map Presentation

- The World Map appears **inside the War Room**.
- The current presentation lists **World Tiers as grouped sections**, with their individual missions. Literal concentric rings are **not required**; the grouped layout is a presentation simplification that changes no gameplay rules.
- Each game randomly picks one enabled mission per configured group in the current world. Groups with no enabled missions are skipped. The picks are saved with the game and persist through weekly recovery.
- The first populated World Tier is available from the start.
- A tier unlocks when **every selected mission in the preceding populated tier** has been successfully **Claimed** at least once.
- A mission's first successful Claim adds a permanent **green checkmark**.
- The player wins the current world after every selected mission has been successfully Claimed at least once.
- Dungeon secrets may eventually reveal or unlock particular map locations and influence configured events. The prototype only logs location reveals; they do not change visibility or bypass tier requirements.

### 5.2 Mission Selection and Visibility

The War Room map marks each mission's progression and raid status:

| State | Meaning |
| --- | --- |
| `LOCKED` | Mission is not currently accessible |
| `AVAILABLE` | Eligible to start a raid |
| `RUNNING` | Raid active; the mission marker/card shows its progress bar |
| `COMPLETED_UNCLAIMED` | Raid finished; **Raid Report** awaits Claim |
| `COOLDOWN` | This village was successfully raided this week; it recovers next week |
| `COMPLETED_ONCE` | Permanent first-success checkmark, shown alongside current raid/availability status |

Opening a mission on the War Room map displays its details, intelligence, duration, and squad/raid controls. The minion roster supplies squad candidates; only eligible minions can be assigned.

### 5.3 Raid Rules

- A squad is assigned to **one specific mission**.
- Participants must be available and have neither `Tired` nor `Injured`.
- Multiple raids may run concurrently on **different missions**.
- A minion can participate in only one occupied activity at a time.
- Each mission defines `defenderRanks`, with one rank per defender. For example, `[1, 1, 1]` is a garrison of three Rank 1 defenders. Runtime village state tracks the surviving ranks and the current week's rewards.
- Each mission's `durationClocks` is fixed: **1 clock** for near villages and **2 clocks** for far ones. The battle resolves when the raid's last clock ends, regardless of squad size, ranks, upgrades, or the number of battle turns. Weather is location flavor.

#### Battle simulation

Each unit starts at its rank's full `Health`. Both sides use their rank's configured `Attack` and `Defense`. The attackers also receive their completed Laboratory bonuses when the battle begins.

1. Every unit alive at the start of the turn independently picks a random living opponent. Multiple units can pick the same target.
2. Each hit deals `max(1, attacker.Attack - target.Defense)` damage. A successful Jiu-Jitsu roll instead deals damage equal to the target's remaining Health.
3. Sum each unit's incoming damage and subtract it from that unit's `Health` simultaneously.
4. Eliminate units at `Health <= 0`. They still attack on the turn they are defeated and take no part in subsequent turns.

The attackers win as soon as every defender is defeated, including if both sides are wiped out on the same turn. The defenders win if every attacker is defeated and at least one defender survives. An undefended village gives a nonempty squad an immediate victory when the raid's last clock ends.

For example, Rank 1 units with `Health = 5`, `Attack = 5`, and `Defense = 5` deal 1 damage per hit. If three attackers pick the same defender and the three defenders each pick a different attacker, the targeted defender falls to 2 Health and each attacker falls to 4. All six units act in the second turn.

#### Raid outcome

Victory reserves the entire launch-week reward stock for Claim. Defeat awards no rewards and leaves the surviving defender ranks eligible for another battle. Surviving defenders begin each new battle at full Health. Defeated defenders rejoin the garrison at weekly recovery.

The raid's duration includes the trip home; there is no separate walk-back. The Raid Report is ready on the spin that finishes the raid, and the squad stays reserved until the player Claims it. All raiders return Tired, and defeated minions also need Infirmary treatment.

### 5.4 Repeat Attacks and Weekly Village Recovery

A mission can be launched when all conditions are met:

1. Its World Tier and mission-specific prerequisites permit access.
2. It has no raid currently `RUNNING` or `COMPLETED_UNCLAIMED`.
3. It has not been successfully raided in the **current in-game week**.

After a failed report is Claimed, the village can be attacked again that week with available minions. There is no retry limit or fee. Raid clocks, rest, and injury recovery are the costs of failed attacks and dividing the army.

At each new week, every village restores its configured defender ranks and rolls a fresh stock of Gold, Crystals, items, and prisoners. Successful villages become available again. Permanent completion checks and tier unlocks remain recorded, including after the Victory popup.

A raid snapshots the launch week's active defender ranks and rewards. An old-week raid resolves against this snapshot. Claim processes the reserved rewards and records permanent completion on victory. The new week's village keeps its own defenders, rewards, and cooldown. An unresolved raid or report reserves its squad and village through weekly recovery until Claim.

## 6. War Room Raid Report Popup and Claim

**Raid Report** is a popup opened from the corresponding mission in the **War Room**, and uses the same interface for successful and failed raids.

- A finished raid appears as `COMPLETED_UNCLAIMED` until Claim.
- The popup displays mission information, cumulative defender losses for the raid's week, weekly recovery timing, rewards found, and the participating minions' conditions. Old-week reports identify their week separately from the village's current state. Loot and prisoners form adjacent collections, followed by squad information.
- Closing the popup without Claim does not credit rewards, free minions, or complete the mission.
- One **Claim** action confirms the entire outcome, even when the raid failed.

### 6.1 Rewards Found

Weekly rewards come from mission configuration. The report groups discovered items by type and shows the full quantity of each. On victory, all generated currencies, items, and prisoners go through Claim.

### 6.2 Claim Resolution

On pressing **Claim**:

1. Credit discovered **Gold and Crystals** if the raid succeeded.
2. Transfer all discovered physical items into the **Storehouse**, grouped by item type in discovery order. Fill matching partial stacks and use free Storehouse slots as needed. Silently discard any copies that cannot fit.
3. Sort captured prisoners **highest-to-lowest Rank**, assign them automatically into available Dungeon cells, and discard any excess.
4. Apply the returning minions' `Tired` / `Injured` conditions and release the entire reserved squad.
5. On a first successful Claim, permanently mark the mission as completed, unlock the next World Tier when eligible, and trigger the **Victory popup** if every mission on the map has been successfully Claimed.
6. Preserve a successful current-week village's cooldown. A failed Claim permits another raid.

On **failure**, Claim still releases the squad and updates mission state, but credits no rewards. Defender losses have already been applied when the raid resolved. Repeated Claim attempts cannot award anything twice.

## 7. Physical Items and Economy

All physical items belong to **Storehouse storage** and are represented by item types and stacks, not by a standalone Inventory system or screen.

- **Treasures** are items bearing the `treasure` tag, not a separate resource class.
- **Items** and **Treasures** are Storehouse filters that share the same stack capacity.
- Each stack uses one Storehouse slot; `max_stack_size` controls the number of copies in it.
- Selling removes/reserves the full chosen stack at sale start. Concurrent normal sales (3 clocks, reducible to 1) are permitted, and instant sales receive the rounded-down half-value immediately.
- Item consumption for configured costs, full-value normal sales, upgrades, and other transactions obey resource-availability rules.
- Gold and Crystals are displayed globally in the HUD and never occupy storage slots.

## 8. Tower Level, Upgrade Effects, and Acquisition

### 8.1 Tower Experience

The tower has one **Tower Level** derived from cumulative **Tower XP**.

- XP is a **hidden progression score**, not a spendable currency or a separate HUD balance.
- Configured upgrades can award specified XP values **on completion**, never on purchase/start.
- The `towerXpThresholds` entries are **cumulative total-XP thresholds**, not per-level increments.
- Reaching a new level **logs a message**. Tower Level itself currently gives **no gameplay unlocks or bonuses**.

### 8.2 Upgrade Acquisition, Requirements, and Concurrent Work

- An upgrade is acquired separately from construction. Upgrade pickups and rewards make its definition available; they do not grant its effect, spend its construction cost, or award XP.
- New games start with **no upgrades acquired** in any room, including repeatable beds/stations and the first training transition. Prisoner interrogation rewards are the acquisition source for current content. Undiscovered upgrade cards are hidden; the room explains how to unlock them. Starting room capacities remain available. Unseeded upgrades remain undiscoverable until assigned to a mission prisoner.
- A pickup item identifies the upgrade it unlocks. Claim learns discovered pickups directly without occupying Storehouse space. Duplicate pickups do not stack effects or grant XP. Repeatable upgrades stay available for subsequent purchases after one acquisition.
- Each upgrade defines cost, duration, requirements, and effect. Ordinary upgrades take **1–2 clocks** to construct; repeatable beds, treatment beds, stations, and cells take **1 clock**. Acquired upgrades still require affordability and all configured conditions before construction can start.
- Requirements form serializable condition trees: **all**, **any**, and **not** combine completed/acquired upgrades, numeric game-state conditions, named progression flags, successful mission Claims, and held item quantities. Item requirements check possession; they do not consume items. Requirements are checked at start; later changes do not cancel running construction.
- Supported numeric conditions compare Tower Level, Laboratory tier, Gold, Crystals, or minion count using equality, minimum, or maximum thresholds. New metrics can extend the evaluator without changing the tree structure.
- **Different upgrades may run concurrently in every room, including Laboratory.** Only duplicate construction of the same upgrade is blocked. Sequential series retain their prerequisites.
- Effects and configured Tower XP apply on completion. One-time upgrades cannot be rebuilt. Repeatable upgrades increase their level and use their configured next cost/duration.
- Existing timed processes keep their scheduled end clocks; newly completed speed upgrades affect future starts.
- **Efficiency upgrades** (Sale, Treatment, Torture) each remove **one clock** from their activity's duration. No activity can be reduced below 1 clock.
- Examples include storage, beds, cells, stations, treatment/sale/training/Dungeon efficiency, training and Laboratory-tier unlocks, War Room intelligence, and global Attack/Defense bonuses.

### 8.3 Upgrade Effect Combination

Each completed combat upgrade adds its configured modifier to the corresponding minion stat. Bonuses to the same stat add together.

## 9. Victory, Portal, and Bankruptcy

### 9.1 Victory Popup and Post-Victory Play

- On the **first successful Claim that completes every mission** on the War Room's current-world map, show the **Victory** popup.
- The message celebrates conquest of this world and reveals that **another world awaits**.
- A **portal appears at the tower base** as the entry point toward another world.
- **Victory does not end the game.** The player can keep managing the tower and raiding previously completed missions when their weekly cooldown permits.
- The rules for entering and progressing through the new world are not yet specified.

### 9.2 Game Over — Bankruptcy Popup

- Bankruptcy occurs when the player presses **Declare Bankruptcy** in Payroll because the weekly payroll cannot be paid. Payroll is due before the week's final spin, which stays locked until payment (§2.5).
- The game ends permanently: the Wheel of Fortune can no longer be spun, all ongoing processes stay where they are, and normal gameplay progression cannot resume.
- The **Game Over — Bankruptcy** popup shows end-of-game statistics and clearly communicates the reason for defeat.
- The popup may be dismissed so the player can **inspect Rooms and existing game state**. This inspection does not allow spinning, and the player **cannot buy upgrades or make purchases** after Game Over.
- A large persistent **Game Over** widget appears on the **left side of the HUD**, styled/functioning as a counterpart to the Payday widget.
- Clicking that widget **reopens the Game Over popup** at any time while inspecting the frozen tower.

## 10. Configuration and Runtime Ownership

The Unity game uses designer-authored configuration for Ranks, items, starting balance, missions, World Tiers, upgrades, intelligence, Tower XP thresholds, weekly flavor messages, economy, Dungeon outcomes, and global formulas. The accompanying **Configuration Catalog** defines these contracts.

**Static configuration** defines rules, values, thresholds, and probabilities. **Runtime state** tracks Gold/Crystals, owned minions and their conditions, Quarters/Infirmary bed occupancy and idle-wait times, Storehouse stacks and concurrent sales, Dungeon prisoners, frozen fallback rolls and unread interrogation result, revealed secret IDs, the current week/day/clock, the current week's wheel, the Spin Log entries, running activities with their end clocks, raids and discoveries, Claims, completed mission checks, acquired/completed upgrades and requirement flags, total Tower XP/Level, payday due/payment state and whether the week's final spin is locked, current world victory and portal state, and permanent Bankruptcy state.

The catalog may require a corresponding update to reflect the new decisions; this revision changes the **game design specification** only.

## 11. Provisional Balancing Formulas

Dungeon resolution follows the ordered discovery → recruitment/death → ransom chain in §4.6. The recruitment/death split is 50/50. Ransom uses `round(25 × Rank × random(0.9, 1.1))` Gold. Processing takes 2 clocks, or 3 clocks for Rank 4–5 prisoners, minus one clock per Torture Efficiency level, to a minimum of 1. Ransom and processing constants are provisional.

## 12. Open Design Decisions

The following decisions remain unresolved. Decisions settled in v0.7 and v0.8 are incorporated into their gameplay sections above.

- **Population cap — final-game decision required:** The **prototype** limits total owned population to the number of Quarters beds, checked on Claim of a Dungeon recruitment result. A surviving prisoner who would exceed `bedCount()` pays ransom and is released. The **intended game design has not adopted this rule**. Decide whether to enforce this hard cap in the real game or rely solely on the existing two-day bed-deprivation/attrition mechanic.
- **Dungeon secrets and events:** Define exact secrets, event types, location unlock effects, and how these interact with tier prerequisites.
- **Dungeon probability balancing:** Finalize ransom amounts and the processing-duration formula by Rank and Torture Efficiency; the current recruitment/death split is fixed at 50/50.
- **World Map intelligence and availability:** Define detailed reveal rules across upgrade levels, event/secret visibility, and mission-specific prerequisites beyond tier completion.
- **Another world:** Define what entering the base portal does, the structure of later worlds, and whether/how progression and minion/tower state carry across.
- **Same-clock completion order:** The per-spin order of clock advance, completions, nightfall, weekly recovery, payday, auto-assignment, wheel event, and departures is fixed in §2.2. Still open: the order among several activities (raids, upgrades, treatment, rest, sales, processing) that finish on the same clock, and how that interacts with bed assignment.
- **Wheel content:** Author the sector list and weights for each weekly event, the full catalog of Reward, Minion, and World effects, and how many sectors a wheel may have. Decide whether a World effect can target a raid in progress.
- **Raid distance:** Decide which missions are near (1 clock) and which are far (2 clocks).
- **Recovery edge cases:** Clarify how wait time is preserved/reset across changes of condition, bed eligibility, or already-running recovery; the general idle-only deprivation rule and longest-waiting priorities are fixed.
- **Balance and data:** Finalize numerical costs, starting capacities, XP awards and thresholds, rank stats, garrison composition, raid durations, upgrade bonuses, prisoner distributions, training prices, and the distribution of prisoner upgrade rewards.
