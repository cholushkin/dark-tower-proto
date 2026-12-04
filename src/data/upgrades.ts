import type { UpgradeDef, IncrementalUpgradeDef } from "./types";

const jiuJitsuEffect = { type: "instantKill", chance: 0.15, chancePerRank: 0.02 } as const;
const jiuJitsuChanceLabel = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 2 }).format(jiuJitsuEffect.chance);
const jiuJitsuRankBonus = Math.round(jiuJitsuEffect.chancePerRank * 10000) / 100;

export const UPGRADES: UpgradeDef[] = [
    // Storehouse
    { id: "sh_storage_1", room: "storehouse", name: "Storage Shelves I", cardText: "+2 storage slots", description: "Add 2 storage slots.", costGold: 100, durationClocks: 1, requirements: { type: "all", requirements: [] }, effect: { type: "storageSlots", amount: 2 }, towerXp: 5 },
    { id: "sh_storage_2", room: "storehouse", name: "Storage Shelves II", cardText: "+4 storage slots", description: "Add 4 more storage slots.", costGold: 200, durationClocks: 1, requirements: { type: "all", requirements: [{ type: "upgradeCompleted", upgradeId: "sh_storage_1" }] }, effect: { type: "storageSlots", amount: 4 }, towerXp: 8 },
    { id: "sh_storage_3", room: "storehouse", name: "Storage Shelves III", cardText: "+6 storage slots", description: "Add 6 more storage slots.", costGold: 500, durationClocks: 2, requirements: { type: "all", requirements: [{ type: "upgradeCompleted", upgradeId: "sh_storage_2" }] }, effect: { type: "storageSlots", amount: 6 }, towerXp: 12 },
    { id: "sh_sale_eff_1", room: "storehouse", name: "Sale Efficiency I", cardText: "Sales 1 clock shorter", description: "Normal sales take 1 clock less.", costGold: 200, durationClocks: 1, requirements: { type: "all", requirements: [] }, effect: { type: "saleEfficiency", clocks: 1 }, towerXp: 5 },
    { id: "sh_sale_eff_2", room: "storehouse", name: "Sale Efficiency II", cardText: "Sales 1 clock shorter", description: "Normal sales take another clock less, down to 1 clock.", costGold: 500, durationClocks: 1, requirements: { type: "all", requirements: [{ type: "upgradeCompleted", upgradeId: "sh_sale_eff_1" }] }, effect: { type: "saleEfficiency", clocks: 1 }, towerXp: 8 },

    // Infirmary
    { id: "inf_eff_1", room: "infirmary", name: "Treatment Efficiency I", cardText: "Treatment 1 clock shorter", description: "Treatment takes 1 clock less.", costGold: 100, durationClocks: 1, requirements: { type: "all", requirements: [] }, effect: { type: "treatmentEfficiency", clocks: 1 }, towerXp: 6 },
    { id: "inf_eff_2", room: "infirmary", name: "Treatment Efficiency II", cardText: "Treatment 1 clock shorter", description: "Treatment takes another clock less, down to 1 clock.", costGold: 220, durationClocks: 1, requirements: { type: "all", requirements: [{ type: "upgradeCompleted", upgradeId: "inf_eff_1" }] }, effect: { type: "treatmentEfficiency", clocks: 1 }, towerXp: 9 },

    // Training Hall
    { id: "th_eff_1", room: "trainingHall", name: "Training Efficiency I", cardText: "Training 1 clock shorter", description: "Training takes 1 clock less.", costGold: 150, durationClocks: 1, requirements: { type: "all", requirements: [] }, effect: { type: "trainingEfficiency", clocks: 1 }, towerXp: 6 },
    { id: "th_eff_2", room: "trainingHall", name: "Training Efficiency II", cardText: "Training 1 clock shorter", description: "Training takes another clock less.", costGold: 350, durationClocks: 1, requirements: { type: "all", requirements: [{ type: "upgradeCompleted", upgradeId: "th_eff_1" }] }, effect: { type: "trainingEfficiency", clocks: 1 }, towerXp: 8 },
    { id: "th_eff_3", room: "trainingHall", name: "Training Efficiency III", cardText: "Training 1 clock shorter", description: "Training takes another clock less, down to 1 clock.", costGold: 700, durationClocks: 2, requirements: { type: "all", requirements: [{ type: "upgradeCompleted", upgradeId: "th_eff_2" }] }, effect: { type: "trainingEfficiency", clocks: 1 }, towerXp: 12 },
    { id: "th_unlock_1_2", room: "trainingHall", name: "Basic Training: Rookie→Grunt", cardText: "Rookie -> Grunt training course", description: "Unlocks training Rank 1 to Rank 2.", costGold: 75, durationClocks: 1, requirements: { type: "all", requirements: [] }, effect: { type: "trainingUnlock", fromRank: 1 }, towerXp: 5 },
    { id: "th_unlock_2_3", room: "trainingHall", name: "Advanced Training: Grunt→Raider", cardText: "Grunt -> Raider training course", description: "Unlocks training Rank 2 to Rank 3.", costGold: 200, durationClocks: 1, requirements: { type: "all", requirements: [{ type: "upgradeCompleted", upgradeId: "th_unlock_1_2" }] }, effect: { type: "trainingUnlock", fromRank: 2 }, towerXp: 9 },
    { id: "th_unlock_3_4", room: "trainingHall", name: "Advanced Training: Raider→Veteran", cardText: "Raider -> Veteran training course", description: "Unlocks training Rank 3 to Rank 4.", costGold: 450, durationClocks: 2, requirements: { type: "all", requirements: [{ type: "upgradeCompleted", upgradeId: "th_unlock_2_3" }] }, effect: { type: "trainingUnlock", fromRank: 3 }, towerXp: 12 },
    { id: "th_unlock_4_5", room: "trainingHall", name: "Advanced Training: Veteran→Captain", cardText: "Veteran -> Captain training course", description: "Unlocks training Rank 4 to Rank 5.", costGold: 900, durationClocks: 2, requirements: { type: "all", requirements: [{ type: "upgradeCompleted", upgradeId: "th_unlock_3_4" }] }, effect: { type: "trainingUnlock", fromRank: 4 }, towerXp: 16 },
    {
        id: "th_jiu_jitsu", room: "trainingHall", name: "Jiu-Jitsu",
        cardText: `${jiuJitsuChanceLabel} base instant-kill chance`,
        description: `At Rank 1, each minion attack has a ${jiuJitsuChanceLabel} chance to kill its target instantly. That chance increases by ${jiuJitsuRankBonus} percentage points per rank.`,
        costGold: 300, durationClocks: 2, requirements: { type: "all", requirements: [] },
        effect: jiuJitsuEffect, towerXp: 10,
    },

    // Laboratory
    { id: "lab_tier_1", room: "laboratory", name: "Laboratory Tier Unlock I", cardText: "Unlock Laboratory Tier 2", description: "Unlocks Tier 2 laboratory upgrades.", costGold: 200, durationClocks: 1, requirements: { type: "all", requirements: [] }, effect: { type: "laboratoryTier", tier: 2 }, towerXp: 10 },
    { id: "lab_tier_2", room: "laboratory", name: "Laboratory Tier Unlock II", cardText: "Unlock Laboratory Tier 3", description: "Unlocks Tier 3 laboratory upgrades.", costGold: 500, durationClocks: 2, requirements: { type: "all", requirements: [{ type: "upgradeCompleted", upgradeId: "lab_tier_1" }] }, effect: { type: "laboratoryTier", tier: 3 }, towerXp: 14 },

    { id: "res_improved_weapons", room: "laboratory", name: "Improved Weapons", cardText: "Stronger strikes", description: "Equip all minions with sturdier weapons.", costGold: 150, durationClocks: 2, requirements: { type: "all", requirements: [{ type: "condition", metric: "laboratoryTier", operator: "gte", value: 1 }] }, effect: { type: "minionStat", stat: "attack", value: 1 }, towerXp: 10 },
    { id: "res_improved_armor", room: "laboratory", name: "Improved Armor", cardText: "Better protection", description: "Protect all minions with reinforced armor.", costGold: 150, durationClocks: 2, requirements: { type: "all", requirements: [{ type: "condition", metric: "laboratoryTier", operator: "gte", value: 1 }] }, effect: { type: "minionStat", stat: "defense", value: 1 }, towerXp: 10 },
    { id: "res_fury_spell", room: "laboratory", name: "Fury Spell", cardText: "Stronger magic strikes", description: "Enchant all minions to strike harder in battle.", costGold: 400, durationClocks: 2, requirements: { type: "all", requirements: [{ type: "condition", metric: "laboratoryTier", operator: "gte", value: 2 }, { type: "upgradeCompleted", upgradeId: "res_improved_weapons" }] }, effect: { type: "minionStat", stat: "attack", value: 2 }, towerXp: 16 },

    // Dungeon
    { id: "dg_torture_eff_1", room: "dungeon", name: "Torture Efficiency I", cardText: "Processing 1 clock shorter", description: "Prisoner processing takes 1 clock less.", costGold: 100, durationClocks: 1, requirements: { type: "all", requirements: [] }, effect: { type: "tortureEfficiency", clocks: 1 }, towerXp: 6 },
    { id: "dg_torture_eff_2", room: "dungeon", name: "Torture Efficiency II", cardText: "Processing 1 clock shorter", description: "Prisoner processing takes another clock less, down to 1 clock.", costGold: 250, durationClocks: 2, requirements: { type: "all", requirements: [{ type: "upgradeCompleted", upgradeId: "dg_torture_eff_1" }] }, effect: { type: "tortureEfficiency", clocks: 1 }, towerXp: 9 },

    // War Room
    { id: "wr_enemy_intel_1", room: "warRoom", name: "Enemy Intelligence I", cardText: "Reveal defender counts and ranks", description: "Reveals the number and ranks of active defenders.", costGold: 100, durationClocks: 1, requirements: { type: "all", requirements: [] }, effect: { type: "enemyIntel", level: 1 }, towerXp: 6 },
    { id: "wr_enemy_intel_2", room: "warRoom", name: "Enemy Intelligence II", cardText: "Reveal village rewards", description: "Reveals village rewards alongside enemy intelligence.", costGold: 250, durationClocks: 2, requirements: { type: "all", requirements: [{ type: "upgradeCompleted", upgradeId: "wr_enemy_intel_1" }] }, effect: { type: "enemyIntel", level: 2 }, towerXp: 9 },
    { id: "wr_loot_intel_1", room: "warRoom", name: "Loot Intelligence I", cardText: "Reveal possible loot", description: "Reveals possible loot types.", costGold: 100, durationClocks: 1, requirements: { type: "all", requirements: [] }, effect: { type: "lootIntel", level: 1 }, towerXp: 6 },
    { id: "wr_loot_intel_2", room: "warRoom", name: "Loot Intelligence II", cardText: "Reveal loot drop chances", description: "Reveals estimated drop chances.", costGold: 250, durationClocks: 2, requirements: { type: "all", requirements: [{ type: "upgradeCompleted", upgradeId: "wr_loot_intel_1" }] }, effect: { type: "lootIntel", level: 2 }, towerXp: 9 },
];

export const INCREMENTAL_UPGRADES: IncrementalUpgradeDef[] = [
    { id: "qt_bed", room: "quarters", name: "Add bed", cardText: "+1 Bed", description: "Add one Quarters bed. The price doubles with each purchase.", baseCostGold: 100, costMultiplier: 2, durationClocks: 1, effect: { type: "bed" }, towerXp: 3 },
    { id: "inf_bed", room: "infirmary", name: "Add Treatment Bed", cardText: "+1 Treatment Bed", description: "Add one treatment bed. The price doubles with each purchase.", baseCostGold: 100, costMultiplier: 2, durationClocks: 1, effect: { type: "treatmentBed" }, towerXp: 3 },
    { id: "th_station", room: "trainingHall", name: "Add Training Station", cardText: "+1 Training Station", description: "Add one training station. Cost rises with each station added.", baseCostGold: 50, costStepGold: 40, durationClocks: 1, effect: { type: "trainingStation" }, towerXp: 4 },
    { id: "dg_cell", room: "dungeon", name: "Add cell", cardText: "+1 Cell", description: "Add one prisoner cell. Cost rises with each cell added.", baseCostGold: 50, costStepGold: 70, durationClocks: 1, effect: { type: "dungeonCell" }, towerXp: 4 },
];
