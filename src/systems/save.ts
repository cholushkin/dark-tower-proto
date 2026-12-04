import { CONFIG } from '../data/config';
import { GameState, pickMissionIds } from '../model/GameState';
import type { BattleReplay, BattleReplayUnit, RaidProcess, RaidReportDraft, VillageRewards, VillageState } from '../model/types';
import { ensureRaidSnapshot, initializeVillages, missionDef, raidWeekForReport, recoverVillages, updateMissionProgression } from './world';
import { ransomGold } from './dungeon';

export const SAVE_KEY = 'dark-tower-save';
export const SAVE_VERSION = 8;

type JsonRecord = Record<string, unknown>;
const record = (value: unknown): value is JsonRecord =>
    value !== null && typeof value === 'object' && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const nonnegative = (value: unknown): value is number => finite(value) && value >= 0;
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(v => typeof v === 'string');
const itemIds = (value: unknown): value is string[] => strings(value)
    && value.every(id => CONFIG.items.some(item => item.id === id));
const count = (value: unknown): value is number => nonnegative(value) && Number.isInteger(value);
const optionalCount = (value: unknown): value is number | undefined => value === undefined || count(value);
const rank = (value: unknown): value is number => count(value) && value >= 1 && value <= CONFIG.ranks.length;
const ranks = (value: unknown): value is number[] => Array.isArray(value) && value.every(rank);
const upgradeId = (value: unknown): value is string => typeof value === 'string'
    && [...CONFIG.upgrades, ...CONFIG.incrementalUpgrades].some(def => def.id === value);
function validPrisonerDef(value: unknown): boolean {
    return record(value) && rank(value.rank)
        && value.upgradeId === undefined
        && (value.upgradeIds === undefined || (strings(value.upgradeIds) && value.upgradeIds.every(upgradeId)))
        && (value.revealLocationId === undefined || typeof value.revealLocationId === 'string');
}
const prisonerDefs = (value: unknown): boolean => Array.isArray(value) && value.every(validPrisonerDef);
function validOutcome(value: unknown): boolean {
    if (!record(value)) return false;
    switch (value.type) {
        case 'recruit': return typeof value.injured === 'boolean' && count(value.ransomGold) && value.ransomGold > 0;
        case 'death': return true;
        case 'reveal': return typeof value.locationId === 'string' && value.locationId.length > 0;
        case 'upgrade': return upgradeId(value.upgradeId);
        default: return false;
    }
}

/** Existing construction/effects survive; former default availability is no longer an unlock. */
function migratePrisoners(saved: JsonRecord): void {
    const definition = (value: unknown, missionId?: string): unknown => {
        if (!rank(value)) return value;
        const configured = CONFIG.missions.find(mission => mission.id === missionId)?.prisoners.find(p => p.rank === value);
        if (configured) { const { captureChance: _chance, ...prisoner } = configured; return prisoner; }
        return { rank: value };
    };
    const rewards = (value: unknown, missionId?: string) => {
        if (record(value) && Array.isArray(value.prisoners)) value.prisoners = value.prisoners.map(p => definition(p, missionId));
    };
    if (Array.isArray(saved.prisoners)) for (const prisoner of saved.prisoners) {
        if (record(prisoner) && prisoner.recruitChance === undefined) Object.assign(prisoner, definition(prisoner.rank));
    }
    for (const [missionId, village] of mapEntries(saved.villages) ?? []) if (record(village)) rewards(village.rewards, missionId);
    for (const [missionId, report] of mapEntries(saved.pendingReports) ?? []) {
        if (record(report) && Array.isArray(report.prisonersFound)) report.prisonersFound = report.prisonersFound.map(p => definition(p, missionId));
    }
    const acquired = new Set(strings(saved.purchasedUpgrades) ? saved.purchasedUpgrades : []);
    for (const [id, level] of mapEntries(saved.incrementalLevels) ?? []) if (nonnegative(level) && level > 0) acquired.add(id);
    if (Array.isArray(saved.processes)) for (const process of saved.processes) {
        if (!record(process)) continue;
        if (process.type === 'raid') rewards(process.rewards, typeof process.missionId === 'string' ? process.missionId : undefined);
        if ((process.type === 'upgrade' || process.type === 'incrementalUpgrade') && typeof process.upgradeId === 'string') acquired.add(process.upgradeId);
    }
    saved.acquiredUpgrades = [...acquired];
}

