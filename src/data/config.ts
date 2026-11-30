import type { GameConfig, WorldDef } from "./types";
import { UPGRADES, INCREMENTAL_UPGRADES } from "./upgrades";
import { WORLD_1A } from "./worlds/world-1A";

const WORLDS: WorldDef[] = [WORLD_1A];

// Single source of truth for all tunable prototype data. Mirrors the "Configuration Catalog"
// role described in DarkTowerGameDesign.md §9 — static rules/values live here, runtime state
// lives in GameState. Values are placeholder balancing, not final numbers (per §10).

export const CONFIG: GameConfig = {
    ranks: [
        { rank: 1, name: "Rookie", health: 5, attack: 5, defense: 5, salaryGoldPerWeek: 50 },
        { rank: 2, name: "Grunt", health: 8, attack: 8, defense: 7, salaryGoldPerWeek: 80 },
        { rank: 3, name: "Raider", health: 12, attack: 12, defense: 10, salaryGoldPerWeek: 100 },
        { rank: 4, name: "Veteran", health: 17, attack: 17, defense: 14, salaryGoldPerWeek: 150 },
        { rank: 5, name: "Captain", health: 23, attack: 23, defense: 19, salaryGoldPerWeek: 250 },
    ],

    items: [
        { id: "golden_cup", name: "Golden Cup", tags: ["treasure"], maxStackSize: 5, baseValueGold: 40 },
        { id: "ancient_crown", name: "Ancient Crown", tags: ["treasure"], maxStackSize: 1, baseValueGold: 150 },
        { id: "silver_necklace", name: "Silver Necklace", tags: ["treasure"], maxStackSize: 5, baseValueGold: 25 },
        { id: "enchanted_gem", name: "Enchanted Gem", tags: ["treasure"], maxStackSize: 3, baseValueGold: 80 },
        { id: "cow", name: "Cow", tags: ["ingridients"], maxStackSize: 1, baseValueGold: 15 },
        { id: "cobblestone", name: "Cobblestone", tags: ["materials"], maxStackSize: 30, baseValueGold: 1 },
        { id: "iron_ore", name: "Iron Ore", tags: ["materials"], maxStackSize: 20, baseValueGold: 3 },
        { id: "wheat_sack", name: "Wheat Sack", tags: ["weapons"], maxStackSize: 15, baseValueGold: 2 },
        { id: "leather_hide", name: "Leather Hide", tags: ["ingridients"], maxStackSize: 10, baseValueGold: 4 },
        { id: "ruby_amulet", name: "Ruby Amulet", tags: ["treasure"], maxStackSize: 3, baseValueGold: 95 },
        { id: "jeweled_scepter", name: "Jeweled Scepter", tags: ["treasure"], maxStackSize: 1, baseValueGold: 200 },
        { id: "silver_chalice", name: "Silver Chalice", tags: ["treasure"], maxStackSize: 4, baseValueGold: 55 },
        { id: "obsidian_shard", name: "Obsidian Shard", tags: ["materials"], maxStackSize: 25, baseValueGold: 5 },
        { id: "mithril_ingot", name: "Mithril Ingot", tags: ["materials"], maxStackSize: 10, baseValueGold: 14 },
        { id: "goat", name: "Goat", tags: ["ingridients"], maxStackSize: 1, baseValueGold: 18 },
        { id: "honey_jar", name: "Honey Jar", tags: ["ingridients"], maxStackSize: 12, baseValueGold: 3 },
        { id: "steel_sword", name: "Steel Sword", tags: ["weapons"], maxStackSize: 5, baseValueGold: 9 },
        { id: "war_banner", name: "War Banner", tags: ["weapons"], maxStackSize: 3, baseValueGold: 14 },
        {
            id: "dragon", name: "Dragon", tags: ["consumables"], maxStackSize: 5, baseValueGold: 40,
            description: "Use once to strike a random village you can raid with at least two defenders. The Dragon leaves the weakest alive. Raid the village to claim its rewards.",
            useEffect: "dragon",
        },
    ],

    worldTiers: [
        { tier: 1, name: "Outer Villages" },
        { tier: 2, name: "Borderlands" },
        { tier: 3, name: "The Shattered Reaches" },
        { tier: 4, name: "The Crownlands" },
    ],

    worlds: WORLDS,
    startingWorldId: WORLD_1A.id,
    // Derived catalog for gameplay lookups; author missions in their world config.
    missions: WORLDS.flatMap(world => world.missions),

    upgrades: UPGRADES,
    incrementalUpgrades: INCREMENTAL_UPGRADES,

    trainingTransitions: [
        { fromRank: 1, toRank: 2, costGold: 50, durationHours: 4 },
        { fromRank: 2, toRank: 3, costGold: 120, durationHours: 8 },
        { fromRank: 3, toRank: 4, costGold: 260, durationHours: 14 },
        { fromRank: 4, toRank: 5, costGold: 500, durationHours: 22 },
    ],

    towerXpThresholds: [0, 30, 70, 120, 190, 280, 400, 550, 750, 1000, 1300],

    startingBalance: {
        gold: 100,
        crystals: 5,
        minionRanks: [1, 1, 1],
        storageSlots: 8,
        beds: 3,
        treatmentBeds: 2,
        trainingStations: 1,
        dungeonCells: 1,
    },

    // Starting stock for testing Storehouse sales and item use before the first raid.
    startingItems: [
        { itemId: "golden_cup", count: 3 },
        { itemId: "silver_necklace", count: 2 },
        { itemId: "ancient_crown", count: 1 },
        { itemId: "iron_ore", count: 8 },
        { itemId: "cobblestone", count: 12 },
        { itemId: "dragon", count: 1 },
    ],

    constants: {
        dayLengthRealSeconds: 60,
        weekDays: 7,
        restDurationHours: 6,
        treatmentDurationHours: 72,
        bedEvictionHours: 48,
        paydayWindowHours: 24,
        instantSaleFraction: 0.5,
        saleBaseHours: 1,
        saleHoursPerCopy: 0.5,
        dungeonBaseDurationHours: 12,
        recruitedInjuredChance: 0.5,
        prisonerDeathChance: 0.4,
        prisonerRansomGoldPerRank: 25,
        prisonerRansomVariation: 0.1,
    },
};
