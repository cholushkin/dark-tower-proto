import { buildInterrogationResultViewModel } from './src/ui/screens/interrogation-result/InterrogationResultAdapter';
import type { PrisonerDef } from './src/data/types';
import { buildDungeonViewModel, handleDungeonAction } from './src/ui/screens/dungeon/DungeonAdapter';
import { buildRaidReportViewModel, handleRaidReportAction } from './src/ui/screens/raid-report/RaidReportAdapter';
import { playbackRounds } from './src/ui/screens/battle-visualization/BattlePlayback';
import { buildStorehouseViewModel, createStorehouseUiState, handleStorehouseAction } from './src/ui/screens/storehouse/StorehouseAdapter';
import { buildTrainingHallViewModel, createTrainingHallUiState, handleTrainingHallAction } from './src/ui/screens/training-hall/TrainingHallAdapter';
import { buildQuartersViewModel } from './src/ui/screens/quarters/QuartersAdapter';
import { buildInfirmaryViewModel } from './src/ui/screens/infirmary/InfirmaryAdapter';
import { buildNewWeekViewModel, handleNewWeekAction } from './src/ui/screens/new-week/NewWeekAdapter';
/**
 * Headless end-to-end smoke test for the Dark Tower prototype engine (no DOM/browser needed).
 * Run with `npm run selftest`. Throws (non-zero exit) on the first failed assertion.
 */
import { CONFIG } from "./src/data/config";
import weeksData from "./src/data/weeks.json";
import { GameEngine } from "./src/engine/GameEngine";
import { GameState } from "./src/model/GameState";
import { canLaunchRaid, initializeVillages, missionDef, recoverVillages, resolveRaid } from "./src/systems/world";
import { admitPrisoner, assignCells, freeCells } from "./src/systems/dungeon";
import { assignBeds } from "./src/systems/recovery";
import { nextCost, nextDuration } from "./src/systems/incrementalUpgrades";
import type { Process, RaidProcess, RaidReportDraft } from "./src/model/types";

import { requirementFailure } from "./src/systems/upgradeRequirements";
import { upgradePurchaseFailure, completeUpgrade } from "./src/systems/upgrades";
import { buildLaboratoryViewModel } from "./src/ui/screens/laboratory/LaboratoryAdapter";
import { buildFixedUpgradeViewModels } from "./src/ui/screens/shared";
import type { UpgradeRequirement, UpgradeDef } from "./src/data/types";

import { deserializeGame, serializeGame, saveGame, loadGame } from "./src/systems/save";
import { buildWarRoomViewModel, createWarRoomUiState, handleWarRoomAction } from "./src/ui/screens/war-room/WarRoomAdapter";
import { hasWonGame } from "./src/ui/screens/victory/VictoryAdapter";
import { clocksToHours } from "./src/systems/clock";
import { currentWheel } from "./src/systems/wheel";

let passed = 0;
function check(condition: boolean, message: string): void {
    if (!condition) throw new Error(`FAILED: ${message}`);
    passed++;
    console.log(`  ok: ${message}`);
}

function findProcess(engine: GameEngine, type: Process["type"]): Process {
    const p = engine.state.processes.find(x => x.type === type);
    if (!p) throw new Error(`expected an active '${type}' process`);
    return p;
}

const CLOCK = CONFIG.constants.clockHours;

/** Spins on the Quiet sector so random wheel events never interfere with a scenario. */
function spinQuiet(engine: GameEngine, count = 1): void {
    for (let i = 0; i < count; i++) {
        if (!engine.spin({ sectorId: "quiet" })) throw new Error(`spin ${i + 1} of ${count} was blocked: ${engine.spinBlockReason}`);
    }
}

console.log("== Dark Tower prototype self-test ==\n");

// --- 1. Initial state ---
console.log("[1] Initial state");
{
    const engine = new GameEngine();
    check(engine.state.minions.length === 3, "starts with 3 minions");
    check(engine.state.gold === CONFIG.startingBalance.gold, "starts with configured gold");
    check(engine.state.missionState("t1_millbrook") === "AVAILABLE", "tier-1 mission is available at start");
    check(engine.state.missionState("t2_ravenswood") === "LOCKED", "tier-2 mission is locked at start");

    check(engine.state.usedSlots() === CONFIG.startingItems.length, "starting items occupy exactly one stack each");
    check(engine.state.usedSlots() <= engine.state.storageSlots(), "starting inventory respects Storehouse capacity");
    for (const starting of CONFIG.startingItems) {
        const stack = engine.state.stacks.find(s => s.itemId === starting.itemId);
        check(!!stack && stack.count === starting.count, `starting stock includes ${starting.count}x ${starting.itemId}`);
    }
    const treasureStack = engine.state.stacks.find(s => s.itemId === "golden_cup")!;
    const goldBeforeInstantSale = engine.state.gold;
    check(engine.instantSale(treasureStack.id), "a starting treasure stack can be sold immediately");
    check(engine.state.gold > goldBeforeInstantSale, "instant-selling starting stock pays out gold");
}

// --- 2. Room upgrade purchase + construction ---
console.log("\n[2] Storehouse upgrade");
{
    const engine = new GameEngine();
    const before = engine.state.storageSlots();
    engine.acquireUpgrade("sh_storage_1");
    check(engine.buyUpgrade("sh_storage_1"), "can start Storage Shelves I");
    check(engine.state.logLines.at(-1) === "Storehouse starts upgrade: Storage Shelves I (+2 storage slots).", "construction logs the room and capacity increase");
    check(!engine.buyUpgrade("sh_storage_1"), "cannot buy the same upgrade twice while building");
    const process = findProcess(engine, "upgrade");
    engine.forceCompleteProcess(process.id);
    check(engine.state.logLines.at(-1) === "Storehouse ends upgrade: Storage Shelves I (+2 storage slots).", "completion logs the applied effect");
    check(engine.state.purchasedUpgrades.has("sh_storage_1"), "upgrade marked purchased after completion");
    check(engine.state.storageSlots() === before + 2, "storage capacity increased by configured amount");
    check(engine.state.towerXp === 5, "tower XP awarded on upgrade completion");
}

// --- 3. Raid lifecycle: launch -> complete -> report -> claim ---
console.log("\n[3] Raid lifecycle");
{
    const engine = new GameEngine();
    const squad = engine.state.minions.map(m => m.id);
    const durationClocks = missionDef("t1_millbrook").durationClocks;

    check(engine.launchRaid("t1_millbrook", squad), "raid launches with the full starting squad");
    check(engine.state.missionState("t1_millbrook") === "RUNNING", "mission is RUNNING once launched");
    check(!engine.launchRaid("t1_stonebridge", squad), "squad already on a raid cannot launch a second one");

    const raidProcess = findProcess(engine, "raid");
    check(raidProcess.endHour - raidProcess.startHour === durationClocks * CLOCK, "raid timer uses the configured clocks");
    engine.state.rng = () => 0;
    spinQuiet(engine, durationClocks - 1);
    check(engine.state.missionState("t1_millbrook") === "RUNNING", "battle waits for the configured raid clocks");
    spinQuiet(engine);
    check(engine.state.spinLog.at(-1)!.lines.some(line => line.includes("Raid on Millbrook Village")), "the Spin Log reports the finished raid");

    check(engine.state.missionState("t1_millbrook") === "COMPLETED_UNCLAIMED", "mission awaits Claim after raid completes");
    const draft = engine.state.pendingReports.get("t1_millbrook")!;
    check(draft !== undefined, "a raid report draft exists");
    check(draft.success && draft.defendersRemaining === 0, "attackers win when every defender is defeated");
    check(buildRaidReportViewModel(engine, draft.missionId)?.claim.label === 'Teleport to the Tower', 'a victory report offers Teleport to the Tower');
    check(squad.every(id => engine.state.findMinion(id)!.activity.type === "raid"), "squad stays reserved until Claim");

    const warRoom = createWarRoomUiState();
    const missionPin = () => buildWarRoomViewModel(engine, warRoom).missions.find(pin => pin.id === draft.missionId);
    spinQuiet(engine, 4);
    check(missionPin()?.state === 'reportReady' && engine.state.pendingReports.has(draft.missionId),
        'the report waits for Claim; there is no walk-back or auto-claim');
    const openedReports: string[] = [];
    const nav = { openRaidReport(id: string) { openedReports.push(id); } };
    handleWarRoomAction(engine, warRoom, { type: 'missionSelected', missionId: draft.missionId }, nav);
    handleWarRoomAction(engine, warRoom, { type: 'raidRequested', missionId: draft.missionId }, nav);
    check(openedReports.join(',') === [draft.missionId, draft.missionId].join(',') && engine.state.pendingReports.has(draft.missionId),
        'the return marker and View Report open the same pending report');

    const goldBefore = engine.state.gold;
    const crystalsBefore = engine.state.crystals;
    check(engine.claimReport("t1_millbrook"), "Claim succeeds");
    check(engine.state.gold === goldBefore + draft.goldFound, "Claim credits exactly the discovered gold");
    check(engine.state.crystals === crystalsBefore + draft.crystalsFound, "Claim credits exactly the discovered crystals");
    check(squad.every(id => engine.state.findMinion(id)!.activity.type !== "raid"), "squad released from raid reservation after Claim");
    check(squad.every(id => engine.state.findMinion(id)!.tired), "every participant becomes Tired after a raid");
    check(engine.state.everClaimedMissions.has("t1_millbrook"), "mission marked as ever-claimed");
    check(engine.state.missionState("t1_millbrook") === "COOLDOWN", "mission enters weekly cooldown after claim");
    check(!engine.state.pendingReports.has("t1_millbrook"), "pending report cleared after Claim");
    check(missionPin()?.state === 'completed' && missionPin()?.progress === undefined, 'claiming clears the return marker');
}

// --- 4. Claim resolution: loot stacking and prisoner intake (synthetic draft, RNG-independent) ---
console.log("\n[4] Claim resolution — loot stacking and prisoners");
{
    const engine = new GameEngine();
    engine.state.stacks = []; // isolate from starting inventory; this test asserts exact stack-splitting counts
    const squad = engine.state.minions.slice(0, 1).map(m => m.id);
    const minion = engine.state.findMinion(squad[0])!;
    minion.activity = { type: "raid", missionId: "t1_millbrook" };

    const draft: RaidReportDraft = {
        missionId: "t1_millbrook", success: true, squad,
        goldFound: 42, crystalsFound: 3,
        lootCopies: ["golden_cup", "golden_cup", "golden_cup", "golden_cup", "golden_cup", "golden_cup", "cobblestone"],
        prisonersFound: [1, 3].map(rank => ({ rank })),
        injuredMinionIds: [],
    };
    engine.state.pendingReports.set("t1_millbrook", draft);

    const report = buildRaidReportViewModel(engine, draft.missionId)!;
    check(report.loot.length === 2, "report shows one tile per item type");
    check(report.loot.map(item => item.stack?.label).join(',') === '× 6,× 1', "report shows the full quantity found for each item");

    const legacySave = JSON.parse(serializeGame(engine.state));
    legacySave.version = 1;
    const legacyReport = legacySave.state.pendingReports[draft.missionId];
    delete legacyReport.injuredMinionIds;
    Object.assign(legacyReport, { carryLimit: 1, selection: { golden_cup: 1 }, injuryRolls: { [squad[0]]: 1 } });
    const migrated = new GameEngine(deserializeGame(JSON.stringify(legacySave))!);
    check(migrated.claimReport(draft.missionId) && migrated.state.stacks.filter(s => s.itemId === 'golden_cup').reduce((n, s) => n + s.count, 0) === 6,
        'a saved victory grants every found copy after migration');
    check(migrated.state.minions[0].injured, 'a saved report retains its existing injury results');

    const cellsBefore = freeCells(engine.state);
    let closed = false;
    handleRaidReportAction(
        engine, draft.missionId,
        { type: 'claimRequested', raidId: draft.missionId },
        { close() { closed = true; }, openBattleVisualization() { throw new Error('Claim should not open the battle'); } },
    );
    check(closed && !engine.state.pendingReports.has(draft.missionId), "claiming the full reward closes and clears the report");

    const goldenStacks = engine.state.stacks.filter(s => s.itemId === "golden_cup");
    const totalGolden = goldenStacks.reduce((n, s) => n + s.count, 0);
    check(totalGolden === 6, "all 6 discovered Golden Cups were stored");
    check(goldenStacks.length === 2, "6 Golden Cups (max stack 5) split into 2 Storehouse stacks");
    check(engine.state.stacks.some(s => s.itemId === "cobblestone" && s.count === 1), "discovered Cobblestone stored");

    check(engine.state.prisoners.length === 1, "only prisoners fitting in free cells are admitted");
    const ranksAdmitted = engine.state.prisoners.map(p => p.rank).sort((a, b) => b - a);
    check(ranksAdmitted[0] === 3, "prisoners sorted high-to-low rank on admission");
    check(freeCells(engine.state) === cellsBefore - 1, "the single starting dungeon cell is occupied");
}