/** Old ready prisoners lack fallback rolls. Derive stable choices from their ID, never reroll on load. */
function migrateInterrogationClaims(saved: JsonRecord): void {
    if (!Array.isArray(saved.prisoners)) return;
    for (const prisoner of saved.prisoners) {
        if (!record(prisoner) || !record(prisoner.outcome) || !rank(prisoner.rank)) continue;
        const outcome = prisoner.outcome;
        if (outcome.type === 'recruit') outcome.ransomGold ??= ransomGold(prisoner.rank, 0.5);
        const hash = [...String(prisoner.id)].reduce((value, char) => (value * 31 + char.charCodeAt(0)) >>> 0, 0);
        prisoner.fallbackOutcome = outcome.type === 'recruit' || outcome.type === 'death' ? { ...outcome }
            : hash % 2 === 0 ? { type: 'death' } : { type: 'recruit', injured: hash % 4 === 1, ransomGold: ransomGold(prisoner.rank, (hash % 101) / 100) };
        if (outcome.type === 'reveal' && !outcome.locationId) prisoner.outcome = prisoner.fallbackOutcome;
        else if (outcome.type === 'reveal' && !prisoner.revealLocationId) prisoner.revealLocationId = outcome.locationId;
    }
}

/** Convert each purchased fixed cell into a level and retain any construction already paid for. */
function migrateDungeonCells(saved: JsonRecord): void {
    const cellId = 'dg_cell';
    const isFixedCell = (id: unknown): boolean => id === 'dg_cell_1' || id === 'dg_cell_2';
    const migrateReward = (value: unknown): void => {
        if (record(value) && isFixedCell(value.upgradeId)) value.upgradeId = cellId;
    };
    const migrateRewards = (value: unknown): void => {
        if (record(value) && Array.isArray(value.prisoners)) value.prisoners.forEach(migrateReward);
    };

    let built = 0;
    if (strings(saved.purchasedUpgrades)) {
        built = new Set(saved.purchasedUpgrades.filter(isFixedCell)).size;
        saved.purchasedUpgrades = saved.purchasedUpgrades.filter(id => !isFixedCell(id));
    }
    if (built > 0) {
        const entries = mapEntries(saved.incrementalLevels === undefined ? {} : saved.incrementalLevels);
        if (entries) {
            const levels = new Map(entries);
            const existingLevel = levels.has(cellId) ? levels.get(cellId) : 0;
            if (count(existingLevel)) levels.set(cellId, existingLevel + built);
            saved.incrementalLevels = [...levels];
        }
    }

    let building = false;
    if (Array.isArray(saved.processes)) for (const process of saved.processes) {
        if (!record(process)) continue;
        if (process.type === 'raid') migrateRewards(process.rewards);
        if (process.type === 'upgrade' && isFixedCell(process.upgradeId)) {
            process.completionXp = process.upgradeId === 'dg_cell_2' ? 6 : 4;
            process.type = 'incrementalUpgrade';
            process.upgradeId = cellId;
            building = true;
        }
    }
    if (saved.acquiredUpgrades === undefined || strings(saved.acquiredUpgrades)) {
        const acquired = new Set((saved.acquiredUpgrades ?? []).map(id => isFixedCell(id) ? cellId : id));
        if (built > 0 || building) acquired.add(cellId);
        saved.acquiredUpgrades = [...acquired];
    }
    if (Array.isArray(saved.prisoners)) for (const prisoner of saved.prisoners) {
        if (!record(prisoner)) continue;
        migrateReward(prisoner);
        migrateReward(prisoner.outcome);
    }
    migrateReward(saved.interrogationResult);
    for (const [, village] of mapEntries(saved.villages) ?? []) if (record(village)) migrateRewards(village.rewards);
    for (const [, report] of mapEntries(saved.pendingReports) ?? []) {
        if (record(report) && Array.isArray(report.prisonersFound)) report.prisonersFound.forEach(migrateReward);
    }
}

