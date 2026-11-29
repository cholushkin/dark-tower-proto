import { CONFIG } from "../data/config";
import type { PrisonerDef } from "../data/types";
import type { GameState } from "../model/GameState";
import type { DungeonProcess, PrisonerFallbackOutcome, PrisonerOutcome } from "../model/types";
import { creditGold } from "./economy";
import { markWaitingIfIdle } from "./recovery";

export function freeCells(state: GameState): number {
    return Math.max(0, state.dungeonCellCount() - state.prisoners.length);
}

export function admitPrisoner(state: GameState, definition: PrisonerDef): boolean {
    if (freeCells(state) <= 0) return false;
    state.prisoners.push({ ...definition, upgradeIds: definition.upgradeIds?.slice(), id: state.genId("prisoner"), processId: null });
    return true;
}

export function assignCells(state: GameState, now: number): void {
    for (const prisoner of state.prisoners) {
        if (prisoner.processId !== null || prisoner.outcome) continue;
        const duration = CONFIG.constants.dungeonBaseDurationHours *
            (1 + 0.15 * (prisoner.rank - 1)) * state.tortureEfficiencyMultiplier();
        const process: DungeonProcess = {
            id: state.genId("dungeon"), type: "dungeon",
            startHour: now, endHour: now + duration, prisonerId: prisoner.id, rank: prisoner.rank,
        };
        state.processes.push(process);
        prisoner.processId = process.id;
    }
}

export function ransomGold(rank: number, roll: number): number {
    const { prisonerRansomGoldPerRank: perRank, prisonerRansomVariation: variation } = CONFIG.constants;
    return Math.max(1, Math.round(rank * perRank * (1 - variation + Math.min(1, Math.max(0, roll)) * 2 * variation)));
}

function rollFallback(state: GameState, rank: number): PrisonerFallbackOutcome {
    if (state.rng() >= 1 - CONFIG.constants.prisonerDeathChance) return { type: 'death' };
    return {
        type: 'recruit', injured: state.rng() < CONFIG.constants.recruitedInjuredChance,
        ransomGold: ransomGold(rank, state.rng()),
    };
}

function locationDiscovery(state: GameState, prisoner: PrisonerDef): PrisonerOutcome | undefined {
    if (prisoner.revealLocationId && !state.revealedLocations.has(prisoner.revealLocationId)) {
        return { type: 'reveal', locationId: prisoner.revealLocationId };
    }
    return undefined;
}

function rollDiscovery(state: GameState, prisoner: PrisonerDef): PrisonerOutcome | undefined {
    const upgrades = [...CONFIG.upgrades, ...CONFIG.incrementalUpgrades];
    const available = [...new Set(prisoner.upgradeIds)].filter(id =>
        !state.acquiredUpgrades.has(id) && upgrades.some(def => def.id === id));
    if (available.length === 0) return locationDiscovery(state, prisoner);
    const index = available.length === 1 ? 0 : Math.min(available.length - 1, Math.floor(state.rng() * available.length));
    return { type: 'upgrade', upgradeId: available[index] };
}

/** Freeze all random choices, including a duplicate-discovery fallback. Claim checks current eligibility. */
export function completeDungeonProcess(state: GameState, process: DungeonProcess): void {
    const prisoner = state.prisoners.find(p => p.id === process.prisonerId);
    if (!prisoner || prisoner.outcome || prisoner.processId !== process.id) return;
    prisoner.fallbackOutcome = rollFallback(state, prisoner.rank);
    prisoner.outcome = rollDiscovery(state, prisoner) ?? prisoner.fallbackOutcome;
    prisoner.processId = null;
    state.log(`Interrogation of a Rank ${prisoner.rank} prisoner is complete. Claim the result in the Dungeon.`);
}

export function claimInterrogation(state: GameState, prisonerId: string, now: number): boolean {
    if (state.gameOver || state.interrogationResult) return false;
    const prisoner = state.prisoners.find(p => p.id === prisonerId);
    if (!prisoner?.outcome || !prisoner.fallbackOutcome) return false;
    let outcome = prisoner.outcome;
    // Another prisoner may have granted the frozen discovery while this result waited for Claim.
    if (outcome.type === 'upgrade' && state.acquiredUpgrades.has(outcome.upgradeId)) {
        outcome = locationDiscovery(state, prisoner) ?? prisoner.fallbackOutcome;
    } else if (outcome.type === 'reveal' && state.revealedLocations.has(outcome.locationId)) {
        outcome = prisoner.fallbackOutcome;
    }
    let title: string;
    let message: string;
    let gold: number | undefined;
    if (outcome.type === 'upgrade') {
        const upgrade = [...CONFIG.upgrades, ...CONFIG.incrementalUpgrades].find(def => def.id === outcome.upgradeId)!;
        state.acquireUpgrade(upgrade.id);
        title = 'Upgrade unlocked';
        message = `The prisoner shared their knowledge. ${upgrade.name} is now available to build in its room.`;
    } else if (outcome.type === 'recruit' && state.minions.length >= state.bedCount()) {
        gold = outcome.ransomGold;
        creditGold(state, gold);
        title = 'Ransom received';
        message = `There was no room in the Quarters for the Rank ${prisoner.rank} prisoner. They paid ${gold} gold in ransom and left the tower.`;
    } else if (outcome.type === 'recruit') {
        const minion = {
            id: state.genId('minion'), rank: prisoner.rank,
            tired: true, injured: outcome.injured, activity: { type: 'idle' as const }, waitingSince: null,
        };
        state.minions.push(minion);
        markWaitingIfIdle(state, minion, now);
        title = 'Prisoner recruited';
        message = `A Rank ${prisoner.rank} prisoner joined the army, tired${outcome.injured ? ' and injured' : ''}.`;
    } else if (outcome.type === 'reveal') {
        state.revealedLocations.add(outcome.locationId);
        const location = CONFIG.missions.find(mission => mission.id === outcome.locationId)?.name ?? outcome.locationId;
        title = 'Secret location revealed';
        message = `The prisoner revealed a secret location: ${location}.`;
    } else {
        title = 'Prisoner died';
        message = `A Rank ${prisoner.rank} prisoner died during interrogation.`;
    }
    state.prisoners = state.prisoners.filter(p => p.id !== prisonerId);
    state.interrogationResult = { title, message, upgradeId: outcome.type === 'upgrade' ? outcome.upgradeId : undefined, gold, pausedBeforeClaim: state.paused };
    state.log(message);
    return true;
}