// --- 5. Training Hall: unlock transition, train, recover ---
console.log("\n[5] Training Hall");
{
    const engine = new GameEngine();
    const minionId = engine.state.minions[0].id;
    check(!engine.state.isTrainingTransitionUnlocked(1) && !engine.startTraining(minionId), "rank 1→2 training requires its upgrade");
    engine.acquireUpgrade("th_unlock_1_2");
    const ui = createTrainingHallUiState();
    const before = buildTrainingHallViewModel(engine, ui).upgrades.find(card => card.id === "th_unlock_1_2")!;
    check(before.canUpgrade && !before.completed, "rank unlock card can be purchased after discovery");
    handleTrainingHallAction(engine, ui, { type: "upgradeRequested", upgradeId: before.id });
    engine.forceCompleteProcess(findProcess(engine, "upgrade").id);
    const after = buildTrainingHallViewModel(engine, ui).upgrades.find(card => card.id === before.id)!;
    check(after.completed && !after.canUpgrade && after.title === before.title && after.description === before.description
        && before.cardText === 'Rookie -> Grunt training course' && after.cardText === before.cardText,
        "completed rank unlock retains its card details and loses the purchase action");
    engine.state.gold = 100;
    check(!engine.state.isTrainingTransitionUnlocked(2), "rank 2→3 transition is still locked until its upgrade is purchased");
    check(engine.startTraining(minionId), "training starts once unlocked and affordable");
    check(engine.state.logLines.at(-1)?.includes("Rank 1 Rookie → 2 Grunt (+3 health, +3 attack, +2 defense, +30 gold weekly salary)") === true, "training logs the promotion and stat changes");
    engine.forceCompleteProcess(findProcess(engine, "training").id);
    const minion = engine.state.findMinion(minionId)!;
    check(minion.rank === 2, "minion promoted to Rank 2 after training completes");
    check(minion.tired, "a trained minion becomes Tired");
    check(minion.activity.type === "resting", "a Tired, idle minion is auto-assigned a Quarters bed");

    engine.forceCompleteProcess(findProcess(engine, "rest").id);
    check(!engine.state.findMinion(minionId)!.tired, "rest clears Tired");
    check(engine.state.findMinion(minionId)!.activity.type === "idle", "minion is idle again after resting");
}

// --- 6. Laboratory upgrades share construction, requirements and effects ---
console.log("\n[6] Laboratory upgrades");
{
    const engine = new GameEngine();
    engine.state.gold = 5000;
    for (const id of ["res_improved_weapons", "res_improved_armor", "lab_tier_1", "sh_storage_1", "res_fury_spell"]) engine.acquireUpgrade(id);
    const baseAttack = engine.state.effectiveAttack(1);
    const baseDefense = engine.state.effectiveDefense(1);
    engine.acquireUpgrade("res_improved_weapons");
    check(engine.buyUpgrade("res_improved_weapons"), "weapons starts as a regular upgrade");
    check(engine.state.logLines.at(-1) === "Laboratory starts upgrade: Improved Weapons (+1 attack for all).", "Laboratory logs the configured bonus");
    engine.acquireUpgrade("res_improved_armor");
    check(engine.buyUpgrade("res_improved_armor"), "armor can build alongside weapons");
    engine.acquireUpgrade("lab_tier_1");
    check(engine.buyUpgrade("lab_tier_1"), "laboratory tier can build alongside stat upgrades");
    engine.acquireUpgrade("sh_storage_1");
    check(engine.buyUpgrade("sh_storage_1"), "another room can build concurrently");
    const gold = engine.state.gold;
    check(!engine.buyUpgrade("res_improved_weapons") && engine.state.gold === gold, "duplicate construction is rejected without charging");
    check(!engine.buyUpgrade("res_fury_spell"), "Fury requires completed tier and weapons upgrades");
    check(engine.state.effectiveAttack(1) === baseAttack, "unfinished upgrades grant no stats");
    const model = buildLaboratoryViewModel(engine);
    check(model.upgrades.filter(card => !card.hidden).length === 4 && model.upgrades.filter(card => card.progress !== undefined).length === 3, "laboratory uses shared cards with concurrent progress");
    check(model.room.stats.some(stat => stat.id === 'active' && stat.value === '3'), "laboratory displays active upgrade count");
    check(!CONFIG.upgrades.some(def => def.id.startsWith('lab_eff')), "laboratory efficiency upgrades are absent");
    const weapons = engine.state.processes.find(p => p.type === 'upgrade' && p.upgradeId === 'res_improved_weapons')!;
    engine.forceCompleteProcess(weapons.id);
    check(engine.state.logLines.at(-1) === "Laboratory ends upgrade: Improved Weapons (+1 attack for all).", "Laboratory logs the completed bonus");
    check(engine.state.purchasedUpgrades.has('res_improved_weapons'), "weapons completion uses purchasedUpgrades");
    check(engine.state.effectiveAttack(1) === baseAttack + 1, "completed weapons adds one to attack");
    check(!engine.buyUpgrade('res_fury_spell'), "completed weapons alone does not bypass the tier requirement");
    const xp = engine.state.towerXp;
    if (weapons.type === 'upgrade') completeUpgrade(engine.state, weapons);
    check(engine.state.towerXp === xp, "repeated completion cannot award XP twice");
    engine.forceCompleteProcess(engine.state.processes.find(p => p.type === 'upgrade' && p.upgradeId === 'lab_tier_1')!.id);
    engine.acquireUpgrade("res_fury_spell");
    check(engine.buyUpgrade('res_fury_spell'), "Fury unlocks after both requirements complete");
    engine.forceCompleteProcess(engine.state.processes.find(p => p.type === 'upgrade' && p.upgradeId === 'res_fury_spell')!.id);
    check(engine.state.effectiveAttack(1) === baseAttack + 1 + 2, "Fury adds its bonus to the weapon bonus");
    engine.forceCompleteProcess(engine.state.processes.find(p => p.type === 'upgrade' && p.upgradeId === 'res_improved_armor')!.id);
    check(engine.state.effectiveDefense(1) === baseDefense + 1, "armor adds one to defense");
    check(!engine.buyUpgrade('res_fury_spell'), "completed one-time upgrades cannot restart");
}

{
    const engine = new GameEngine();
    engine.state.gold = 1000;
    engine.acquireUpgrade("res_improved_weapons");
    engine.buyUpgrade('res_improved_weapons');
    engine.acquireUpgrade("res_improved_armor");
    engine.buyUpgrade('res_improved_armor');
    spinQuiet(engine, 2);
    check(engine.state.purchasedUpgrades.has('res_improved_weapons') && engine.state.purchasedUpgrades.has('res_improved_armor'), 'scheduler completes simultaneous Laboratory upgrades without manual completion');
    check(engine.state.towerXp === 20, 'simultaneous completions each award their own XP');
}

// Requirement trees are serializable and shared by UI and both upgrade systems.
{
    const engine = new GameEngine();
    const state = engine.state;
    const requirement: UpgradeRequirement = { type: 'all', requirements: [
        { type: 'any', requirements: [{ type: 'flag', flag: 'quest_reward' }, { type: 'upgradeCompleted', upgradeId: 'sh_storage_1' }] },
        { type: 'condition', metric: 'towerLevel', operator: 'gte', value: 1 },
        { type: 'not', requirement: { type: 'flag', flag: 'blocked' } },
    ] };
    check(!!requirementFailure(state, requirement), "nested requirements reject unmet alternatives");
    state.progressionFlags.add('quest_reward');
    check(!requirementFailure(state, JSON.parse(JSON.stringify(requirement))), "serialized all/any/not requirements evaluate correctly");
    state.progressionFlags.add('blocked');
    check(!!requirementFailure(state, requirement), "not requirement blocks an excluded condition");
    check(!!requirementFailure(state, { type: 'any', requirements: [] }), "empty any fails closed");
    check(!requirementFailure(state, { type: 'all', requirements: [] }), "empty all has no prerequisites");
    check(!requirementFailure(state, { type: 'condition', metric: 'minionCount', operator: 'eq', value: 3 }), "numeric equality checks state");
    check(!requirementFailure(state, { type: 'condition', metric: 'crystals', operator: 'lte', value: state.crystals }), "numeric upper bound checks state");
    check(!!requirementFailure(state, { type: 'itemCount', itemId: 'iron_ore', count: 999 }), "item requirements check held quantities");
    check(!requirementFailure(state, { type: 'itemCount', itemId: 'iron_ore', count: 1 }), "held items satisfy item requirements");
    const missionId = CONFIG.missions[0].id;
    check(!!requirementFailure(state, { type: 'missionCompleted', missionId }), "mission requirements reject unclaimed missions");
    state.everClaimedMissions.add(missionId);
    check(!requirementFailure(state, { type: 'missionCompleted', missionId }), "mission victory satisfies requirements");
    const def = CONFIG.upgrades.find(def => def.id === 'sh_storage_2')!;
    state.gold = 5000;
    check(buildFixedUpgradeViewModels(state, [def], () => ({ icon: '' }))[0].disabledReason === upgradePurchaseFailure(state, def.id), "UI explains the same requirement enforced by purchase");
    check(!engine.buyUpgrade('unknown') && !engine.buyIncremental('unknown'), "unknown upgrade IDs safely fail");
}

// Pickup definitions are test fixtures only: shipping reward tables remain unchanged.
{
    const definition: UpgradeDef = { id: 'test_pickup_upgrade', room: 'laboratory', name: 'Pickup upgrade', cardText: 'Test effect', description: 'Test', costGold: 20, durationClocks: 1,
        availableAtStart: false, requirements: { type: 'flag', flag: 'ready' }, effect: { type: 'minionStat', stat: 'attack', value: 2 }, towerXp: 4 };
    const incremental = { ...CONFIG.incrementalUpgrades[0], id: 'test_pickup_repeatable', availableAtStart: false, requirements: { type: 'flag' as const, flag: 'ready' } };
    CONFIG.upgrades.push(definition);
    CONFIG.incrementalUpgrades.push(incremental);
    CONFIG.items.push({ id: 'test_blueprint', name: 'Upgrade pickup', tags: ['upgrade'], upgradeId: definition.id, maxStackSize: 1, baseValueGold: 0 });
    try {
        const engine = new GameEngine();
        const state = engine.state;
        state.gold = 1000;
        const attack = state.effectiveAttack(1);
        check(!state.acquiredUpgrades.has(definition.id) && !engine.buyUpgrade(definition.id), "reward-only upgrades require acquisition");
        check(state.acquiredUpgrades.size === 0, "all upgrades start undiscovered");
        check(!engine.acquireUpgrade('unknown'), "unknown pickups cannot unlock upgrades");
        while (state.stacks.length < state.storageSlots()) state.stacks.push({ id: state.genId('stack'), itemId: 'golden_cup', count: 10 });
        const slots = state.usedSlots();
        const missionId = CONFIG.missions[0].id;
        state.pendingReports.set(missionId, { missionId, success: true, squad: [], goldFound: 0, crystalsFound: 0, lootCopies: ['test_blueprint'], prisonersFound: [], injuredMinionIds: [] });
        check(engine.claimReport(missionId) && state.acquiredUpgrades.has(definition.id), "claiming an upgrade pickup acquires it even with full storage");
        check(state.usedSlots() === slots && state.effectiveAttack(1) === attack && !state.purchasedUpgrades.has(definition.id), "pickup uses no storage and applies no completed effect");
        check(!engine.buyUpgrade(definition.id), "acquisition does not bypass requirements");
        state.progressionFlags.add('ready');
        check(!requirementFailure(state, { type: 'upgradeAcquired', upgradeId: definition.id }), "acquisition is usable as a generic requirement");
        const xp = state.towerXp;
        check(state.addItems('test_blueprint', 2) === 0 && state.towerXp === xp, "duplicate pickups are harmless and grant no XP");
        check(engine.buyUpgrade(definition.id) && state.gold === 980, "acquired upgrades still pay normal construction cost");
        check(state.effectiveAttack(1) === attack, "pickup upgrade takes effect only on completion");
        engine.forceCompleteProcess(findProcess(engine, 'upgrade').id);
        check(state.effectiveAttack(1) === attack + 2 && state.towerXp === xp + 4, "pickup upgrade completes through the normal pipeline");
        check(!engine.buyIncremental(incremental.id), "repeatable upgrades also require acquisition");
        check(engine.acquireUpgrade(incremental.id) && !engine.acquireUpgrade(incremental.id), "direct reward acquisition is idempotent");
        state.progressionFlags.delete('ready');
        check(!engine.buyIncremental(incremental.id), "repeatable upgrades use generic requirements");
        state.progressionFlags.add('ready');
        check(engine.buyIncremental(incremental.id), "acquired repeatable upgrade can be constructed");
        engine.forceCompleteProcess(findProcess(engine, 'incrementalUpgrade').id);
        check(engine.buyIncremental(incremental.id), "repeatable upgrade acquisition persists for later levels");
    } finally {
        CONFIG.upgrades.pop(); CONFIG.incrementalUpgrades.pop(); CONFIG.items.pop();
    }
}

// --- 7. Dungeon: admit, auto-process, recruit outcome ---
console.log("\n[7] Dungeon");
{
    const engine = new GameEngine();
    engine.acquireUpgrade("qt_bed");
    check(engine.buyIncremental("qt_bed"), "can build an extra bed to make room for a recruit");
    engine.forceCompleteProcess(findProcess(engine, "incrementalUpgrade").id);
    const popBefore = engine.state.minions.length;
    check(popBefore < engine.state.bedCount(), "population has room under the bed cap before recruiting");

    check(admitPrisoner(engine.state, { rank: 2 }), "prisoner admitted into a free cell");
    assignCells(engine.state, engine.state.hours);
    const process = findProcess(engine, "dungeon");

    engine.state.rng = () => 0; // forces the recruit branch (lowest-probability-ordered outcome)
    engine.forceCompleteProcess(process.id);
    engine.state.rng = Math.random;
    check(engine.state.prisoners.length === 1 && engine.state.minions.length === popBefore, "completion waits for Claim");
    check(engine.claimInterrogation(engine.state.prisoners[0].id), "interrogation result can be claimed");

    check(engine.state.minions.length === popBefore + 1, "a recruited prisoner joins the army when a bed is free");
    check(engine.state.prisoners.length === 0, "the cell is freed after Claim");
}