function migratePrisonerUpgradeLists(saved: JsonRecord): void {
    const migratePrisoner = (value: unknown): void => {
        if (!record(value) || value.upgradeId === undefined) return;
        value.upgradeIds = [value.upgradeId];
        delete value.upgradeId;
    };
    const migrateRewards = (value: unknown): void => {
        if (record(value) && Array.isArray(value.prisoners)) value.prisoners.forEach(migratePrisoner);
    };
    if (Array.isArray(saved.prisoners)) saved.prisoners.forEach(migratePrisoner);
    if (Array.isArray(saved.processes)) for (const process of saved.processes) {
        if (record(process) && process.type === 'raid') migrateRewards(process.rewards);
    }
    for (const [, village] of mapEntries(saved.villages) ?? []) if (record(village)) migrateRewards(village.rewards);
    for (const [, report] of mapEntries(saved.pendingReports) ?? []) {
        if (record(report) && Array.isArray(report.prisonersFound)) report.prisonersFound.forEach(migratePrisoner);
    }
}

/**
 * Real-time saves move to clock turns: time snaps forward to the next clock, walk-back timers are
 * dropped (their reports stay pending and keep the launch week they imply), and the payday
 * deadline becomes the locked final spin of the week.
 */
function migrateToClockTurns(saved: JsonRecord): void {
    const clockHours = CONFIG.constants.clockHours;
    if (nonnegative(saved.hours)) saved.hours = Math.ceil(saved.hours / clockHours - 1e-9) * clockHours;
    if (!Array.isArray(saved.processes)) return;
    const reports = new Map(mapEntries(saved.pendingReports) ?? []);
    for (const process of saved.processes) {
        if (!record(process) || process.type !== 'walkback' || typeof process.missionId !== 'string') continue;
        const report = reports.get(process.missionId);
        if (!record(report) || report.raidWeek !== undefined || !nonnegative(process.startHour) || !nonnegative(process.endHour)) continue;
        // Walk-back lasted as long as the raid, which recovers the launch week.
        const launchHour = Math.max(0, process.startHour - (process.endHour - process.startHour));
        report.raidWeek = Math.floor(launchHour / (24 * CONFIG.constants.weekDays));
    }
    saved.processes = saved.processes.filter(process => !(record(process) && process.type === 'walkback'));
}

/** Uses the same readable map/set representation as the prototype's debug export. */
export function serializeGame(state: GameState): string {
    return JSON.stringify({ version: SAVE_VERSION, state }, (_key, value: unknown) => {
        if (value instanceof Set) return [...value];
        if (value instanceof Map) return Object.fromEntries(value);
        if (typeof value === 'function') return undefined;
        return value;
    });
}

function mapEntries(value: unknown): [string, unknown][] | null {
    if (record(value)) return Object.entries(value);
    if (Array.isArray(value) && value.every(entry => Array.isArray(entry) && entry.length === 2 && typeof entry[0] === 'string')) {
        return value as [string, unknown][];
    }
    return null;
}

function validProcess(value: unknown): boolean {
    if (!record(value) || typeof value.id !== 'string' || !nonnegative(value.startHour)
        || !nonnegative(value.endHour) || value.endHour < value.startHour) return false;
    switch (value.type) {
        case 'raid': return typeof value.missionId === 'string' && strings(value.squad) && value.squad.length > 0
            && new Set(value.squad).size === value.squad.length && optionalCount(value.raidWeek)
            && (value.defenderRanks === undefined ? optionalCount(value.activeDefenders) : ranks(value.defenderRanks))
            && (value.rewards === undefined || validRewards(value.rewards));
        case 'rest': return typeof value.minionId === 'string';
        case 'treatment': return typeof value.minionId === 'string' && (value.restStartHour === undefined
            || (nonnegative(value.restStartHour) && value.restStartHour >= value.startHour && value.restStartHour <= value.endHour));
        case 'training': return typeof value.minionId === 'string' && rank(value.fromRank) && rank(value.toRank);
        case 'sale': return typeof value.stackId === 'string' && typeof value.itemId === 'string'
            && nonnegative(value.count) && nonnegative(value.goldValue);
        case 'upgrade': return typeof value.upgradeId === 'string';
        case 'incrementalUpgrade': return typeof value.upgradeId === 'string' && optionalCount(value.completionXp);
        case 'dungeon': return typeof value.prisonerId === 'string' && nonnegative(value.rank);
        default: return false;
    }
}

