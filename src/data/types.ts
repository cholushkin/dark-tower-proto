export type RoomId =
    | "storehouse"
    | "quarters"
    | "infirmary"
    | "trainingHall"
    | "laboratory"
    | "dungeon"
    | "warRoom";

export interface RankDef {
    rank: number;
    name: string;
    health: number;
    attack: number;
    defense: number;
    salaryGoldPerWeek: number;
}

export interface ItemDef {
    id: string;
    name: string;
    tags: string[];
    description?: string;
    useEffect?: "dragon";
    /** Collecting this item unlocks an upgrade instead of occupying storage. */
    upgradeId?: string;
    maxStackSize: number;
    baseValueGold: number;
}

export interface TrainingTransitionDef {
    fromRank: number;
    toRank: number;
    costGold: number;
}

export type UpgradeEffect =
    | { type: "storageSlots"; amount: number }
    | { type: "saleEfficiency"; clocks: number }
    | { type: "bed" }
    | { type: "treatmentBed" }
    | { type: "treatmentEfficiency"; clocks: number }
    | { type: "trainingUnlock"; fromRank: number }
    | { type: "trainingEfficiency"; clocks: number }
    | { type: "instantKill"; chance: number; chancePerRank: number }
    | { type: "laboratoryTier"; tier: number }
    | { type: "minionStat"; stat: "attack" | "defense"; value: number }
    | { type: "tortureEfficiency"; clocks: number }
    | { type: "enemyIntel"; level: number }
    | { type: "lootIntel"; level: number };

/** Serializable requirements: extend the condition evaluator when adding a new game metric. */
export type UpgradeRequirement =
    | { type: "all" | "any"; requirements: UpgradeRequirement[] }
    | { type: "not"; requirement: UpgradeRequirement }
    | { type: "upgradeCompleted"; upgradeId: string }
    | { type: "upgradeAcquired"; upgradeId: string }
    | { type: "condition"; metric: "towerLevel" | "laboratoryTier" | "gold" | "crystals" | "minionCount"; operator: "gte" | "lte" | "eq"; value: number }
    | { type: "flag"; flag: string }
    | { type: "missionCompleted"; missionId: string }
    | { type: "itemCount"; itemId: string; count: number };

export interface UpgradeDef {
    id: string;
    room: RoomId;
    name: string;
    cardText: string;
    description: string;
    costGold: number;
    costCrystals?: number;
    durationClocks: number;
    requirements: UpgradeRequirement;
    /** Defaults to false; upgrades must be acquired before construction. */
    availableAtStart?: boolean;
    effect: UpgradeEffect;
    towerXp: number;
}

export type IncrementalUpgradeEffect = { type: "bed" } | { type: "treatmentBed" } | { type: "trainingStation" } | { type: "dungeonCell" };

/** An infinite, repeatable upgrade whose price depends on its completed level. */
export type IncrementalUpgradeDef = {
    requirements?: UpgradeRequirement;
    availableAtStart?: boolean;
    id: string;
    room: RoomId;
    name: string;
    cardText: string;
    description: string;
    baseCostGold: number;
    durationClocks: number;
    effect: IncrementalUpgradeEffect;
    towerXp: number;
} & (
    | { costStepGold: number; costMultiplier?: never }
    | { costMultiplier: number; costStepGold?: never }
);

export interface MissionLootDef {
    itemId: string;
    chance: number;
    min: number;
    max: number;
}

/** Optional discoveries are tried before recruitment/death and ransom. */
export interface PrisonerDef {
    rank: number;
    /** One unacquired upgrade can be discovered from this list. */
    upgradeIds?: readonly string[];
    /** Reserved for future map discovery; currently reported in the log only. */
    revealLocationId?: string;
}

export interface MissionPrisonerDef extends PrisonerDef {
    captureChance: number;
}

export interface WorldDef {
    id: string;
    name: string;
    /** Path relative to public/, without a leading slash. */
    mapImage: string;
    /** Mission IDs must be unique across all worlds. */
    missions: MissionDef[];
}

export interface MissionDef {
    description: string;
    weather: "clear" | "rain" | "fog" | "storm";
    /** Percentage coordinates on the world map, measured from the top-left. */
    mapPosition: { x: number; y: number };
    id: string;
    tier: number;
    name: string;
    enabled: boolean;
    /** One enabled mission is picked per group in this world. */
    groupId: string;
    /** One rank per defender, restored at each weekly recovery. */
    defenderRanks: number[];
    /** 1 for near villages, 2 for far ones. Includes the trip home. */
    durationClocks: number;
    rewardGoldRange: [number, number];
    rewardCrystalsRange: [number, number];
    loot: MissionLootDef[];
    prisoners: MissionPrisonerDef[];
}

export interface WorldTierDef {
    tier: number;
    name: string;
}

export interface StartingBalance {
    gold: number;
    crystals: number;
    minionRanks: number[];
    storageSlots: number;
    beds: number;
    treatmentBeds: number;
    trainingStations: number;
    dungeonCells: number;
}

export interface StartingItemDef {
    itemId: string;
    count: number;
}

export interface WeekDef {
    emoji: string;
    title: string;
    flavor: string;
    /** One-based calendar week. Unscheduled entries can be drawn at other paydays. */
    weekNumber?: number;
    reward?: { itemId: string; count: number; message: string };
    /** Wheel of Fortune used for this week; defaults to the standard wheel. */
    wheelId?: string;
}

export type WheelSectorEffect =
    | { type: "quiet" }
    | { type: "gold"; amount: number }
    | { type: "crystals"; amount: number }
    | { type: "item"; itemId: string; count: number }
    | { type: "loseGold"; fraction: number; max: number }
    | { type: "restIdle" }
    | { type: "injureRandom" }
    | { type: "reinforce"; rank: number }
    | { type: "dragon" }
    | { type: "hasteRaids" };

export type WheelSectorKind = "reward" | "minion" | "world" | "quiet";

export interface WheelSectorDef {
    id: string;
    label: string;
    icon: string;
    kind: WheelSectorKind;
    /** Relative chance within its wheel. */
    weight: number;
    /** Plain-language effect shown when inspecting the wheel. */
    description: string;
    effect: WheelSectorEffect;
}

export interface WheelDef {
    id: string;
    sectors: WheelSectorDef[];
}

export interface Constants {
    /** Presentation length of one clock; four clocks make a day. */
    clockHours: number;
    clocksPerDay: number;
    weekDays: number;
    restClocks: number;
    treatmentClocks: number;
    bedEvictionClocks: number;
    instantSaleFraction: number;
    saleClocks: number;
    trainingClocks: number;
    dungeonClocks: number;
    /** Prisoners at or above this rank need one more processing clock. */
    dungeonHighRank: number;
    recruitedInjuredChance: number;
    prisonerDeathChance: number;
    prisonerRansomGoldPerRank: number;
    prisonerRansomVariation: number;
}

export interface GameConfig {
    worlds: WorldDef[];
    startingWorldId: string;
    ranks: RankDef[];
    items: ItemDef[];
    missions: MissionDef[];
    worldTiers: WorldTierDef[];
    upgrades: UpgradeDef[];
    incrementalUpgrades: IncrementalUpgradeDef[];
    trainingTransitions: TrainingTransitionDef[];
    towerXpThresholds: number[];
    startingBalance: StartingBalance;
    startingItems: StartingItemDef[];
    constants: Constants;
    wheels: WheelDef[];
}