// --- 7b. Dungeon: recruitment is capped by bed count, not just cell availability ---
console.log("\n[7b] Dungeon population capped by bed count");
{
    const engine = new GameEngine();
    check(engine.state.minions.length === engine.state.bedCount(), "starting population already fills every starting bed");

    check(admitPrisoner(engine.state, { rank: 1 }), "prisoner admitted into a free cell");
    assignCells(engine.state, engine.state.hours);
    const process = findProcess(engine, "dungeon");
    const popBefore = engine.state.minions.length;

    engine.state.rng = () => 0; // would force the recruit branch if there were room
    engine.forceCompleteProcess(process.id);
    engine.state.rng = Math.random;
    check(engine.state.prisoners.length === 1 && engine.state.minions.length === popBefore, "completion waits for Claim");
    check(engine.claimInterrogation(engine.state.prisoners[0].id), "interrogation result can be claimed");

    check(engine.state.minions.length === popBefore, "no new minion joins once population is at the bed cap");
    check(engine.state.prisoners.length === 0, "the prisoner leaves the cell after ransom when recruitment has no bed");
}

// --- 8. Storehouse sales ---
console.log("\n[8] Storehouse sales");
{
    const engine = new GameEngine();
    engine.state.stacks = []; // isolate from starting inventory; this test asserts exact stack counts/payouts
    engine.state.addItems("cobblestone", 10);
    const stack = engine.state.stacks.find(s => s.itemId === "cobblestone")!;
    const goldBefore = engine.state.gold;

    check(engine.startNormalSale(stack.id), "normal sale starts and reserves the stack");
    check(engine.state.stacks.length === 0, "stack removed from inventory while selling");
    const saleProcess = findProcess(engine, "sale");
    engine.forceCompleteProcess(saleProcess.id);
    check(engine.state.gold === goldBefore + 10 * 1, "normal sale pays full value (10 Cobblestone * 1g)");

    engine.state.addItems("iron_ore", 4);
    const stack2 = engine.state.stacks.find(s => s.itemId === "iron_ore")!;
    const goldBefore2 = engine.state.gold;
    check(engine.instantSale(stack2.id), "instant sale completes immediately");
    check(engine.state.gold === goldBefore2 + Math.floor(4 * 3 * 0.5), "instant sale pays half value");
}

// --- 9. Weekly mission reset and tier unlock (no permanent victory) ---
console.log("\n[9] Weekly mission reset and tier unlock");
{
    const engine = new GameEngine();
    const tier1Missions = engine.state.activeMissions().filter(m => m.tier === 1);
    const lastTier1 = tier1Missions[tier1Missions.length - 1];
    for (const mission of tier1Missions) {
        if (mission.id !== lastTier1.id) engine.state.everClaimedMissions.add(mission.id);
    }
    check(!engine.state.unlockedTiers.has(2), "tier 2 stays locked until every tier-1 mission has been claimed");

    const draft: RaidReportDraft = {
        missionId: lastTier1.id, success: true, squad: [],
        goldFound: 0, crystalsFound: 0, lootCopies: [], prisonersFound: [],
        injuredMinionIds: [],
    };
    engine.state.pendingReports.set(lastTier1.id, draft);
    engine.claimReport(lastTier1.id);
    check(engine.state.unlockedTiers.has(2), "claiming the last tier-1 mission unlocks World Tier 2");
    check(engine.state.missionState(lastTier1.id) === "COOLDOWN", "claimed mission is unavailable for the rest of the week");

    engine.state.hours += CONFIG.constants.weekDays * 24;
    check(engine.state.missionState(lastTier1.id) === "AVAILABLE", "mission becomes available again once a new week starts");
}

// --- 10. Payroll and bankruptcy ---
console.log("\n[10] Payroll and bankruptcy");
{
    const engine = new GameEngine();
    engine.state.gold += 100; // starting gold is below the 3-minion weekly salary bill
    spinQuiet(engine, 23);
    check(!engine.state.paydayPending, "payday is not due before the week's last day");
    spinQuiet(engine);
    check(engine.state.paydayPending && engine.state.paydayNotice, "payday becomes due at the Morning of day 7");
    spinQuiet(engine, 3);
    check(engine.spinBlockReason !== null && engine.spin() === null && engine.state.clock === 27,
        "the week's final spin is locked while payroll is unpaid");
    check(!engine.declareBankruptcy(), "bankruptcy cannot be declared while payroll is affordable");
    check(engine.payPayroll(), "payroll is paid while affordable");
    check(!engine.state.paydayPending && !engine.state.paydayNotice, "payday clears once paid");
    spinQuiet(engine);
    check(engine.state.week === 1 && !engine.state.gameOver, "paying unlocks the spin into the next week");

    const broke = new GameEngine();
    broke.state.gold = 0;
    spinQuiet(broke, 27);
    check(broke.spin() === null && !broke.state.gameOver, "an unpaid payroll blocks the final spin without ending the game");
    check(broke.declareBankruptcy() && broke.state.gameOver === "bankruptcy", "declaring bankruptcy ends the game");
    check(broke.spin() === null && broke.spinBlockReason === "The game is over.", "no spins are possible after bankruptcy");
}

// --- 10a. Weekly events and rewards ---
console.log("\n[10a] Weekly rewards");
{
    const randomWeeks = weeksData.filter(week => week.weekNumber === undefined);
    const kingIndex = randomWeeks.findIndex(week => week.title === 'Week of the King');
    const itemCount = (inventory: GameState, itemId: string) => inventory.stacks
        .filter(stack => stack.itemId === itemId).reduce((total, stack) => total + stack.count, 0);
    const state = new GameState(() => (kingIndex + 0.5) / randomWeeks.length);
    const initialCrowns = itemCount(state, 'ancient_crown');
    const engine = new GameEngine(state);
    check(itemCount(state, 'dragon') === 0, 'new games start without a Dragon');

    const first = buildNewWeekViewModel(engine);
    check(state.week === 0 && first?.title === 'New Week' && !!first.weekName.includes('Week of the First Spin')
        && first.rewardMessage === undefined && currentWheel(state).id === 'standard',
        'a new game opens Week 1 with its fixed event, no gift, and the standard wheel');
    check(first?.sectors?.length === currentWheel(state).sectors.length, "the announcement lists the week's wheel sectors");
    handleNewWeekAction(engine, { type: 'continueRequested' }, { dismiss() {}, openPayroll() {} });
    check(buildNewWeekViewModel(engine) === null, 'dismissing the New Week popup leaves nothing pending');
    const payWeek = () => {
        spinQuiet(engine, 24);
        check(buildNewWeekViewModel(engine)?.title === 'Payday', 'the Payday Announcement opens on the last day');
        handleNewWeekAction(engine, { type: 'continueRequested' }, { dismiss() {}, openPayroll() {} });
        state.gold += state.weeklySalary();
        check(engine.payPayroll(), 'paying payroll unlocks the end of the week');
        spinQuiet(engine, 4);
    };
    payWeek();
    const king = buildNewWeekViewModel(engine);
    check(state.week === 1 && !!king?.weekName.includes('Week of the King'), 'Week 2 can draw the Week of the King');
    check(itemCount(state, 'ancient_crown') === initialCrowns + 1 && !!king?.rewardMessage?.includes('Ancient Crown')
        && itemCount(state, 'dragon') === 0, 'the King grants a crown and announces it at the start of the week');
    check(currentWheel(state).id === 'gold', "the week's event picks its wheel");
    handleNewWeekAction(engine, { type: 'continueRequested' }, { dismiss() {}, openPayroll() {} });

    state.addItems('wheat_sack', 100);
    check(state.usedSlots() === state.storageSlots(), 'the Storehouse is full before the scheduled reward');
    payWeek();
    const dragon = buildNewWeekViewModel(engine);
    check(dragon?.weekLabel === 'Week 3' && dragon.weekName.includes('Week of the Dragon')
        && !!dragon.rewardMessage?.includes('Dragon'), 'Week 3 shows the scheduled Dragon event and reward message');
    check(itemCount(state, 'dragon') === 1 && state.addItems('enchanted_gem', 1) === 1,
        'the gift arrives immediately even when ordinary loot cannot fit');

    const restored = new GameEngine(deserializeGame(serializeGame(state))!);
    check(itemCount(restored.state, 'dragon') === 1 && buildNewWeekViewModel(restored)?.rewardMessage === dragon?.rewardMessage,
        'loading preserves the reward and message without granting a duplicate');
    handleNewWeekAction(restored, { type: 'openPayrollRequested' }, { dismiss() {}, openPayroll() {} });
    const dismissed = new GameEngine(deserializeGame(serializeGame(restored.state))!);
    check(buildNewWeekViewModel(dismissed) === null && itemCount(dismissed.state, 'dragon') === 1 && currentWheel(dismissed.state).id === 'dragon',
        'dismissal survives a reload and leaves the gift and the week\'s wheel in place');

    dismissed.state.rng = () => 0;
    spinQuiet(dismissed, 24);
    dismissed.state.gold += dismissed.state.weeklySalary();
    dismissed.payPayroll();
    spinQuiet(dismissed, 4);
    const rat = buildNewWeekViewModel(dismissed);
    check(rat?.weekLabel === 'Week 4' && rat.weekName.includes('Week of the Rat')
        && rat.rewardMessage === undefined && itemCount(dismissed.state, 'dragon') === 1,
        'the next random week can show flavor alone and does not grant another Dragon');
}

// --- 11. Incremental upgrades: Quarters and Infirmary bed prices double after each build ---
console.log("\n[11] Incremental upgrades");
for (const { upgradeId, title, cardText, buildRoom, getBedCount } of [
    {
        upgradeId: 'qt_bed', title: 'Add bed', cardText: '+1 Bed',
        buildRoom: buildQuartersViewModel, getBedCount: (state: GameState) => state.bedCount(),
    },
    {
        upgradeId: 'inf_bed', title: 'Add Treatment Bed', cardText: '+1 Treatment Bed',
        buildRoom: buildInfirmaryViewModel, getBedCount: (state: GameState) => state.treatmentBedCount(),
    },
]) {
    const engine = new GameEngine();
    const state = engine.state;
    const bedsBefore = getBedCount(state);
    engine.acquireUpgrade(upgradeId);
    for (const [level, cost] of [100, 200, 400, 800].entries()) {
        state.gold = cost - 1;
        check(!engine.buyIncremental(upgradeId) && state.gold === cost - 1, `cannot buy the bed priced at ${cost}g without enough gold`);
        state.gold = cost;
        const bedCard = buildRoom(engine).upgrades.find(card => card.id === upgradeId);
        check(bedCard?.title === title && bedCard.cardText === cardText
            && bedCard.canUpgrade && !bedCard.completed && bedCard.buttonLabel.includes(`🪙 ${cost} ·`),
            `the ${title} card quotes ${cost}g for this bed`);
        check(engine.buyIncremental(upgradeId) && state.gold === 0, `building this bed charges exactly ${cost}g`);
        engine.forceCompleteProcess(findProcess(engine, "incrementalUpgrade").id);
        check(getBedCount(state) === bedsBefore + level + 1 && state.incrementalLevel(upgradeId) === level + 1,
            'completion adds one bed and advances the upgrade level');
    }
    const restored = deserializeGame(serializeGame(state));
    check(restored !== null && nextCost(upgradeId, restored.incrementalLevel(upgradeId)) === 1600,
        'a reloaded game prices the next bed using its saved upgrade level');
}

{
    const engine = new GameEngine();
    const state = engine.state;
    state.gold = 1000;
    engine.acquireUpgrade('dg_cell');
    const startingCells = state.dungeonCellCount();
    for (const [level, price] of [[0, 50], [1, 120], [2, 190]]) {
        const duration = clocksToHours(1);
        const gold = state.gold;
        handleDungeonAction(engine, { type: 'upgradeRequested', upgradeId: 'dg_cell' });
        const process = findProcess(engine, 'incrementalUpgrade');
        check(state.gold === gold - price && process.endHour - process.startHour === duration,
            `Dungeon cell purchase ${level + 1} uses the configured cost and time`);
        engine.forceCompleteProcess(process.id);
    }
    const cards = buildDungeonViewModel(engine).upgrades.filter(card => !card.hidden);
    check(state.dungeonCellCount() === startingCells + 3 && cards.length === 1 && cards[0].cardText === '+1 Cell'
        && cards[0].canUpgrade && !cards[0].completed, 'the Dungeon keeps one repeatable Add cell card and adds a cell per build');
}

// --- 12. Injured+tired minion still rests when the infirmary is full (eviction-dodge fix) ---
console.log("\n[12] Injured+tired minion rests when the infirmary is full");
{
    const engine = new GameEngine();
    const state = engine.state;
    for (let i = 0; i < state.treatmentBedCount(); i++) {
        state.minions.push({
            id: state.genId("minion"), rank: 1, tired: false, injured: true,
            activity: { type: "idle" }, waitingSince: state.hours,
        });
    }
    assignBeds(state, state.hours);
    check(state.processes.filter(p => p.type === "treatment").length === state.treatmentBedCount(),
        "every treatment bed is occupied by another injured minion");

    const subject = state.minions[0];
    subject.tired = true;
    subject.injured = true;
    subject.activity = { type: "idle" };
    subject.waitingSince = state.hours;
    assignBeds(state, state.hours);
    check(subject.activity.type === "resting",
        "an injured+tired minion takes a free Quarters bed to rest when no treatment bed is free");
}