function validRewards(value: unknown): value is VillageRewards {
    return record(value) && nonnegative(value.gold) && nonnegative(value.crystals) && itemIds(value.lootCopies)
        && prisonerDefs(value.prisoners);
}

function restoreRaidProcess(process: RaidProcess & { activeDefenders?: number }): RaidProcess {
    const { id, type, startHour, endHour, missionId, squad, raidWeek, defenderRanks, rewards, activeDefenders } = process;
    return {
        id, type, startHour, endHour, missionId, squad, raidWeek,
        defenderRanks: defenderRanks ?? (activeDefenders === undefined ? undefined : missionDef(missionId).defenderRanks.slice(0, activeDefenders)),
        rewards,
    };
}

function restoreVillage(missionId: string, value: unknown): VillageState | null {
    if (!record(value) || !count(value.week) || typeof value.raided !== 'boolean' || !validRewards(value.rewards)) return null;
    let activeDefenderRanks = value.activeDefenderRanks;
    if (activeDefenderRanks === undefined && count(value.activeDefenders)) {
        const configuredRanks = CONFIG.missions.find(mission => mission.id === missionId)?.defenderRanks ?? [];
        activeDefenderRanks = configuredRanks.slice(0, value.activeDefenders);
    }
    if (!ranks(activeDefenderRanks)) return null;
    return { week: value.week, activeDefenderRanks, rewards: value.rewards, raided: value.raided };
}

function validReplayUnits(value: unknown): value is BattleReplayUnit[] {
    return Array.isArray(value) && value.every(unit => record(unit) && typeof unit.id === 'string'
        && rank(unit.rank) && finite(unit.health) && unit.health > 0);
}

function validBattleReplay(value: unknown): value is BattleReplay {
    if (!record(value) || !validReplayUnits(value.attackers) || !validReplayUnits(value.defenders)
        || !Array.isArray(value.rounds)) return false;
    const ids = [...value.attackers, ...value.defenders].map(unit => unit.id);
    const living = new Set(ids);
    if (living.size !== ids.length) return false;
    const attackers = new Set(value.attackers.map(unit => unit.id));
    for (const round of value.rounds) {
        if (!record(round) || !Array.isArray(round.hits) || !Array.isArray(round.endHealth)
            || round.hits.length !== living.size || round.endHealth.length !== living.size) return false;
        const actors = new Set<string>();
        for (const hit of round.hits) {
            if (!record(hit) || typeof hit.attackerId !== 'string' || typeof hit.targetId !== 'string'
                || !living.has(hit.attackerId) || !living.has(hit.targetId) || actors.has(hit.attackerId)
                || attackers.has(hit.attackerId) === attackers.has(hit.targetId)
                || !finite(hit.damage) || hit.damage <= 0
                || (hit.instantKill !== undefined && hit.instantKill !== true)) return false;
            actors.add(hit.attackerId);
        }
        const updated = new Set<string>();
        for (const change of round.endHealth) {
            if (!record(change) || typeof change.unitId !== 'string' || !living.has(change.unitId)
                || updated.has(change.unitId) || !finite(change.health)) return false;
            updated.add(change.unitId);
            if (change.health <= 0) living.delete(change.unitId);
        }
    }
    return true;
}

