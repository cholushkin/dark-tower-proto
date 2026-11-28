import type { GameEngine } from '../../../engine/GameEngine';
import { asset } from '../assets';
import { buildFixedUpgradeViewModels, requestRoomUpgrade, roomUpgradeDefs } from '../shared';
import type { LaboratoryAction, LaboratoryViewModel } from './LaboratoryViewModel';

const ICONS: Record<string, string> = {
  lab_tier: 'upgrade-icons/icon-tier2.png',
  res_improved_weapons: 'upgrade-icons/icon-training.png',
  res_improved_armor: 'upgrade-icons/icon-medical.png',
  res_fury_spell: 'upgrade-icons/icon-alchemy.png',
};

export function buildLaboratoryViewModel(engine: GameEngine): LaboratoryViewModel {
  const state = engine.state;
  const definitions = roomUpgradeDefs('laboratory');
  return {
    room: {
      id: 'laboratory', title: 'Laboratory', imageSrc: asset('rooms/laboratory.webp'), imageAlt: 'Laboratory room illustration',
      stats: [
        { id: 'tier', icon: '⚗️', label: 'Laboratory tier', value: `Tier ${state.laboratoryTierUnlocked()}` },
        { id: 'active', icon: '⏳', label: 'Active upgrades', value: String(state.processes.filter(process => process.type === 'upgrade' && definitions.some(def => def.id === process.upgradeId)).length) },
      ],
    },
    upgrades: buildFixedUpgradeViewModels(state, definitions, def => ({
      icon: '',
      iconSrc: asset(ICONS[def.id.replace(/_\d+$/, '')] ?? 'upgrade-icons/icon-loot.png'),
    })),
  };
}

export function handleLaboratoryAction(engine: GameEngine, action: LaboratoryAction): void {
  requestRoomUpgrade(engine, 'laboratory', action.upgradeId);
}