console.log("\n[12b] Infirmary rest runs alongside treatment");
{
    const engine = new GameEngine();
    const state = engine.state;
    const patient = state.minions[0];
    state.hours = clocksToHours(1);
    patient.tired = true;
    patient.injured = true;
    assignBeds(state, state.hours);
    const treatment = findProcess(engine, "treatment");
    check(treatment.endHour - treatment.startHour === clocksToHours(CONFIG.constants.treatmentClocks), "treatment takes the configured clocks");
    check(patient.tired && patient.injured, "fatigue and injury are present before the rest clock passes");

    const restored = deserializeGame(serializeGame(state))!;
    const resumed = new GameEngine(restored);
    const restoredPatient = restored.findMinion(patient.id)!;
    spinQuiet(resumed);
    check(!restoredPatient.tired && restoredPatient.injured && restoredPatient.activity.processId === treatment.id,
        "Infirmary clears fatigue after one clock while treatment continues across a save");
    check(!restored.processes.some(process => process.type === 'rest' && process.minionId === patient.id),
        "Infirmary rest uses no Quarters bed");

    spinQuiet(resumed);
    check(restoredPatient.tired && restoredPatient.injured, "nightfall makes a patient tired again");
    spinQuiet(resumed);
    check(!restoredPatient.tired && !restoredPatient.injured && restoredPatient.activity.type === "idle",
        "treatment ends after its clocks and clears the remaining fatigue");
}

// --- 13. Prisoner guarantee: every mission's prisoner-count range has a minimum of at least 1 ---
console.log("\n[13] Prisoner guarantee");
{
    const engine = new GameEngine();
    const squad = [engine.state.minions[0].id];
    engine.state.rng = () => 0; // forces captures and minimum configured quantities
    engine.state.villages.clear();
    initializeVillages(engine.state);
    for (const mission of CONFIG.missions) {
        const draft = resolveRaid(engine.state, {
            id: "test-raid", type: "raid", startHour: 0, endHour: clocksToHours(mission.durationClocks), missionId: mission.id, squad, defenderRanks: [],
        });
        check(draft.prisonersFound.length >= 1,
            `${mission.id} guarantees at least one prisoner once the capture roll passes`);
    }
    engine.state.rng = Math.random;
}

// --- 14. A finished raid's report waits for Claim; there is no walk-back ---
console.log("\n[14] Raid report waits for Claim");
{
    const engine = new GameEngine();
    const squad = engine.state.minions.map(m => m.id);
    check(engine.launchRaid("t1_millbrook", squad), "raid launches");
    engine.state.rng = () => 0;
    engine.forceCompleteProcess(findProcess(engine, "raid").id);
    engine.state.rng = Math.random;
    check(engine.state.missionState("t1_millbrook") === "COMPLETED_UNCLAIMED", "report is pending right after the raid ends");
    check(engine.state.processes.length === 0, "no walk-back timer is scheduled");
    spinQuiet(engine, 8);
    check(engine.state.pendingReports.has("t1_millbrook") && squad.every(id => engine.state.findMinion(id)!.activity.type === "raid"),
        "the report and squad wait across spins until the player Claims");
    const goldBefore = engine.state.gold;
    check(engine.claimReport("t1_millbrook") && engine.state.gold > goldBefore, "Claim credits the discovered gold");
    check(engine.state.everVisitedMissions.has("t1_millbrook"), "mission is marked as visited once a raid resolves");
}

// --- 16. Training Hall: infinite training stations via incremental upgrade ---
console.log("\n[16] Training Hall: infinite training stations via incremental upgrade");
{
    const engine = new GameEngine();
    const stationsBefore = engine.state.trainingStationCount();
    engine.acquireUpgrade("th_station");
    check(engine.buyIncremental("th_station"), "can start building a Training Station");
    check(engine.state.logLines.at(-1) === "Training Hall starts upgrade: Add Training Station (+1 training station).", "repeatable upgrades log their effect");
    engine.forceCompleteProcess(findProcess(engine, "incrementalUpgrade").id);
    check(engine.state.trainingStationCount() === stationsBefore + 1, "training station count increases by one after completion");
}

console.log("\n[17] Simultaneous turns, focused damage, and mutual defeat");
{
    const engine = new GameEngine();
    const id = 't1_millbrook';
    engine.state.villageState(id).activeDefenderRanks = [1, 1, 1];
    const squad = engine.state.minions.map(m => m.id);
    const rolls = [0, 0, 0, 0, 0.4, 0.8, 0, 0, 0, 0, 0.4, 0.8];
    engine.state.rng = () => rolls.shift() ?? 0;
    engine.launchRaid(id, squad);
    engine.forceCompleteProcess(findProcess(engine, 'raid').id);
    const turns = engine.state.logLines.filter(line => line.includes(' | Turn '));
    check(turns[0].includes('defender_1 5 → 2 HP') && squad.every(minion => turns[0].includes(`${minion} 5 → 4 HP`)),
        'three Rookie hits sum to 3 damage while defenders hit one Rookie each');
    check(turns[1].includes(`defender_1 → ${squad[0]} for 1`) && turns[1].includes('defender_1 2 → -1 HP (defeated)'),
        'a defender still hits in the turn it is defeated');
    check(!turns[2].includes('defender_1'), 'a defeated unit cannot hit or be targeted next turn');
    const report = engine.state.pendingReports.get(id)!;
    check(report.success && report.injuredMinionIds.join(',') === squad.slice(0, 2).join(','), 'victory records only the defeated minions as injured');
    engine.claimReport(id);
    check(engine.state.minions.slice(0, 2).every(minion => minion.injured) && !engine.state.minions[2].injured,
        'Claim applies the battle injuries');
    check(engine.state.minions.every(minion => minion.tired), 'all participants become tired');

    const mirror = new GameEngine();
    mirror.state.villageState(id).activeDefenderRanks = [1];
    mirror.state.rng = () => 0;
    const minion = mirror.state.minions[0].id;
    mirror.launchRaid(id, [minion]);
    mirror.forceCompleteProcess(findProcess(mirror, 'raid').id);
    const wipeout = mirror.state.pendingReports.get(id)!;
    check(wipeout.success && wipeout.defendersRemaining === 0 && wipeout.injuredMinionIds.includes(minion),
        'attackers receive the victory on a simultaneous wipeout');
    check(wipeout.goldFound > 0, 'a simultaneous wipeout grants victory rewards');
    const recording = wipeout.battleReplay!;
    check(recording.attackers[0].health === 5 && recording.defenders[0].rank === 1 && recording.rounds.length === 5,
        'the recording snapshots the starting units and every combat round');
    const originalSave = serializeGame(mirror.state);
    const restored = new GameEngine(deserializeGame(originalSave)!);
    check(JSON.stringify(restored.state.pendingReports.get(id)?.battleReplay) === JSON.stringify(recording),
        'saving an unclaimed report preserves its battle recording');
    handleRaidReportAction(mirror, id, { type: 'battleVisualizationRequested' }, {
        close() { throw new Error('Opening a battle should keep the report open'); },
        openBattleVisualization(model) {
            const round = [...playbackRounds(model, () => 0.5)].at(-1)!;
            check(round.hits.length === 2 && round.hits[0].healthRatio === 0
                && round.hits[1].attackerId === round.hits[0].targetId && round.endHealth.every(unit => unit.defeated),
                'the replay retains the lethal counterattack and marks both units defeated at round end');
        },
    });
    check(serializeGame(mirror.state) === originalSave, 'opening and reading the replay leaves the saved game state untouched');
    const oldSave = JSON.parse(originalSave);
    delete oldSave.state.pendingReports[id].battleReplay;
    const oldReport = new GameEngine(deserializeGame(JSON.stringify(oldSave))!);
    check(buildRaidReportViewModel(oldReport, id)?.canViewBattle === false && oldReport.claimReport(id),
        'older reports without a recording remain claimable');
}

console.log("\n[18] Configured rank stats and minion upgrade modifiers");
{
    const id = 't1_millbrook';
    for (const upgraded of [false, true]) {
        const engine = new GameEngine();
        const state = engine.state;
        const minion = state.minions[0];
        minion.rank = 3;
        state.villageState(id).activeDefenderRanks = [3];
        state.rng = () => 0;
        engine.launchRaid(id, [minion.id]);
        const raid = findProcess(engine, 'raid');
        if (upgraded) {
            state.gold = 300;
            engine.acquireUpgrade("res_improved_weapons");
            engine.buyUpgrade('res_improved_weapons');
            engine.acquireUpgrade("res_improved_armor");
            engine.buyUpgrade('res_improved_armor');
            for (const process of state.processes.filter(process => process.type === 'upgrade')) engine.forceCompleteProcess(process.id);
        }
        check(raid.endHour - raid.startHour === clocksToHours(missionDef(id).durationClocks), 'a lone higher-rank minion uses the same configured duration');
        engine.forceCompleteProcess(raid.id);
        const firstTurn = state.logLines.find(line => line.includes(' | Turn 1 |'))!;
        check(firstTurn.includes(`${minion.id} → defender_1 for ${upgraded ? 3 : 2}`)
            && firstTurn.includes(`defender_1 → ${minion.id} for ${upgraded ? 1 : 2}`)
            && firstTurn.includes(`${minion.id} 12 → ${upgraded ? 11 : 10} HP`),
            upgraded ? 'completed weapons and armor modify only minion combat stats' : 'both sides draw health and damage stats from their rank');
        const cards = buildLaboratoryViewModel(engine).upgrades;
        check(cards.every(card => !/\b(attack|defense|health)\b/i.test(`${card.description} ${card.cardText}`)),
            'Laboratory cards keep combat parameters hidden');
    }
    check(CONFIG.missions.every(m => m.description.trim().length > 0), 'every mission has a location description in data');
}

console.log("\n[18a] Jiu-Jitsu discovery and independent attack rolls");
{
    const engine = new GameEngine(new GameState(() => 0.99));
    const state = engine.state;
    const upgradeId = 'th_jiu_jitsu';
    const effect = CONFIG.upgrades.find(upgrade => upgrade.id === upgradeId)?.effect;
    if (effect?.type !== 'instantKill') throw new Error('Expected the Jiu-Jitsu effect');
    const { chance, chancePerRank } = effect;
    const discoveryMission = 't2_thornwall';
    const [scout, first, second] = state.minions;
    state.unlockedTiers.add(2);
    state.villageState(discoveryMission).activeDefenderRanks = [];
    check(engine.launchRaid(discoveryMission, [scout.id]), 'Thornwall Garrison raid launches in Tier 2');
    engine.forceCompleteProcess(findProcess(engine, 'raid').id);
    check(engine.claimReport(discoveryMission) && state.prisoners.length === 1, 'claiming Thornwall rewards brings its prisoner to the Dungeon');
    const prisoner = state.prisoners[0];
    engine.forceCompleteProcess(findProcess(engine, 'dungeon').id);
    check(engine.claimInterrogation(prisoner.id) && state.acquiredUpgrades.has(upgradeId), 'interrogating the Thornwall prisoner can discover Jiu-Jitsu');
    engine.dismissInterrogationResult();

    state.gold = 1000;
    const trainingUi = createTrainingHallUiState();
    const card = buildTrainingHallViewModel(engine, trainingUi).upgrades.find(upgrade => upgrade.id === upgradeId);
    const chanceLabel = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 2 }).format(chance);
    check(card?.title === 'Jiu-Jitsu' && card.canUpgrade && card.description.includes(chanceLabel)
        && card.description.includes(`${Math.round(chancePerRank * 10000) / 100} percentage points per rank`),
        'Training Hall shows the base chance and rank bonus once Jiu-Jitsu is discovered');
    handleTrainingHallAction(engine, trainingUi, { type: 'upgradeRequested', upgradeId });
    check(state.minionInstantKillChance(5) === 0, 'Jiu-Jitsu is inactive during construction at any rank');
    engine.forceCompleteProcess(findProcess(engine, 'upgrade').id);
    check(state.minionInstantKillChance(1) === chance && state.minionInstantKillChance(5) === Math.min(1, chance + 4 * chancePerRank),
        'Jiu-Jitsu adds the configured bonus for each rank above Rank 1');

    const battleMission = 't1_millbrook';
    state.villageState(battleMission).activeDefenderRanks = [5, 5];
    first.rank = 2;
    const rollBetweenRanks = chance + chancePerRank / 2;
    const rolls = [0, rollBetweenRanks, 0.99, rollBetweenRanks, 0, 0];
    state.rng = () => rolls.shift() ?? 0;
    check(engine.launchRaid(battleMission, [first.id, second.id]), 'minions raid after completing Jiu-Jitsu');
    engine.forceCompleteProcess(findProcess(engine, 'raid').id);
    const battle = state.pendingReports.get(battleMission)!.battleReplay!;
    const [initial, next] = battle.rounds;
    const defenderHealth = CONFIG.ranks[4].health;
    check(initial.hits.map(hit => hit.damage).join(',') === `${defenderHealth},1,16,16`,
        'the same roll triggers Jiu-Jitsu at Rank 2 and deals normal damage at Rank 1');
    check(next.hits[0].attackerId === second.id && next.hits[0].damage === defenderHealth - 1,
        'the surviving minion rolls again and defeats its target using its remaining health');
    const restored = new GameEngine(deserializeGame(serializeGame(state))!);
    check(buildRaidReportViewModel(restored, battleMission)?.canViewBattle === true, 'saved Jiu-Jitsu battles remain replayable');
    handleRaidReportAction(restored, battleMission, { type: 'battleVisualizationRequested' }, {
        close() { throw new Error('Opening a battle should keep the report open'); },
        openBattleVisualization(model) {
            const [round] = [...playbackRounds(model, () => 0.5)];
            const kills = round.hits.filter(hit => hit.instantKill);
            check(kills.length === 1 && kills[0].attackerId === first.id && kills[0].healthRatio === 0,
                'only the Jiu-Jitsu hit keeps its instant-kill marker after saving and during playback');
        },
    });
}

