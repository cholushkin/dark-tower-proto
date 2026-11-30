export interface AlchemyReactionDef {
    readonly inputItemIds: readonly [string, string];
    readonly outputItemId: string;
}

export const ALCHEMY_REACTIONS: readonly AlchemyReactionDef[] = [
    { inputItemIds: ["iron_ore", "obsidian_shard"], outputItemId: "steel_sword" },
    { inputItemIds: ["iron_ore", "enchanted_gem"], outputItemId: "mithril_ingot" },
    { inputItemIds: ["silver_necklace", "enchanted_gem"], outputItemId: "ruby_amulet" },
    { inputItemIds: ["golden_cup", "silver_necklace"], outputItemId: "silver_chalice" },
    { inputItemIds: ["ancient_crown", "enchanted_gem"], outputItemId: "jeweled_scepter" },
];

//Chicken + Torch = Roast Chicken;  message: instant heal
//Skull + Candle = Skull Lamp; message: you can sell it to someone excentric
//Cow + Ladder = Giraffe; message: you can sell it to circus
//Potato + Crown = Potato King; message: other potatoes in you garden will pay ransom
//Bucket + Fish = Aquarium
//Sword + Bread = Sandwich
//Frog + Crown = Frog King