function restoreReport(value: unknown): RaidReportDraft | null {
    if (!record(value) || typeof value.missionId !== 'string' || typeof value.success !== 'boolean'
        || !strings(value.squad) || new Set(value.squad).size !== value.squad.length
        || !nonnegative(value.goldFound) || !nonnegative(value.crystalsFound)
        || !itemIds(value.lootCopies) || !prisonerDefs(value.prisonersFound)
        || !optionalCount(value.raidWeek) || !optionalCount(value.defendersBefore)
        || !optionalCount(value.defenderLosses) || !optionalCount(value.defendersRemaining)
        || (value.durationHours !== undefined && !nonnegative(value.durationHours))) return null;

    let injuredMinionIds = value.injuredMinionIds;
    const { injuryRolls, squad } = value;
    if (injuredMinionIds === undefined && record(injuryRolls) && Object.values(injuryRolls).every(nonnegative)) {
        injuredMinionIds = squad.filter(id => Number(injuryRolls[id] ?? 0) > 0);
    }
    if (!strings(injuredMinionIds) || injuredMinionIds.some(id => !squad.includes(id))) return null;
    return {
        missionId: value.missionId, success: value.success, squad,
        goldFound: value.goldFound, crystalsFound: value.crystalsFound, lootCopies: value.lootCopies, prisonersFound: value.prisonersFound as RaidReportDraft['prisonersFound'],
        injuredMinionIds, raidWeek: value.raidWeek,
        defendersBefore: value.defendersBefore, defenderLosses: value.defenderLosses, defendersRemaining: value.defendersRemaining,
        durationHours: value.durationHours,
        battleReplay: validBattleReplay(value.battleReplay) ? value.battleReplay : undefined,
    };
}

