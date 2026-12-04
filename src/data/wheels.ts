import type { WheelDef, WheelSectorDef } from "./types";

// Sector building blocks shared by the weekly wheels. Weekly events pick a wheel in weeks.json.
const quiet: WheelSectorDef = {
    id: "quiet", label: "Quiet", icon: "🏰", kind: "quiet", weight: 3,
    description: "Nothing happens.", effect: { type: "quiet" },
};
const tribute: WheelSectorDef = {
    id: "tribute", label: "Tribute", icon: "🪙", kind: "reward", weight: 2,
    description: "Gain 30 Gold.", effect: { type: "gold", amount: 30 },
};
const crystalVein: WheelSectorDef = {
    id: "crystal_vein", label: "Crystal Vein", icon: "💎", kind: "reward", weight: 1,
    description: "Gain 2 Crystals.", effect: { type: "crystals", amount: 2 },
};
const restfulHour: WheelSectorDef = {
    id: "restful_hour", label: "Restful Hour", icon: "🌙", kind: "minion", weight: 1,
    description: "Every idle Tired minion loses Tired.", effect: { type: "restIdle" },
};
const reinforcements: WheelSectorDef = {
    id: "reinforcements", label: "Reinforcements", icon: "🛡️", kind: "world", weight: 1,
    description: "A random village you can raid gains one Rank 1 defender.", effect: { type: "reinforce", rank: 1 },
};
const accident: WheelSectorDef = {
    id: "accident", label: "Accident", icon: "⚔️", kind: "minion", weight: 1,
    description: "A random idle minion without injuries becomes Injured.", effect: { type: "injureRandom" },
};

export const WHEELS: WheelDef[] = [
    {
        id: "standard",
        sectors: [quiet, tribute, crystalVein, restfulHour, reinforcements, accident],
    },
    {
        id: "dragon",
        sectors: [
            { ...quiet, weight: 2 },
            tribute,
            {
                id: "dragon_sighting", label: "Dragon Sighting", icon: "🐉", kind: "world", weight: 1,
                description: "A Dragon strikes a village you can raid with at least two defenders, leaving its weakest alive.",
                effect: { type: "dragon" },
            },
            {
                id: "tailwind", label: "Tailwind", icon: "💨", kind: "world", weight: 1,
                description: "Every running raid finishes one clock early, but never sooner than the next spin.",
                effect: { type: "hasteRaids" },
            },
            reinforcements,
            accident,
        ],
    },
    {
        id: "gold",
        sectors: [
            { ...quiet, weight: 2 },
            { ...tribute, id: "rich_tribute", label: "Rich Tribute", weight: 3, description: "Gain 40 Gold.", effect: { type: "gold", amount: 40 } },
            {
                id: "lost_cup", label: "Lost Cup", icon: "🏆", kind: "reward", weight: 1,
                description: "A Golden Cup goes to the Storehouse.", effect: { type: "item", itemId: "golden_cup", count: 1 },
            },
            {
                id: "thieves", label: "Thieves", icon: "💰", kind: "reward", weight: 2,
                description: "Lose 10% of your Gold, up to 60.", effect: { type: "loseGold", fraction: 0.1, max: 60 },
            },
        ],
    },
    {
        id: "grim",
        sectors: [
            { ...quiet, weight: 2 },
            { ...accident, weight: 2 },
            { ...reinforcements, weight: 2 },
            restfulHour,
            crystalVein,
        ],
    },
];

export const DEFAULT_WHEEL_ID = "standard";
