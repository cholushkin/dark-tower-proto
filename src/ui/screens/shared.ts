import { WEATHER } from '../../data/weather';
import type { IncrementalUpgradeDef, MissionDef, RoomId, UpgradeDef } from '../../data/types';
import type { ItemIcon } from '../components/ItemTile/ItemTile.types';
import { CONFIG } from '../../data/config';
import type { GameEngine } from '../../engine/GameEngine';
import type { GameState } from '../../model/GameState';
import { upgradePurchaseFailure } from '../../systems/upgrades';
import { incrementalPurchaseFailure, nextCost } from '../../systems/incrementalUpgrades';
import type { UpgradeCardViewModel } from '../components/UpgradeCard/UpgradeCard.types';
import { asset } from './assets';
import { clocksPerWeek } from '../../systems/clock';
import { processProgress, processRemainingLabel } from '../viewClock';

/** Adapter-side formatting helpers shared by screen adapters. Views never see raw hours/numbers. */
export function fmtClocks(clocks: number): string {
  return `${clocks} clock${clocks === 1 ? '' : 's'}`;
}

/** Formats an internal-hour span as whole clocks, rounding a partial clock up. */
export function fmtHours(hours: number): string {
  return fmtClocks(Math.max(0, Math.ceil(hours / CONFIG.constants.clockHours - 1e-9)));
}

/** Clocks left before the weekly reset, counting the current one. */
export function fmtClocksToNextWeek(state: GameState): string {
  return fmtClocks(clocksPerWeek() - (state.clock % clocksPerWeek()));
}

export function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

/** Compact price tag for upgrade buttons: Gold, then clocks. */
function upgradePriceLabel(gold: number, clocks: number): string {
  return `· 🪙 ${gold} · ⏳ ${clocks} ·`;
}

export function buildFixedUpgradeViewModels(
  state: GameState,
  definitions: readonly UpgradeDef[],
  presentation: (def: UpgradeDef) => { icon: string; iconSrc?: string; title?: string },
): UpgradeCardViewModel[] {
  return definitions.map(def => {
    const { icon, iconSrc, title = def.name } = presentation(def);
    const completed = state.purchasedUpgrades.has(def.id);
    const process = state.processes.find(p => p.type === 'upgrade' && p.upgradeId === def.id);
    const disabledReason = completed ? undefined : upgradePurchaseFailure(state, def.id);

    return {
      id: def.id,
      hidden: !completed && !state.acquiredUpgrades.has(def.id),
      icon,
      iconSrc,
      title,
      cardText: def.cardText,
      description: def.description,
      progress: process ? processProgress(state, process) : undefined,
      remainingLabel: process ? processRemainingLabel(state, process) : undefined,
      completed,
      buttonLabel: process ? 'Upgrade' : upgradePriceLabel(def.costGold, def.durationClocks),
      canUpgrade: !completed && disabledReason === undefined,
      disabledReason,
    };
  });
}

/**
 * Repeatable cards show the effect of the next purchase and its scaled cost and duration.
 */
export function buildIncrementalUpgradeViewModel(state: GameState, def: IncrementalUpgradeDef, icon: string): UpgradeCardViewModel {
  const level = state.incrementalLevel(def.id);
  const process = state.processes.find(p => p.type === 'incrementalUpgrade' && p.upgradeId === def.id);
  const cost = nextCost(def.id, level);
  const disabledReason = incrementalPurchaseFailure(state, def.id);

  return {
    id: def.id,
    hidden: !state.acquiredUpgrades.has(def.id),
    icon,
    title: def.name,
    cardText: def.cardText,
    description: def.description,
    progress: process ? processProgress(state, process) : undefined,
    remainingLabel: process ? processRemainingLabel(state, process) : undefined,
    completed: false,
    buttonLabel: process ? 'Upgrade' : upgradePriceLabel(cost, def.durationClocks),
    canUpgrade: disabledReason === undefined,
    disabledReason,
  };
}

export function incrementalUpgradeDefs(room: RoomId): IncrementalUpgradeDef[] {
  return CONFIG.incrementalUpgrades.filter(u => u.room === room);
}

export function roomUpgradeDefs(room: RoomId): UpgradeDef[] {
  return CONFIG.upgrades.filter(u => u.room === room);
}

export function requestRoomUpgrade(engine: GameEngine, room: RoomId, upgradeId: string): void {
  if (CONFIG.upgrades.some(def => def.room === room && def.id === upgradeId)) engine.buyUpgrade(upgradeId);
  else if (CONFIG.incrementalUpgrades.some(def => def.room === room && def.id === upgradeId)) engine.buyIncremental(upgradeId);
}

const ITEM_ICONS: Record<string, string> = {
  golden_cup: '🏆',
  ancient_crown: '👑',
  silver_necklace: '📿',
  enchanted_gem: '🔮',
  cow: '🐄',
  cobblestone: '🪨',
  iron_ore: '⛏️',
  wheat_sack: '🌾',
  leather_hide: '🧵',
  ruby_amulet: '💎',
  jeweled_scepter: '🔱',
  silver_chalice: '🍷',
  obsidian_shard: '⚫',
  mithril_ingot: '⚙️',
  goat: '🐐',
  honey_jar: '🍯',
  steel_sword: '🗡️',
  war_banner: '🚩',
  dragon: '🐉',
};

export function iconForItem(itemId: string): string {
  return ITEM_ICONS[itemId] ?? '📦';
}

// Only map matching subjects; the rest retain their original emoji.
const ITEM_TEXTURES: Readonly<Record<string, string>> = {
  golden_cup: 'golden-cup',
  ancient_crown: 'crown',
  cow: 'cow',
  cobblestone: 'cobblestone',
  steel_sword: 'sword',
};

export function itemIconFor(itemId: string): ItemIcon {
  const texture = ITEM_TEXTURES[itemId];
  const fallbackEmoji = iconForItem(itemId);
  return texture
    ? { kind: 'texture', src: asset(`items/${texture}.png`), alt: CONFIG.items.find(item => item.id === itemId)?.name ?? itemId, fallbackEmoji }
    : { kind: 'emoji', value: fallbackEmoji };
}

/** Shared mission presentation. Location artwork is selected by mission index. */
export const WORLD_TIER_ICON = ['⚔️', '🛡️', '☠️'];
const MISSION_LOCATION_IMAGES = ['aqueducts', 'frost-bridge', 'grave-orchard', 'ashen-gate', 'sunken-vault', 'green-hollow', 'flame-bastion'].map(name => asset(`${name}.webp`));

export function missionLocationImage(mission: { id: string }): string {
  return MISSION_LOCATION_IMAGES[CONFIG.missions.findIndex(m => m.id === mission.id) % MISSION_LOCATION_IMAGES.length];
}
export function missionWeather(mission: Pick<MissionDef, 'weather'>) {
  return WEATHER[mission.weather];
}
export function missionDifficultyIcons(mission: { tier: number }): string {
  return WORLD_TIER_ICON[Math.min(2, mission.tier - 1)].repeat(mission.tier);
}