/** Reject malformed saves instead of partially loading rewards or releasing reserved squads. */
export function deserializeGame(json: string): GameState | null {
    try {
        const envelope: unknown = JSON.parse(json);
        if (!record(envelope)) return null;
        if ('version' in envelope && (!count(envelope.version) || envelope.version < 1 || envelope.version > SAVE_VERSION)) return null;
        const saved = 'version' in envelope ? envelope.state : envelope;
        if (!record(saved) || !nonnegative(saved.hours) || !Array.isArray(saved.minions)) return null;
        const version = (envelope.version as number | undefined) ?? 0;
        if (version < 4) migratePrisoners(saved);
        if (version < 5) migrateInterrogationClaims(saved);
        if (version < 6) migrateDungeonCells(saved);
        if (version < 7) migratePrisonerUpgradeLists(saved);
        if (version < 8) migrateToClockTurns(saved);

        const state = new GameState();
        const defaults = Object.entries(state);
        for (const [key, defaultValue] of defaults) {
            if (!(key in saved) || key === 'rng' || key === 'nextSeq') continue;
            const value = saved[key];
            if (defaultValue instanceof Set) {
                if (!Array.isArray(value) || !value.every(entry => key === 'unlockedTiers'
                    ? Number.isInteger(entry) && entry > 0 : typeof entry === 'string')) return null;
                Object.assign(state, { [key]: new Set(value) });
            } else if (defaultValue instanceof Map) {
                const entries = mapEntries(value);
                if (!entries) return null;
                Object.assign(state, { [key]: new Map(entries) });
            } else if (Array.isArray(defaultValue)) {
                if (!Array.isArray(value)) return null;
                Object.assign(state, { [key]: value });
            } else if (typeof defaultValue === 'number') {
                if (!nonnegative(value)) return null;
                Object.assign(state, { [key]: value });
            } else if (typeof defaultValue === 'boolean') {
                if (typeof value !== 'boolean') return null;
                Object.assign(state, { [key]: value });
            } else if (defaultValue === null) {
                if (key === 'gameOver' && value !== null && value !== 'bankruptcy') return null;
                if (key === 'worldCompletedAtHour' && value !== null && !nonnegative(value)) return null;
                if (key === 'lastSectorId' && value !== null && typeof value !== 'string') return null;
                if (key === 'weekEvent' && value !== null && (!record(value)
                    || !['emoji', 'title', 'flavor', 'wheelId'].every(field => typeof value[field] === 'string'))) return null;
                if (key === 'weekAnnouncement' && value !== null && (!record(value)
                    || !['emoji', 'title', 'flavor'].every(field => typeof value[field] === 'string')
                    || (value.rewardMessage !== undefined && typeof value.rewardMessage !== 'string'))) return null;
                if (key === 'interrogationResult' && value !== null && (!record(value)
                    || typeof value.title !== 'string' || typeof value.message !== 'string'
                    || (value.upgradeId !== undefined && !upgradeId(value.upgradeId))
                    || (value.gold !== undefined && !count(value.gold)))) return null;
                Object.assign(state, { [key]: value });
            }
        }

        if (!strings(state.logLines) || !strings(state.departureNotices)) return null;
        if (!state.spinLog.every(entry => record(entry) && count(entry.clock) && strings(entry.lines))) return null;
        if (!state.minions.every(minion => record(minion) && typeof minion.id === 'string'
            && Number.isInteger(minion.rank) && minion.rank >= 1 && minion.rank <= CONFIG.ranks.length
            && typeof minion.tired === 'boolean' && typeof minion.injured === 'boolean'
            && record(minion.activity) && ['idle', 'raid', 'training', 'resting', 'treatment'].includes(minion.activity.type)
            && (minion.waitingSince === null || nonnegative(minion.waitingSince)))) return null;
        if (new Set(state.minions.map(minion => minion.id)).size !== state.minions.length) return null;
        if (!state.stacks.every(stack => record(stack) && typeof stack.id === 'string'
            && CONFIG.items.some(item => item.id === stack.itemId) && nonnegative(stack.count))) return null;
        if (!state.prisoners.every(prisoner => record(prisoner) && typeof prisoner.id === 'string'
            && Number.isInteger(prisoner.rank) && prisoner.rank >= 1 && prisoner.rank <= CONFIG.ranks.length
            && validPrisonerDef(prisoner)
            && (prisoner.processId === null || typeof prisoner.processId === 'string')
            && (prisoner.outcome === undefined
                ? prisoner.fallbackOutcome === undefined
                : prisoner.processId === null && validOutcome(prisoner.outcome) && validOutcome(prisoner.fallbackOutcome)
                    && (prisoner.fallbackOutcome?.type === 'recruit' || prisoner.fallbackOutcome?.type === 'death')))) return null;
        if (new Set(state.prisoners.map(p => p.id)).size !== state.prisoners.length) return null;
        if (!state.processes.every(validProcess) || new Set(state.processes.map(process => process.id)).size !== state.processes.length) return null;
        for (const prisoner of state.prisoners) {
            const processes = state.processes.filter(p => p.type === 'dungeon' && p.prisonerId === prisoner.id);
            if (prisoner.processId !== null
                ? processes.length !== 1 || processes[0].id !== prisoner.processId
                : processes.length !== 0) return null;
            if (prisoner.outcome?.type === 'upgrade' && !prisoner.upgradeIds?.includes(prisoner.outcome.upgradeId)) return null;
            if (prisoner.outcome?.type === 'reveal' && prisoner.outcome.locationId !== prisoner.revealLocationId) return null;
        }
        if (![...state.incrementalLevels.values()].every(nonnegative)
            || ![...state.missionClaimedWeek.values()].every(nonnegative)
            || ![...state.missionRunningProcess.values()].every(id => typeof id === 'string')) return null;
        for (const [missionId, value] of state.pendingReports) {
            const report = restoreReport(value);
            if (!report || report.missionId !== missionId) return null;
            state.pendingReports.set(missionId, report);
        }
        for (const [missionId, value] of state.villages) {
            const village = restoreVillage(missionId, value);
            if (!village) return null;
            state.villages.set(missionId, village);
            const mission = CONFIG.missions.find(m => m.id === missionId);
            if (mission && village.activeDefenderRanks.length < mission.defenderRanks.length) {
                state.everVisitedMissions.add(missionId);
            }
        }

        const missionIds = new Set(CONFIG.missions.map(mission => mission.id));
        const unresolved = new Set<string>();
        const reserved = new Set<string>();
        const reserve = (missionId: string, squad: string[], processId?: string): boolean => {
            if (!missionIds.has(missionId) || unresolved.has(missionId)) return false;
            unresolved.add(missionId);
            for (const id of squad) {
                const minion = state.findMinion(id);
                if (!minion || reserved.has(id)) return false;
                reserved.add(id);
                minion.activity = { type: 'raid', missionId, processId };
                minion.waitingSince = null;
            }
            return true;
        };
        state.missionRunningProcess.clear();
        for (const process of state.processes) {
            if (process.type !== 'raid') continue;
            if (!reserve(process.missionId, process.squad, process.id)) return null;
            state.missionRunningProcess.set(process.missionId, process.id);
        }
        state.processes = state.processes.map(process => process.type === 'raid' ? restoreRaidProcess(process) : process);
        for (const [missionId, report] of state.pendingReports) {
            if (!reserve(missionId, report.squad)) return null;
            report.raidWeek ??= raidWeekForReport(state, report, state.hours);
            report.defendersBefore ??= missionDef(missionId).defenderRanks.length;
            report.defenderLosses ??= report.success ? report.defendersBefore : 0;
            report.defendersRemaining ??= report.defendersBefore - report.defenderLosses;
        }
        if (state.minions.some(minion => minion.activity.type === 'raid' && !reserved.has(minion.id))) return null;
        const savedSelection = 'selectedMissionIds' in saved ? state.selectedMissionIds : [];
        state.selectedMissionIds = pickMissionIds(state.rng, [...savedSelection, ...unresolved, ...state.everClaimedMissions]);
        for (const missionId of state.villages.keys()) {
            if (!state.selectedMissionIds.has(missionId) && !unresolved.has(missionId)) state.villages.delete(missionId);
        }
        // Old weekly claims included failures. Only known completed missions retain that lock.
        if (!('villages' in saved)) {
            for (const missionId of state.missionClaimedWeek.keys()) {
                if (!state.everClaimedMissions.has(missionId)) state.missionClaimedWeek.delete(missionId);
            }
        }
        initializeVillages(state);
        for (const process of state.processes) if (process.type === 'raid') ensureRaidSnapshot(state, process);
        for (const [missionId, report] of state.pendingReports) {
            if (!report.success || report.raidWeek !== state.week) continue;
            const village = state.villages.get(missionId);
            if (!village) continue;
            village.raided = true;
            village.activeDefenderRanks = [];
            village.rewards = { gold: 0, crystals: 0, lootCopies: [], prisoners: [] };
        }
        recoverVillages(state);
        if (!state.hasCompletedWorld()) state.worldCompletedAtHour = null;
        updateMissionProgression(state, state.hours);

        const identifiers = [...state.minions, ...state.prisoners, ...state.stacks, ...state.processes].map(entry => entry.id);
        const nextFromIds = identifiers.reduce((next, id) => Math.max(next, Number(id.match(/_(\d+)$/)?.[1] ?? 0) + 1), 1);
        state.restoreNextSequence(Math.max(nextFromIds, nonnegative(saved.nextSeq) ? saved.nextSeq : 1));
        return state;
    } catch {
        return null;
    }
}

export function loadGame(storage?: Pick<Storage, 'getItem'>): GameState | null {
    try {
        const json = (storage ?? localStorage).getItem(SAVE_KEY);
        return json ? deserializeGame(json) : null;
    } catch {
        return null;
    }
}

export function saveGame(state: GameState, storage?: Pick<Storage, 'setItem'>): boolean {
    try {
        (storage ?? localStorage).setItem(SAVE_KEY, serializeGame(state));
        return true;
    } catch {
        return false;
    }
}

export function clearSavedGame(storage?: Pick<Storage, 'removeItem'>): boolean {
    try {
        (storage ?? localStorage).removeItem(SAVE_KEY);
        return true;
    } catch {
        return false;
    }
}
