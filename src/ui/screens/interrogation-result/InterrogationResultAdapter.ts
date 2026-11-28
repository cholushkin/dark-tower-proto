import { CONFIG } from '../../../data/config';
import type { GameEngine } from '../../../engine/GameEngine';

const roomNames = { storehouse: 'Storehouse', quarters: 'Quarters', infirmary: 'Infirmary', trainingHall: 'Training Hall', laboratory: 'Laboratory', dungeon: 'Dungeon', warRoom: 'War Room' };

export function buildInterrogationResultViewModel(engine: GameEngine) {
  const result = engine.state.interrogationResult;
  if (!result) return null;
  const upgrade = [...CONFIG.upgrades, ...CONFIG.incrementalUpgrades].find(def => def.id === result.upgradeId);
  return {
    title: result.title,
    message: result.message,
    gold: result.gold,
    reward: upgrade ? { name: upgrade.name, description: upgrade.description, room: roomNames[upgrade.room] } : undefined,
  };
}

export type InterrogationResultViewModel = NonNullable<ReturnType<typeof buildInterrogationResultViewModel>>;