console.log("\n[19] Room slot presentation and roster training");
{
    const engine = new GameEngine();
    const ui = createStorehouseUiState();
    const inventory = buildStorehouseViewModel(engine, ui);
    const initialVacancies = CONFIG.startingBalance.storageSlots - CONFIG.startingItems.length;
    check(inventory.items.length === CONFIG.startingItems.length && inventory.vacantSlots === initialVacancies,
        'initial storage shows each starting item and the remaining vacancies');
    engine.startNormalSale(engine.state.stacks[0].id);
    check(buildStorehouseViewModel(engine, ui).vacantSlots === initialVacancies, 'selling items retain their occupied slots');
    ui.activeTags.clear();
    const filtered = buildStorehouseViewModel(engine, ui);
    check(filtered.items.length === 0 && filtered.vacantSlots === initialVacancies, 'filters do not turn hidden items into vacancies');
    const trainingUi = createTrainingHallUiState();
    engine.state.gold = 100000;
    engine.state.acquiredUpgrades.add("th_unlock_1_2");
    engine.state.purchasedUpgrades.add("th_unlock_1_2");
    let training = buildTrainingHallViewModel(engine, trainingUi);
    check(training.roster.length === engine.state.minions.length, 'training roster includes every minion');
    const minionId = training.roster[0].card.id;
    handleTrainingHallAction(engine, trainingUi, {type:'trainRequested', minionId});
    training = buildTrainingHallViewModel(engine, trainingUi);
    check(training.stations.some(station => station.occupant?.minionId === minionId), 'roster Train action occupies a free station');
    check(!training.roster.find(entry => entry.card.id === minionId)!.canTrain, 'training minion cannot be assigned twice');
    for (const entry of training.roster) handleTrainingHallAction(engine, trainingUi, {type:'trainRequested', minionId:entry.card.id});
    training = buildTrainingHallViewModel(engine, trainingUi);
    check(training.stations.every(station => station.occupant !== undefined), 'roster training fills available stations');
    check(training.roster.every(entry => !entry.canTrain), 'no Train button remains enabled when capacity is full');
    engine.forceCompleteProcess(findProcess(engine, 'training').id);
    assignBeds(engine.state, engine.state.hours);
    const resting = buildQuartersViewModel(engine).beds.find(bed => bed.occupant)?.occupant;
    check(!!resting && resting.card.id === resting.minionId && !!resting.card.description, 'resting beds include the complete minion card');
    const patient = new GameEngine();
    patient.state.minions[0].injured = true;
    assignBeds(patient.state, patient.state.hours);
    const healing = buildInfirmaryViewModel(patient).beds.find(bed => bed.occupant)?.occupant;
    check(!!healing && healing.card.conditions.some(condition => condition.id === 'injured'), 'treatment beds retain minion condition information');
}

console.log("\n[19a] Storehouse item use and the Dragon");
{
    const engine = new GameEngine(new GameState(() => 0.99));
    const state = engine.state;
    const ui = createStorehouseUiState();
    state.addItems('dragon', 1);
    const dragon = state.stacks.find(stack => stack.itemId === 'dragon')!;
    const treasure = state.stacks.find(stack => stack.itemId === 'golden_cup')!;
    const inventory = buildStorehouseViewModel(engine, ui);
    check(dragon.count === 1 && inventory.items.some(card => card.id === dragon.id && card.canUse), 'the Dragon shows Use');
    check(inventory.items.every(card => card.id === dragon.id || !card.canUse)
        && engine.useItem(treasure.id) === null, 'ordinary items cannot be used');
    check(engine.startNormalSale(dragon.id) && engine.useItem(dragon.id) === null
        && !buildStorehouseViewModel(engine, ui).items.find(card => card.id === dragon.id)?.canUse,
        'the Dragon cannot be used while reserved for sale');
    check(engine.cancelNormalSale(dragon.id) && state.addItems('dragon', 1) === 0, 'a second Dragon stacks with the first');

    const available = state.activeMissions().filter(mission => state.missionState(mission.id) === 'AVAILABLE');
    const target = available.at(-1)!;
    const mapUi = createWarRoomUiState();
    check(buildWarRoomViewModel(engine, mapUi).missions.every(pin => pin.defendersLabel === undefined),
        'the map hides defender counts before any attacks');
    state.villageState(target.id).activeDefenderRanks[0] = 3;
    const otherVillages = JSON.stringify([...state.villages].filter(([id]) => id !== target.id));
    const rewards = state.villageState(target.id).rewards;
    const gold = state.gold;
    const useMessage = handleStorehouseAction(engine, ui, { type: 'useRequested', itemId: dragon.id });
    const afterUse = buildStorehouseViewModel(engine, ui);
    check(afterUse.items.find(card => card.id === dragon.id)?.stack.label === '× 1'
        && !!useMessage?.includes(target.name), 'one use consumes one copy and returns the village name for the popup');
    check(state.villageState(target.id).activeDefenderRanks.join(',') === '1'
        && JSON.stringify([...state.villages].filter(([id]) => id !== target.id)) === otherVillages,
        'only the chosen village loses defenders and its weakest survives');
    check(buildWarRoomViewModel(engine, mapUi).missions.every(pin => pin.defendersLabel === (pin.id === target.id ? '1' : undefined)),
        'the Dragon reveals one surviving defender on the attacked village pin');
    check(state.missionState(target.id) === 'AVAILABLE' && !state.everClaimedMissions.has(target.id)
        && state.pendingReports.size === 0 && state.gold === gold && state.villageState(target.id).rewards === rewards,
        'the Dragon leaves the mission open and its rewards in the village');

    const olderSave = JSON.parse(serializeGame(state));
    olderSave.state.everVisitedMissions = [];
    let restored = new GameEngine(deserializeGame(JSON.stringify(olderSave))!);
    check(restored.state.stacks.find(stack => stack.id === dragon.id)?.count === 1
        && restored.state.villageState(target.id).activeDefenderRanks.join(',') === '1', 'the consumed item and surviving defender persist across saves');
    check(buildWarRoomViewModel(restored, mapUi).missions.find(pin => pin.id === target.id)?.defendersLabel === '1',
        'older saves reveal a damaged village even when its visit was unrecorded');
    check(restored.launchRaid(target.id, restored.state.minions.map(minion => minion.id)), 'the weakened village takes a normal raid');
    restored = new GameEngine(deserializeGame(serializeGame(restored.state))!);
    restored.forceCompleteProcess(findProcess(restored, 'raid').id);
    restored = new GameEngine(deserializeGame(serializeGame(restored.state))!);
    const garrisonSize = target.defenderRanks.length;
    check(buildRaidReportViewModel(restored, target.id)?.defenderResultLabel === `Defenders incapacitated: ${garrisonSize} · Remaining: 0 of ${garrisonSize}`,
        'the restored report shows cumulative village losses after item use and a raid');
    check(restored.state.pendingReports.get(target.id)?.defendersBefore === 1 && restored.claimReport(target.id)
        && restored.state.gold === gold + rewards.gold && restored.state.everClaimedMissions.has(target.id),
        'the normal report and claim award the village rewards and mark it complete');

    for (const mission of available.slice(0, -1)) restored.state.villageState(mission.id).activeDefenderRanks = [1];
    const unavailableMessage = handleStorehouseAction(restored, ui, { type: 'useRequested', itemId: dragon.id });
    check(!!unavailableMessage?.includes('at least two defenders') && restored.state.stacks.some(stack => stack.id === dragon.id),
        'the Dragon is kept when no village is eligible');
    restored.state.villageState(available[0].id).activeDefenderRanks = [1, 1];
    handleStorehouseAction(restored, ui, { type: 'useRequested', itemId: dragon.id });
    check(!restored.state.stacks.some(stack => stack.id === dragon.id) && restored.useItem(dragon.id) === null,
        'using the last copy removes the stack and stale clicks have no effect');
}


console.log("\n[20] Enemy intelligence and undefended villages");
{
    const engine = new GameEngine();
    const ui = createWarRoomUiState();
    ui.selectedMissionId = 't1_millbrook';
    engine.state.villageState(ui.selectedMissionId).activeDefenderRanks = [1, 1, 3];
    ui.squadSelection = new Set(engine.state.minions.map(m => m.id));
    let model = buildWarRoomViewModel(engine, ui);
    const duration = model.selectedMission!.parameters.find(p => p.id === 'duration')!.value;
    check(duration === '1 clock', 'mission displays its fixed duration in clocks before any intelligence upgrade');
    check(model.missions.find(m => m.id === ui.selectedMissionId)!.defendersLabel === undefined, 'unvisited village count starts hidden on map');
    engine.state.everVisitedMissions.add(ui.selectedMissionId);
    model = buildWarRoomViewModel(engine, ui);
    check(model.missions.find(m => m.id === ui.selectedMissionId)!.defendersLabel === '3', 'first visit reveals active count under flag');
    check(!model.selectedMission!.parameters.some(p => p.id === 'defender-ranks'), 'visiting reveals headcount while ranks require intelligence');
    engine.state.purchasedUpgrades.add('wr_enemy_intel_1');
    ui.squadSelection.clear();
    model = buildWarRoomViewModel(engine, ui);
    check(model.selectedMission!.parameters.find(p => p.id === 'defender-ranks')!.value === 'R1 × 2 · R3 × 1', 'intelligence shows the composition of the active garrison');
    check(model.selectedMission!.parameters.find(p => p.id === 'duration')!.value === duration, 'intel and squad selection leave the displayed duration constant');
    check(!engine.launchRaid(ui.selectedMissionId, []), 'empty squads cannot raid');
    check(!engine.launchRaid(ui.selectedMissionId, [engine.state.minions[0].id, engine.state.minions[0].id]), 'duplicate minion IDs cannot inflate attacker count');
    engine.state.villageState(ui.selectedMissionId).activeDefenderRanks = [];
    engine.state.rng = () => { throw new Error('An undefended battle needs no target rolls'); };
    check(engine.launchRaid(ui.selectedMissionId, [engine.state.minions[0].id]), 'nonempty squad can raid zero defenders');
    engine.forceCompleteProcess(findProcess(engine, 'raid').id);
    const draft = engine.state.pendingReports.get(ui.selectedMissionId)!;
    check(draft.success && draft.injuredMinionIds.length === 0, 'an undefended raid ends in victory with no injuries');
}

console.log("\n[21] Failed raids, persistent damage, and recovery");
{
    const engine = new GameEngine();
    const state = engine.state;
    const id = 't1_millbrook';
    const squad = state.minions.map(m => m.id);
    state.villageState(id).activeDefenderRanks = [1, 4, 4];
    const stock = JSON.stringify(state.villageState(id).rewards);
    engine.launchRaid(id, squad);
    state.rng = () => 0;
    engine.forceCompleteProcess(findProcess(engine, 'raid').id);
    const report = state.pendingReports.get(id)!;
    check(!report.success && report.defenderLosses === 1 && report.defendersRemaining === 2, 'defenders win when attackers fall and defenders survive');
    check(buildRaidReportViewModel(engine, id)?.claim.label === 'Teleport to the Tower', 'a defeat report also offers Teleport to the Tower');
    check(state.villageState(id).activeDefenderRanks.join(',') === '4,4', 'only the surviving defender ranks persist in village state');
    check(JSON.stringify(state.villageState(id).rewards) === stock, 'failed raids do not consume or reroll weekly stock');
    check(report.goldFound === 0 && report.crystalsFound === 0 && report.lootCopies.length === 0 && report.prisonersFound.length === 0, 'defeat reserves no village rewards');
    check(state.missionState(id) === 'COMPLETED_UNCLAIMED' && !canLaunchRaid(state, id, squad), 'unclaimed failure keeps the village and squad reserved');
    const gold = state.gold;
    check(engine.claimReport(id) && state.missionState(id) === 'AVAILABLE', 'Claim unlocks failed village in the same week');
    check(state.gold === gold && !state.everClaimedMissions.has(id), 'failed Claim grants neither money nor permanent completion');
    check(state.minions.every(minion => minion.injured) && state.minions[0].activity.type === 'treatment', 'defeated participants become injured and enter recovery');
    check(!canLaunchRaid(state, id, [squad[0]]), 'injured recovering minion cannot raid');
    engine.forceCompleteProcess(findProcess(engine, 'rest').id);
    for (let i = 0; i < squad.length; i++) engine.forceCompleteProcess(findProcess(engine, 'treatment').id);
    check(state.minions.every(minion => !minion.injured) && canLaunchRaid(state, id, squad), 'treatment restores raid eligibility');
    state.minions[0].rank = 5;
    check(engine.launchRaid(id, squad), 'recovered squad retries with no fee or retry limit');
    const retry = findProcess(engine, 'raid') as RaidProcess;
    check(retry.defenderRanks?.join(',') === '4,4', 'the retry snapshots only surviving ranks');
    engine.forceCompleteProcess(retry.id);
    check(state.pendingReports.get(id)!.success, 'retry can succeed against the smaller garrison');
    check(buildRaidReportViewModel(engine, id)?.defenderResultLabel === 'Defenders incapacitated: 3 · Remaining: 0 of 3',
        'the retry report counts defender losses from both raids');
    engine.claimReport(id);
    check(state.missionState(id) === 'COOLDOWN' && state.everClaimedMissions.has(id), 'successful Claim keeps village unavailable for this week');
    check(state.villageState(id).activeDefenderRanks.length === 0 && state.villageState(id).rewards.gold === 0, 'victory consumes the current garrison and stock');
    const afterGold = state.gold;
    check(!engine.claimReport(id) && state.gold === afterGold, 'duplicate Claim cannot duplicate rewards');
}

