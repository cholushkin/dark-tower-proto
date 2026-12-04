import type { IncrementalUpgradeDef, RoomId, UpgradeDef, UpgradeEffect } from "../data/types";
import type { GameState } from "../model/GameState";

const ROOM_NAMES: Record<RoomId, string> = {
    storehouse: "Storehouse",
    quarters: "Quarters",
    infirmary: "Infirmary",
    trainingHall: "Training Hall",
    laboratory: "Laboratory",
    dungeon: "Dungeon",
    warRoom: "War Room",
};

function clocksLabel(clocks: number): string {
    return `${clocks} clock${clocks === 1 ? "" : "s"}`;
}

function describeEffect(effect: UpgradeEffect | IncrementalUpgradeDef["effect"]): string {
    switch (effect.type) {
        case "storageSlots": return `+${effect.amount} storage slots`;
        case "saleEfficiency": return `${clocksLabel(effect.clocks)} shorter sales`;
        case "bed": return "+1 Quarters bed";
        case "treatmentBed": return "+1 treatment bed";
        case "treatmentEfficiency": return `${clocksLabel(effect.clocks)} shorter treatment`;
        case "trainingStation": return "+1 training station";
        case "trainingEfficiency": return `${clocksLabel(effect.clocks)} shorter training`;
        case "trainingUnlock": return `unlocks Rank ${effect.fromRank} → ${effect.fromRank + 1} training`;
        case "instantKill": return `${Math.round(effect.chance * 10000) / 100}% instant-kill chance at Rank 1, +${Math.round(effect.chancePerRank * 10000) / 100} percentage points per rank`;
        case "laboratoryTier": return `unlocks Tier ${effect.tier} Laboratory upgrades`;
        case "minionStat": return `${effect.value >= 0 ? "+" : ""}${effect.value} ${effect.stat} for all`;
        case "dungeonCell": return "+1 Dungeon cell";
        case "tortureEfficiency": return `${clocksLabel(effect.clocks)} shorter prisoner processing`;
        case "enemyIntel": return effect.level === 1 ? "reveals defender counts and ranks" : "reveals weekly village Gold and Crystals";
        case "lootIntel": return effect.level === 1 ? "identifies possible loot" : "reveals loot drop chances";
    }
}

export function logUpgrade(state: GameState, phase: "starts" | "ends", upgrade: UpgradeDef | IncrementalUpgradeDef): void {
    state.log(`${ROOM_NAMES[upgrade.room]} ${phase} upgrade: ${upgrade.name} (${describeEffect(upgrade.effect)}).`);
}
