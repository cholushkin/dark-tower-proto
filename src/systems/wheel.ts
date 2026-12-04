import { CONFIG } from "../data/config";
import type { WheelDef, WheelSectorDef } from "../data/types";
import { DEFAULT_WHEEL_ID } from "../data/wheels";
import type { GameState } from "../model/GameState";
import { clocksPerWeek, clocksToHours } from "./clock";
import { creditCrystals, creditGold } from "./economy";
import { markWaitingIfIdle } from "./recovery";
import { missionDef, strikeVillageWithDragon } from "./world";

export function currentWheel(state: GameState): WheelDef {
    const id = state.weekEvent?.wheelId ?? DEFAULT_WHEEL_ID;
    return CONFIG.wheels.find(wheel => wheel.id === id) ?? CONFIG.wheels.find(wheel => wheel.id === DEFAULT_WHEEL_ID)!;
}

/** Why the next spin is not allowed, or null when the player may spin. */
export function spinBlockReason(state: GameState): string | null {
    if (state.gameOver) return "The game is over.";
    if (state.paydayPending && (state.clock + 1) % clocksPerWeek() === 0) {
        return "Pay all salaries before the week's final spin.";
    }
    return null;
}

export function rollSector(state: GameState): WheelSectorDef {
    const { sectors } = currentWheel(state);
    const total = sectors.reduce((sum, sector) => sum + Math.max(0, sector.weight), 0);
    let roll = Math.min(1 - Number.EPSILON, Math.max(0, state.rng())) * total;
    for (const sector of sectors) {
        roll -= Math.max(0, sector.weight);
        if (roll < 0) return sector;
    }
    return sectors[sectors.length - 1];
}

function pick<T>(state: GameState, entries: readonly T[]): T | undefined {
    if (entries.length === 0) return undefined;
    return entries[Math.min(entries.length - 1, Math.floor(Math.max(0, state.rng()) * entries.length))];
}

/** Applies one landed sector and returns the Spin Log line describing what it did. */
export function applySector(state: GameState, sector: WheelSectorDef, now: number): string {
    const effect = sector.effect;
    const prefix = `${sector.icon} ${sector.label}:`;
    switch (effect.type) {
        case "quiet":
            return `${prefix} nothing happens.`;
        case "gold":
            creditGold(state, effect.amount);
            return `${prefix} +${effect.amount} Gold.`;
        case "crystals":
            creditCrystals(state, effect.amount);
            return `${prefix} +${effect.amount} Crystals.`;
        case "item": {
            const item = CONFIG.items.find(entry => entry.id === effect.itemId);
            state.addItems(effect.itemId, effect.count, { allowOverflow: true });
            return `${prefix} ${effect.count} ${item?.name ?? effect.itemId} added to the Storehouse.`;
        }
        case "loseGold": {
            const loss = Math.min(effect.max, Math.floor(state.gold * effect.fraction));
            state.gold -= loss;
            return loss > 0 ? `${prefix} lost ${loss} Gold.` : `${prefix} they found nothing to steal.`;
        }
        case "restIdle": {
            const rested = state.minions.filter(minion => minion.activity.type === "idle" && minion.tired);
            for (const minion of rested) {
                minion.tired = false;
                minion.waitingSince = null;
                markWaitingIfIdle(state, minion, now);
            }
            return rested.length > 0
                ? `${prefix} ${rested.length} idle minion${rested.length === 1 ? "" : "s"} no longer Tired.`
                : `${prefix} no idle minion needed it.`;
        }
        case "injureRandom": {
            const victim = pick(state, state.minions.filter(minion => minion.activity.type === "idle" && !minion.injured));
            if (!victim) return `${prefix} no idle minion was hurt.`;
            victim.injured = true;
            markWaitingIfIdle(state, victim, now);
            return `${prefix} a Rank ${victim.rank} minion is Injured.`;
        }
        case "reinforce": {
            const target = pick(state, [...state.villages].filter(([id, village]) =>
                village.week === state.week && !village.raided && state.missionState(id) === "AVAILABLE"));
            if (!target) return `${prefix} no village could take them in.`;
            const [missionId, village] = target;
            village.activeDefenderRanks.push(effect.rank);
            return `${prefix} ${missionDef(missionId).name} gains a Rank ${effect.rank} defender.`;
        }
        case "dragon": {
            const mission = strikeVillageWithDragon(state);
            return mission
                ? `${prefix} a Dragon struck ${mission.name} and left one defender.`
                : `${prefix} the Dragon found no village worth striking.`;
        }
        case "hasteRaids": {
            const step = clocksToHours(1);
            let hastened = 0;
            for (const process of state.processes) {
                if (process.type !== "raid") continue;
                const endHour = Math.max(process.endHour - step, now + step);
                if (endHour < process.endHour) hastened++;
                process.endHour = endHour;
            }
            return hastened > 0
                ? `${prefix} ${hastened} raid${hastened === 1 ? "" : "s"} will finish one clock early.`
                : `${prefix} no raid could use it.`;
        }
    }
}