console.log("\n[22] Simultaneous raids reserve separate villages and squads");
{
    const engine = new GameEngine();
    const state = engine.state;
    const squad = state.minions.map(m => m.id);
    check(engine.launchRaid('t1_millbrook', [squad[0]]), 'first small squad starts a raid');
    check(engine.launchRaid('t1_stonebridge', [squad[1]]), 'disjoint squad raids another village simultaneously');
    check(!engine.launchRaid('t1_fallowcreek', [squad[0]]), 'simultaneous raids cannot share a minion');
    check(!engine.launchRaid('t1_millbrook', [squad[2]]), 'one village cannot have two unresolved raids');
    state.rng = () => 0;
    engine.forceCompleteProcess(state.processes.find(p => p.type === 'raid' && p.missionId === 't1_stonebridge')!.id);
    const report = state.pendingReports.get('t1_stonebridge')!;
    check(!report.success && report.defenderLosses === 0, 'a lone Rookie is defeated by the full Stonebridge garrison');
    check(state.missionState('t1_millbrook') === 'RUNNING', 'one battle can resolve while the other raid is running');
    check(!engine.launchRaid('t1_fallowcreek', [squad[1]]), 'returned but unclaimed minion remains reserved');
}

console.log("\n[23] Weekly recovery isolates running raids and frozen reports");
{
    const weekHours = CONFIG.constants.weekDays * 24;
    for (const success of [true, false]) {
        const engine = new GameEngine();
        const state = engine.state;
        state.hours = weekHours - CLOCK;
        state.rng = () => 0;
        const id = 't1_millbrook';
        const squad = state.minions.map(m => m.id);
        state.villageState(id).activeDefenderRanks = success ? [1, 1] : [1, 4];
        state.everClaimedMissions.add('t1_stonebridge');
        state.unlockedTiers.add(2);
        state.villageState('t1_stonebridge').activeDefenderRanks = [];
        state.villageState('t1_stonebridge').raided = true;
        state.villageState('t1_stonebridge').rewards.gold = 999999;
        engine.launchRaid(id, squad);
        const raid = findProcess(engine, 'raid') as RaidProcess;
        raid.endHour += CLOCK; // keep the raid running across the weekly boundary
        const oldSnapshot = JSON.stringify(raid);
        spinQuiet(engine);
        check(state.week === 1 && state.villageState(id).week === 1, 'engine resets villages at the exact weekly boundary');
        check(JSON.stringify(raid) === oldSnapshot && squad.every(m => state.findMinion(m)!.activity.type === 'raid'), 'weekly reset preserves running raid and squad reservation');
        check(state.villageState('t1_stonebridge').activeDefenderRanks.join(',') === missionDef('t1_stonebridge').defenderRanks.join(','), 'weekly recovery restores the full ranked garrison');
        check(state.villageState('t1_stonebridge').rewards.gold < 999999, 'weekly rewards replace previous stock rather than accumulating');
        check(state.everClaimedMissions.has('t1_stonebridge') && state.unlockedTiers.has(2), 'weekly recovery retains permanent completion and tier unlocks');
        check(state.missionState('t1_stonebridge') === 'AVAILABLE' && state.missionState(id) === 'RUNNING', 'successful villages reopen while unresolved raids stay locked');
        const refreshedVillage = JSON.stringify(state.villageState(id));
        engine.forceCompleteProcess(raid.id);
        const report = state.pendingReports.get(id)!;
        check(report.success === success && report.raidWeek === 0, 'cross-week raid uses the launch-week garrison and week');
        check(report.defendersBefore === 2 && report.defendersRemaining === (success ? 0 : 1), 'cross-week result shows losses from the snapshotted garrison');
        check(JSON.stringify(state.villageState(id)) === refreshedVillage, 'cross-week resolution cannot damage or drain the new village');
        const legacyReportSave = JSON.parse(serializeGame(state)).state;
        delete legacyReportSave.villages;
        delete legacyReportSave.pendingReports[id].raidWeek;
        legacyReportSave.processes.push({ id: 'walkback_900', type: 'walkback', missionId: id,
            startHour: raid.endHour, endHour: raid.endHour + (raid.endHour - raid.startHour) });
        const migratedReport = deserializeGame(JSON.stringify(legacyReportSave))!;
        check(migratedReport.pendingReports.get(id)!.raidWeek === 0, 'legacy cross-week report recovers launch week from walkback duration');
        const migratedVillage = JSON.stringify(migratedReport.villageState(id));
        new GameEngine(migratedReport).claimReport(id);
        check(JSON.stringify(migratedReport.villageState(id)) === migratedVillage, 'legacy old report Claim cannot consume the new weekly village');
        const saved = deserializeGame(serializeGame(state));
        check(saved !== null && JSON.stringify(saved!.pendingReports.get(id)) === JSON.stringify(report), 'cross-week pending report survives save/load unchanged');
        const loaded = new GameEngine(saved!);
        const gold = saved!.gold;
        check(loaded.claimReport(id) && saved!.gold === gold + report.goldFound, 'old report awards its frozen rewards once');
        check(JSON.stringify(saved!.villageState(id)) === refreshedVillage && saved!.missionState(id) === 'AVAILABLE', 'claiming old report leaves this week village available and untouched');
        check(!loaded.claimReport(id) && saved!.gold === gold + report.goldFound, 'old report cannot be claimed twice');
    }
    const engine = new GameEngine();
    const state = engine.state;
    state.hours = weekHours - CLOCK;
    state.rng = () => 0;
    engine.launchRaid('t1_millbrook', state.minions.map(m => m.id));
    engine.forceCompleteProcess(findProcess(engine, 'raid').id);
    const frozen = JSON.stringify(state.pendingReports.get('t1_millbrook'));
    spinQuiet(engine);
    check(JSON.stringify(state.pendingReports.get('t1_millbrook')) === frozen, 'weekly reset does not alter an already generated report');
    check(state.missionState('t1_millbrook') === 'COMPLETED_UNCLAIMED', 'old unclaimed report still prevents a duplicate village raid');
    const fresh = JSON.stringify(state.villageState('t1_millbrook'));
    engine.claimReport('t1_millbrook');
    check(JSON.stringify(state.villageState('t1_millbrook')) === fresh, 'claiming an old report preserves the new weekly village state');
}

console.log("\n[24] Save compatibility and permanent world completion");
{
    const engine = new GameEngine();
    const state = engine.state;
    state.villageState('t1_millbrook').activeDefenderRanks = [2, 1];
    state.purchasedUpgrades.add('wr_enemy_intel_1');
    engine.launchRaid('t1_millbrook', [state.minions[0].id]);
    engine.launchRaid('t1_stonebridge', [state.minions[1].id]);
    const json = serializeGame(state);
    const restored = deserializeGame(json)!;
    check(restored !== null && restored.villageState('t1_millbrook').activeDefenderRanks.join(',') === '2,1', 'save/load preserves the surviving defender ranks');
    check(restored.purchasedUpgrades.has('wr_enemy_intel_1') && restored.processes.filter(p => p.type === 'raid').length === 2, 'save/load preserves sets and simultaneous raids');
    check(JSON.stringify(restored.processes) === JSON.stringify(state.processes), 'raid snapshots persist exactly');
    check(!canLaunchRaid(restored, 't1_fallowcreek', [state.minions[0].id]), 'load restores minion reservation');
    check(restored.genId('test') === state.genId('test'), 'save/load preserves ID sequence');
    const countSave = JSON.parse(json);
    countSave.version = 1;
    for (const raid of countSave.state.processes) {
        raid.activeDefenders = raid.defenderRanks.length;
        delete raid.defenderRanks;
    }
    countSave.state.villages.t1_millbrook.activeDefenders = 2;
    delete countSave.state.villages.t1_millbrook.activeDefenderRanks;
    const countMigration = deserializeGame(JSON.stringify(countSave))!;
    check(countMigration.villageState('t1_millbrook').activeDefenderRanks.join(',') === '1,1', 'legacy village counts expand to configured ranks');
    const migratedRaid = countMigration.processes.find(p => p.type === 'raid' && p.missionId === 't1_millbrook') as RaidProcess;
    check(migratedRaid.defenderRanks?.join(',') === '1,1' && migratedRaid.endHour === state.processes[0].endHour,
        'legacy raid counts migrate while retaining their scheduled end time');
    const legacy = JSON.parse(json).state;
    delete legacy.villages;
    for (const raid of legacy.processes) for (const key of ['raidWeek', 'defenderRanks', 'rewards']) delete raid[key];
    legacy.missionClaimedWeek = { t1_fallowcreek: 0 };
    const migrated = deserializeGame(JSON.stringify(legacy))!;
    check(migrated !== null && migrated.villages.size === migrated.selectedMissionIds.size, 'legacy saves initialize only selected villages');
    check(migrated.missionState('t1_fallowcreek') === 'AVAILABLE', 'legacy unsuccessful weekly lock is removed');
    check(migrated.processes.filter(p => p.type === 'raid').every(p => p.raidWeek === 0 && p.rewards !== undefined), 'legacy active raids receive stable snapshots');
    check(deserializeGame('{broken') === null && deserializeGame('{"version":999,"state":{}}') === null, 'corrupt and future saves fail gracefully');
    const conflicting = JSON.parse(json);
    conflicting.state.processes[1].squad = conflicting.state.processes[0].squad;
    check(deserializeGame(JSON.stringify(conflicting)) === null, 'malformed save cannot assign one minion to two raids');
    let stored = '';
    check(saveGame(state, { setItem: (_key, value) => { stored = value; } }), 'storage adapter saves successfully');
    check(loadGame({ getItem: () => stored }) !== null, 'storage adapter loads successfully');
    check(!saveGame(state, { setItem: () => { throw new Error('unavailable'); } }), 'unavailable browser storage does not crash game');
    const completion = new GameEngine();
    for (const tier of CONFIG.worldTiers) completion.state.unlockedTiers.add(tier.tier);
    check(!hasWonGame(completion), 'unlocking the final tier does not win before clearing it');
    const selected = completion.state.activeMissions();
    for (const mission of selected.slice(0, -1)) completion.state.everClaimedMissions.add(mission.id);
    const last = selected.at(-1)!;
    completion.state.pendingReports.set(last.id, { missionId: last.id, success: true, squad: [], goldFound: 0, crystalsFound: 0, lootCopies: [], prisonersFound: [], injuredMinionIds: [] });
    completion.state.hours = 42;
    completion.claimReport(last.id);
    check(hasWonGame(completion) && completion.state.worldCompletedAtHour === 42, 'final successful Claim records complete-world elapsed time');
    completion.state.hours = CONFIG.constants.weekDays * 24;
    recoverVillages(completion.state);
    check(hasWonGame(completion) && completion.state.worldCompletedAtHour === 42, 'weekly recovery cannot erase victory or change the completion time');
}

console.log("\n[25] Enabled mission groups and saved world selection");
{
    const engine = new GameEngine(new GameState(() => 0));
    const state = engine.state;
    const missions = state.activeMissions();
    const opening = ["t1_millbrook", "t1_stonebridge", "t1_fallowcreek", "t1_oakhollow"];
    check(missions.filter(m => m.tier === 1).map(m => m.id).join(',') === opening.join(','), "only the first four missions appear in Tier 1");
    const map = buildWarRoomViewModel(engine, createWarRoomUiState());
    check(map.missions.map(m => m.id).join(',') === opening.join(','), "the opening map has exactly four mission pins");
    const groupCount = new Set(CONFIG.missions.filter(m => m.enabled).map(m => m.groupId)).size;
    check(missions.length === groupCount && new Set(missions.map(m => m.groupId)).size === groupCount
        && missions.every(m => m.enabled), "the world contains one enabled mission per populated group");
    // Only meaningful while some group offers alternates; the current world has one mission per group.
    const skipped = CONFIG.missions.find(m => m.enabled && !state.selectedMissionIds.has(m.id));
    if (skipped) {
        const differentRoll = new GameState(() => 0.99);
        check(differentRoll.activeMissions().some(m => !state.selectedMissionIds.has(m.id)), "different rolls choose different later missions");
        state.unlockedTiers.add(skipped.tier);
        check(!engine.launchRaid(skipped.id, [state.minions[0].id]) && !state.villages.has(skipped.id), "unselected missions cannot launch or generate rewards");
    }
    check(!engine.launchRaid("t1_duskhollow", [state.minions[0].id]), "disabled missions cannot launch");
    const restored = deserializeGame(serializeGame(state))!;
    restored.hours += CONFIG.constants.weekDays * 24;
    recoverVillages(restored);
    check([...restored.selectedMissionIds].join(',') === [...state.selectedMissionIds].join(',')
        && restored.villages.size === missions.length, "reloading and weekly recovery keep the chosen roster");

    engine.launchRaid(opening[0], [state.minions[0].id]);
    const legacy = JSON.parse(serializeGame(state));
    legacy.version = 2;
    delete legacy.state.selectedMissionIds;
    legacy.state.processes.find((p: Process) => p.type === 'raid').missionId = 't1_duskhollow';
    const migrated = new GameEngine(deserializeGame(JSON.stringify(legacy))!);
    check(!migrated.state.selectedMissionIds.has('t1_duskhollow')
        && migrated.state.missionState('t1_duskhollow') === 'RUNNING', "an old raid can finish when its mission leaves the roster");
    migrated.forceCompleteProcess(findProcess(migrated, 'raid').id);
    check(migrated.claimReport('t1_duskhollow') && migrated.state.missionState('t1_duskhollow') === 'LOCKED',
        "claiming an old raid releases the squad and retires the disabled mission");
}


console.log("\n[26] Interrogation claims and mission-configured upgrade rewards");
{
    const fresh = new GameEngine(new GameState(() => 0));
    check(fresh.state.acquiredUpgrades.size === 0 && fresh.state.purchasedUpgrades.size === 0, 'fresh games start with no unlocked or built upgrades');
    for (const def of CONFIG.upgrades) check(!fresh.buyUpgrade(def.id), `${def.id} cannot build before discovery`);
    for (const def of CONFIG.incrementalUpgrades) check(!fresh.buyIncremental(def.id), `${def.id} repeatable upgrade requires discovery`);
    const models = [buildDungeonViewModel(fresh), buildLaboratoryViewModel(fresh), buildQuartersViewModel(fresh),
        buildInfirmaryViewModel(fresh), buildTrainingHallViewModel(fresh, createTrainingHallUiState()),
        buildStorehouseViewModel(fresh, createStorehouseUiState()), buildWarRoomViewModel(fresh, createWarRoomUiState())];
    check(models.every(model => model.upgrades.every(card => card.hidden)), 'all seven rooms hide undiscovered upgrade cards');
    const upgradeIds = ['th_unlock_1_2', 'res_improved_weapons', 'qt_bed', 'dg_cell'];
    for (const [index, mission] of CONFIG.missions.slice(0, 4).entries()) {
        const engine = new GameEngine(new GameState(() => 0.99));
        const state = engine.state;
        state.gold = 1000;
        const pool = mission.prisoners[0].upgradeIds!;
        check(state.villageState(mission.id).rewards.prisoners[0]?.upgradeIds?.join(',') === pool.join(','), `${mission.name} guarantees its configured upgrade pool`);
        state.villageState(mission.id).activeDefenderRanks = []; // isolate capture/claim from combat RNG
        check(engine.launchRaid(mission.id, [state.minions[0].id]), 'test village raid launches');
        const launched = JSON.parse(serializeGame(state));
        if (index === 0) {
            launched.version = 6;
            launched.state.processes.find((process: { type: string }) => process.type === 'raid').rewards.prisoners = [{ rank: 1, upgradeId: pool[0] }];
        }
        const raiding = new GameEngine(deserializeGame(JSON.stringify(launched))!);
        raiding.forceCompleteProcess(findProcess(raiding, 'raid').id);
        const reportSave = JSON.parse(serializeGame(raiding.state));
        if (index === 0) {
            check(reportSave.state.pendingReports[mission.id].prisonersFound[0]?.upgradeIds?.[0] === pool[0], 'legacy raid snapshots migrate their prisoner rewards');
            reportSave.version = 6;
            reportSave.state.pendingReports[mission.id].prisonersFound = [{ rank: 1, upgradeId: pool[0] }];
        }
        const reported = new GameEngine(deserializeGame(JSON.stringify(reportSave))!);
        check(reported.claimReport(mission.id), 'saved report transfers prisoner configuration to Dungeon');
        const prisoner = reported.state.prisoners[0];
        check(prisoner.upgradeIds?.join(',') === pool.join(',') && !reported.claimInterrogation(prisoner.id), 'the pool survives raid and report reloads and early Claim cannot grant it');
        reported.state.rng = () => 0; // freeze a recruitment fallback beneath the guaranteed discovery
        const pop = reported.state.minions.length;
        reported.forceCompleteProcess(findProcess(reported, 'dungeon').id);
        check(prisoner.outcome?.type === 'upgrade' && prisoner.outcome.upgradeId === upgradeIds[index]
            && !reported.state.acquiredUpgrades.has(upgradeIds[index]), 'timer freezes the selected reward without granting it');
        check(freeCells(reported.state) === 0 && !admitPrisoner(reported.state, {rank:1}), 'ready prisoners retain their cells');
        const ready = new GameEngine(deserializeGame(serializeGame(reported.state))!);
        ready.state.rng = () => { throw new Error('Claim must not reroll'); };
        check(buildDungeonViewModel(ready).cells[0].prisoner?.canClaim === true, 'ready prisoner exposes Claim after reload');
        const gold = ready.state.gold, xp = ready.state.towerXp;
        handleDungeonAction(ready, {type:'claimRequested', prisonerId:prisoner.id});
        check(ready.state.acquiredUpgrades.has(upgradeIds[index]) && !ready.state.purchasedUpgrades.has(upgradeIds[index]), 'Claim unlocks construction without completing the upgrade');
        check(ready.state.gold === gold && ready.state.towerXp === xp && ready.state.minions.length === pop, 'upgrade Claim spends nothing and never recruits or grants XP');
        check(ready.state.prisoners.length === 0 && !ready.claimInterrogation(prisoner.id), 'Claim frees the cell exactly once');
        check(buildInterrogationResultViewModel(ready)?.reward?.name !== undefined, 'result contains an upgrade reward card');
        const room = [buildTrainingHallViewModel(ready, createTrainingHallUiState()), buildLaboratoryViewModel(ready), buildQuartersViewModel(ready), buildDungeonViewModel(ready)][index];
        check(room.upgrades.filter(card => !card.hidden).length === 1, 'only the discovered card appears in its destination room');
        const incremental = index >= 2;
        check(incremental ? ready.buyIncremental(upgradeIds[index]) : ready.buyUpgrade(upgradeIds[index]), 'discovered upgrade can be constructed normally');
        ready.forceCompleteProcess(findProcess(ready, incremental ? 'incrementalUpgrade' : 'upgrade').id);
        check(index === 0 ? ready.state.isTrainingTransitionUnlocked(1) : index === 1 ? ready.state.effectiveAttack(1) === CONFIG.ranks[0].attack + 1
            : index === 2 ? ready.state.bedCount() === CONFIG.startingBalance.beds + 1 : ready.state.dungeonCellCount() === CONFIG.startingBalance.dungeonCells + 1,
            'construction applies the configured reward effect');
        ready.dismissInterrogationResult();
        for (const id of pool) ready.state.acquireUpgrade(id);
        ready.state.rng = () => 0.99;
        admitPrisoner(ready.state, mission.prisoners[0]); assignCells(ready.state, ready.state.hours);
        ready.forceCompleteProcess(findProcess(ready, 'dungeon').id);
        ready.claimInterrogation(ready.state.prisoners[0].id);
        check(ready.state.interrogationResult?.title === 'Prisoner died' && ready.state.minions.length === pop,
            'repeat upgrade prisoners fall back to the saved death roll');
    }
    for (const mission of CONFIG.missions) for (const prisoner of mission.prisoners) {
        check(prisoner.captureChance >= 0 && prisoner.captureChance <= 1 && prisoner.rank >= 1 && prisoner.rank <= CONFIG.ranks.length
            && (prisoner.upgradeIds ?? []).every(id => [...CONFIG.upgrades, ...CONFIG.incrementalUpgrades].some(def => def.id === id)), 'mission prisoner data is valid');
    }
}
console.log("\n[27] Regular prisoner outcomes and save migration");
{
    for (const [roll, expected] of [[0, 'recruit'], [0.99, 'death']] as const) {
        const engine = new GameEngine();
        engine.state.minions.pop();
        const pop = engine.state.minions.length;
        const prisoner = {rank:2};
        check(admitPrisoner(engine.state, prisoner) && !admitPrisoner(engine.state, prisoner), 'admission reserves capacity before scheduling');
        assignCells(engine.state, 0);
        const processing = new GameEngine(deserializeGame(serializeGame(engine.state))!);
        processing.state.rng = () => roll;
        spinQuiet(processing, processing.state.dungeonClocks(2));
        check(processing.state.prisoners[0].outcome?.type === expected && processing.state.minions.length === pop, 'scheduler prepares the configured outcome without consuming the prisoner');
        const ready = new GameEngine(deserializeGame(serializeGame(processing.state))!);
        const id = ready.state.prisoners[0].id;
        ready.state.rng = () => { throw new Error('Saved results must not reroll'); };
        check(ready.claimInterrogation(id), `saved ${expected} result is claimable`);
        check(ready.state.minions.length === pop + (expected === 'recruit' ? 1 : 0), 'only recruitment adds a minion');
        if (expected === 'recruit') check(ready.state.minions.at(-1)?.rank === 2 && ready.state.minions.at(-1)?.tired === true && ready.state.minions.at(-1)?.injured === true, 'recruit preserves rank and saved injury roll');
        check(ready.state.prisoners.length === 0 && deserializeGame(serializeGame(ready.state))?.interrogationResult?.title === ready.state.interrogationResult?.title, 'claimed result persists and prisoner stays removed');
    }
    const engine = new GameEngine();
    engine.acquireUpgrade('sh_storage_1'); engine.buyUpgrade('sh_storage_1');
    engine.state.purchasedUpgrades.add('res_improved_weapons');
    const old = JSON.parse(serializeGame(engine.state)); old.version = 3;
    old.state.acquiredUpgrades = [...CONFIG.upgrades, ...CONFIG.incrementalUpgrades].map(def => def.id);
    old.state.villages.t1_millbrook.rewards.prisoners = [1];
    old.state.prisoners = [{id:'prisoner_999',rank:2,processId:null}];
    const migrated = deserializeGame(JSON.stringify(old))!;
    check(!!migrated && migrated.acquiredUpgrades.size === 2 && migrated.acquiredUpgrades.has('sh_storage_1') && migrated.acquiredUpgrades.has('res_improved_weapons'), 'legacy migration retains constructed/running upgrades and removes old default availability');
    check(migrated.prisoners[0].rank === 2 && migrated.villageState('t1_millbrook').rewards.prisoners[0].upgradeIds?.[0] === 'th_unlock_1_2', 'legacy prisoners and village stocks migrate to configured definitions');
    const invalid = JSON.parse(serializeGame(migrated)); invalid.state.prisoners[0].outcome = {type:'upgrade',upgradeId:'unknown'};
    check(deserializeGame(JSON.stringify(invalid)) === null, 'invalid pending rewards are rejected');
}


console.log("\n[28] Discovery fallback, capacity, and ransom");
{
    const ready = (engine: GameEngine, prisoner: PrisonerDef, roll = 0) => {
        check(admitPrisoner(engine.state, prisoner), 'fallback fixture fits a cell');
        assignCells(engine.state, engine.state.hours);
        engine.state.rng = () => roll;
        engine.forceCompleteProcess(findProcess(engine, 'dungeon').id);
        return engine.state.prisoners.at(-1)!.id;
    };
    const deathThreshold = 1 - CONFIG.constants.prisonerDeathChance;
    for (const rank of [1, 3, 5]) for (const roll of [0, deathThreshold - 0.01]) {
        const engine = new GameEngine();
        const id = ready(engine, {rank}, roll);
        const gold = engine.state.gold;
        const saved = deserializeGame(serializeGame(engine.state))!;
        const loaded = new GameEngine(saved);
        saved.rng = () => { throw new Error('Claim must use stored random choices'); };
        const expected = saved.prisoners[0].fallbackOutcome;
        check(expected?.type === 'recruit', 'rolls below the death threshold prepare a recruitment attempt');
        check(loaded.claimInterrogation(id), 'full population falls through to ransom');
        const payout = saved.gold - gold;
        check(payout >= Math.round(rank * 25 * 0.9) && payout <= Math.round(rank * 25 * 1.1)
            && saved.interrogationResult?.gold === payout, 'ransom scales by rank with small saved random variation');
        check(!loaded.claimInterrogation(id) && saved.gold === gold + payout, 'ransom is credited exactly once');
    }
    for (const roll of [deathThreshold, 0.99]) {
        const engine = new GameEngine(); const gold = engine.state.gold;
        const id = ready(engine, {rank:2}, roll);
        engine.claimInterrogation(id);
        check(engine.state.interrogationResult?.title === 'Prisoner died' && engine.state.gold === gold,
            'rolls at or above the death threshold remain fatal when no recruitment bed is available');
    }
    const duplicate = new GameEngine();
    duplicate.state.incrementalLevels.set('dg_cell', 1);
    duplicate.state.minions.pop();
    const weaponPool = { rank: 1, upgradeIds: ['res_improved_weapons', 'res_improved_armor'] };
    const first = ready(duplicate, weaponPool);
    const second = ready(duplicate, weaponPool);
    const pop = duplicate.state.minions.length;
    check(duplicate.claimInterrogation(first), 'first duplicate grants the new upgrade');
    check(!duplicate.claimInterrogation(second), 'an unread result cannot be overwritten by another Claim');
    const roundtrip = new GameEngine(deserializeGame(serializeGame(duplicate.state))!);
    check(buildInterrogationResultViewModel(roundtrip)?.reward?.name === 'Improved Weapons', 'unread popup result survives reload');
    roundtrip.dismissInterrogationResult();
    roundtrip.state.rng = () => { throw new Error('Duplicate fallback must not reroll'); };
    check(roundtrip.claimInterrogation(second) && roundtrip.state.minions.length === pop + 1
        && !roundtrip.state.acquiredUpgrades.has('res_improved_armor'), 'a duplicate frozen upgrade falls through to stored recruitment');
    roundtrip.dismissInterrogationResult();
    const remaining = ready(roundtrip, weaponPool);
    check(roundtrip.claimInterrogation(remaining) && roundtrip.state.interrogationResult?.upgradeId === 'res_improved_armor',
        'subsequent interrogations filter out upgrades already acquired');

    const highRoll = new GameEngine();
    const armor = ready(highRoll, weaponPool, 0.99);
    const invalidPool = JSON.parse(serializeGame(highRoll.state));
    invalidPool.state.prisoners[0].upgradeIds = ['res_improved_weapons'];
    check(deserializeGame(JSON.stringify(invalidPool)) === null, 'a frozen upgrade must belong to the prisoner pool');
    const savedArmor = new GameEngine(deserializeGame(serializeGame(highRoll.state))!);
    savedArmor.state.rng = () => { throw new Error('Claim must preserve the rolled upgrade'); };
    check(savedArmor.claimInterrogation(armor) && savedArmor.state.interrogationResult?.upgradeId === 'res_improved_armor',
        'a high roll selects the second entry and survives reload without rerolling');
    const capacity = new GameEngine(); capacity.state.incrementalLevels.set('dg_cell', 1); capacity.state.minions.pop();
    const a = ready(capacity, {rank:1}), b = ready(capacity, {rank:1});
    capacity.claimInterrogation(a); capacity.dismissInterrogationResult();
    check(capacity.claimInterrogation(b) && capacity.state.interrogationResult?.title === 'Ransom received',
        'a second recruit rechecks bed capacity at Claim');

    const secret = new GameEngine(); secret.state.incrementalLevels.set('dg_cell', 1);
    const location = 't2_thornwall';
    const one = ready(secret, {rank:2,revealLocationId:location});
    const two = ready(secret, {rank:2,revealLocationId:location});
    const missionSelection = [...secret.state.selectedMissionIds].join(',');
    check(secret.claimInterrogation(one) && secret.state.revealedLocations.has(location), 'first secret is recorded as revealed');
    check(secret.state.logLines.at(-1)?.includes('Thornwall') === true && [...secret.state.selectedMissionIds].join(',') === missionSelection,
        'secret describes its location without changing map availability');
    secret.dismissInterrogationResult();
    const reloaded = new GameEngine(deserializeGame(serializeGame(secret.state))!);
    reloaded.state.rng = () => { throw new Error('Repeat secret fallback must not reroll'); };
    check(reloaded.claimInterrogation(two) && reloaded.state.interrogationResult?.title === 'Ransom received',
        'already revealed secrets fall through after reload');

    const legacy = new GameEngine();
    const id = ready(legacy, {rank:2,upgradeIds:['res_improved_armor']});
    const v4 = JSON.parse(serializeGame(legacy.state)); v4.version = 4;
    v4.state.prisoners[0].upgradeId = 'res_improved_armor';
    delete v4.state.prisoners[0].upgradeIds;
    delete v4.state.prisoners[0].fallbackOutcome;
    const firstLoad = deserializeGame(JSON.stringify(v4))!, nextLoad = deserializeGame(JSON.stringify(v4))!;
    check(firstLoad.acquiredUpgrades.size === legacy.state.acquiredUpgrades.size && firstLoad.prisoners[0].id === id
        && JSON.stringify(firstLoad.prisoners[0].fallbackOutcome) === JSON.stringify(nextLoad.prisoners[0].fallbackOutcome),
        'version 4 pending discoveries receive a stable fallback without losing progression');
}

console.log("\n[29] Dungeon cell upgrade save migration");
{
    const engine = new GameEngine(new GameState(() => 0));
    const legacy = JSON.parse(serializeGame(engine.state));
    const missionId = 't1_oakhollow';
    legacy.version = 5;
    legacy.state.hours = 2;
    legacy.state.towerXp = 4;
    legacy.state.acquiredUpgrades = ['dg_cell_1', 'dg_cell_2'];
    legacy.state.purchasedUpgrades = ['dg_cell_1'];
    legacy.state.processes = [{ id: 'upgrade_42', type: 'upgrade', startHour: 1, endHour: 4, upgradeId: 'dg_cell_2' }];
    legacy.state.villages[missionId].rewards.prisoners = [{ rank: 1, upgradeId: 'dg_cell_1' }];
    legacy.state.prisoners = [{ id: 'prisoner_43', rank: 1, processId: null, upgradeId: 'dg_cell_2',
        outcome: { type: 'upgrade', upgradeId: 'dg_cell_2' }, fallbackOutcome: { type: 'recruit', injured: true, ransomGold: 27 } }];
    legacy.state.interrogationResult = { title: 'Upgrade unlocked', message: 'Extra Cell I is available.', pausedBeforeClaim: false, upgradeId: 'dg_cell_1' };

    const migrated = deserializeGame(JSON.stringify(legacy))!;
    check(migrated.incrementalLevel('dg_cell') === 1 && migrated.dungeonCellCount() === CONFIG.startingBalance.dungeonCells + 1
        && migrated.purchasedUpgrades.size === 0 && [...migrated.acquiredUpgrades].join(',') === 'dg_cell',
        'legacy purchases and discoveries become levels of the repeatable cell upgrade');
    const prisoner = migrated.prisoners[0];
    check(prisoner.upgradeIds?.[0] === 'dg_cell' && prisoner.outcome?.type === 'upgrade' && prisoner.outcome.upgradeId === 'dg_cell'
        && prisoner.fallbackOutcome?.type === 'recruit' && prisoner.fallbackOutcome.ransomGold === 27
        && migrated.interrogationResult?.upgradeId === 'dg_cell' && migrated.villageState(missionId).rewards.prisoners[0]?.upgradeIds?.[0] === 'dg_cell',
        'saved cell rewards use the new ID and keep their frozen prisoner outcomes');

    const resumed = new GameEngine(deserializeGame(serializeGame(migrated))!);
    const process = findProcess(resumed, 'incrementalUpgrade');
    check(process.type === 'incrementalUpgrade' && process.id === 'upgrade_42' && process.upgradeId === 'dg_cell'
        && process.startHour === 1 && process.endHour === 4
        && !resumed.buyIncremental('dg_cell'), 'in-flight cell construction retains its original timer and blocks another purchase');
    resumed.forceCompleteProcess(process.id);
    check(resumed.state.incrementalLevel('dg_cell') === 2 && resumed.state.towerXp === 10
        && nextCost('dg_cell', 2) === 190 && nextDuration('dg_cell', 2) === clocksToHours(1),
        'legacy construction grants its original XP and advances the repeatable cost curve');

    legacy.state.purchasedUpgrades.push('dg_cell_2');
    legacy.state.processes = [];
    const bothBuilt = deserializeGame(JSON.stringify(legacy))!;
    check(bothBuilt.incrementalLevel('dg_cell') === 2 && bothBuilt.dungeonCellCount() === CONFIG.startingBalance.dungeonCells + 2,
        'both old cell purchases contribute to capacity');
}

console.log("\n[30] Wheel of Fortune: spins, sectors, Spin Log, and migration");
{
    const engine = new GameEngine(new GameState(() => 0));
    const state = engine.state;
    check(state.clock === 0 && state.spinLog.length === 0, 'a new game starts at the first clock with an empty Spin Log');
    const result = engine.spin()!;
    check(result.sector.id === currentWheel(state).sectors[0].id && result.sectorIndex === 0 && state.lastSectorId === result.sector.id,
        'a spin lands a sector by weight and remembers it for the wheel');
    check(state.clock === 1 && state.spinLog.length === 1 && state.spinLog[0].clock === 1, 'each spin advances exactly one clock and adds one log block');
    spinQuiet(engine, 2);
    check(state.spinLog.at(-1)!.lines.some(line => line.includes('Nightfall')) && state.minions.every(m => m.tired),
        'entering the Night clock applies nightfall and logs it');
    check(state.processes.filter(p => p.type === 'rest').length === 3, 'tired minions take beds after nightfall in the same spin');
    spinQuiet(engine);
    check(state.minions.every(m => !m.tired) && state.spinLog.at(-1)!.lines.some(line => line.includes('finished resting')),
        'one clock of rest through the Night clears fatigue by Morning');

    const sectorEngine = (wheelId: string) => {
        const e = new GameEngine(new GameState(() => 0));
        e.state.weekEvent = { ...e.state.weekEvent!, wheelId };
        return e;
    };
    const gold = sectorEngine('standard');
    const goldBefore = gold.state.gold;
    gold.spin({ sectorId: 'tribute' });
    check(gold.state.gold === goldBefore + 30 && gold.state.spinLog.at(-1)!.lines.at(-1)!.includes('+30 Gold'), 'Tribute pays Gold and logs it');
    const hurt = sectorEngine('standard');
    hurt.spin({ sectorId: 'accident' });
    check(hurt.state.minions.filter(m => m.injured).length === 1 && hurt.state.processes.some(p => p.type === 'treatment'),
        'Accident injures one idle minion, who goes straight to the Infirmary');
    const rest = sectorEngine('standard');
    for (const minion of rest.state.minions) minion.tired = true;
    rest.state.processes = [];
    const freeBeds = rest.state.bedCount();
    rest.state.minions.push({ id: 'minion_extra', rank: 1, tired: true, injured: false, activity: { type: 'idle' }, waitingSince: 0 });
    rest.spin({ sectorId: 'restful_hour' });
    check(rest.state.minions.filter(m => m.activity.type === 'idle').every(m => !m.tired)
        && rest.state.processes.filter(p => p.type === 'rest').length === freeBeds,
        'Restful Hour clears fatigue from minions still waiting for a bed');
    const reinforce = sectorEngine('standard');
    const garrison = () => reinforce.state.activeMissions().filter(m => m.tier === 1)
        .reduce((total, m) => total + reinforce.state.villageState(m.id).activeDefenderRanks.length, 0);
    const before = garrison();
    reinforce.spin({ sectorId: 'reinforcements' });
    check(garrison() === before + 1, 'Reinforcements adds one defender to a raidable village');
    const thieves = sectorEngine('gold');
    thieves.state.gold = 1000;
    thieves.spin({ sectorId: 'thieves' });
    check(thieves.state.gold === 940, 'Thieves takes 10% of Gold up to its cap');
    const haste = sectorEngine('dragon');
    for (const tier of CONFIG.worldTiers) haste.state.unlockedTiers.add(tier.tier);
    const far = haste.state.activeMissions().find(m => m.durationClocks === 2)!;
    check(haste.launchRaid(far.id, [haste.state.minions[0].id]), 'a far raid launches');
    const farRaid = findProcess(haste, 'raid');
    check(farRaid.endHour - farRaid.startHour === clocksToHours(2), 'far raids take two clocks');
    haste.spin({ sectorId: 'tailwind' });
    check(farRaid.endHour === haste.state.hours + CLOCK, 'Tailwind cannot finish a raid sooner than the next spin');

    const roundtrip = deserializeGame(serializeGame(state))!;
    check(roundtrip.spinLog.length === state.spinLog.length && roundtrip.clock === state.clock && roundtrip.weekEvent?.title === state.weekEvent?.title,
        'the Spin Log, clock, and weekly event survive a reload');

    const legacy = JSON.parse(serializeGame(new GameEngine(new GameState(() => 0)).state));
    legacy.version = 7;
    legacy.state.hours = 31.5;
    delete legacy.state.weekEvent;
    delete legacy.state.weekAnnouncement;
    delete legacy.state.spinLog;
    legacy.state.processes = [{ id: 'walkback_77', type: 'walkback', startHour: 30, endHour: 36, missionId: 't1_millbrook' }];
    const migrated = deserializeGame(JSON.stringify(legacy))!;
    check(migrated.hours === 36 && migrated.processes.length === 0, 'old saves snap forward to the next clock and drop walk-back timers');
    const loaded = new GameEngine(migrated);
    check(loaded.state.weekEvent !== null && loaded.state.weekAnnouncement === null, 'loading an old save picks a wheel without a duplicate New Week popup');
}

console.log("\n[31] Training takes four clocks; Training Efficiency removes one each");
{
    const engine = new GameEngine(new GameState(() => 0));
    const state = engine.state;
    check(state.trainingClocks() === 4, 'every training starts at four clocks');
    for (const id of ['th_eff_1', 'th_eff_2', 'th_eff_3']) state.purchasedUpgrades.add(id);
    check(state.trainingClocks() === 1, 'three Training Efficiency upgrades bring training down to one clock');
    state.purchasedUpgrades.add('th_unlock_1_2');
    state.gold = 1000;
    const minion = state.minions.find(m => m.rank === 1 && m.activity.type === 'idle')!;
    check(engine.startTraining(minion.id), 'training starts');
    const training = findProcess(engine, 'training');
    check(training.endHour - training.startHour === clocksToHours(1), 'the training timer uses the shortened clocks');
}

console.log(`\n== All ${passed} checks passed ==`);
