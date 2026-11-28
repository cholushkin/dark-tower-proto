import type { GameEngine } from '../../../engine/GameEngine';
import type { PrisonCellViewModel, PrisonerViewModel } from '../../components/PrisonCell/PrisonCell.types';
import { asset } from '../assets';
import { buildFixedUpgradeViewModels, buildIncrementalUpgradeViewModel, fmtHours, incrementalUpgradeDefs, requestRoomUpgrade, roomUpgradeDefs } from '../shared';
import type { DungeonAction, DungeonViewModel } from './DungeonViewModel';

const roomImage = asset('rooms/dungeon.webp');
const emptyCellImage = asset('slots/slot-dungeon-cell.webp');
function prisonerPortrait(_id: string): PrisonerViewModel['portrait'] {
  return { kind: 'texture', src: asset('minions/prisoner-avatar.webp'), alt: 'Anonymous hooded prisoner', fallbackEmoji: '👤' };
}

export function buildDungeonViewModel(engine: GameEngine): DungeonViewModel {
  const state = engine.state;
  const upgrades = incrementalUpgradeDefs('dungeon').map(def => buildIncrementalUpgradeViewModel(state, def, '⛓️'));
  upgrades.push(...buildFixedUpgradeViewModels(state, roomUpgradeDefs('dungeon'), () => ({ icon: '⏱️' })));

  const total = state.dungeonCellCount();
  const assigned = state.prisoners;
  const cells: PrisonCellViewModel[] = Array.from({ length: total }, (_, index) => {
    const prisoner = assigned[index];
    if (!prisoner) return { id: `cell-${index}`, label: `Cell ${index + 1}`, emptyArtSrc: emptyCellImage };
    const process = state.processes.find(p => p.id === prisoner.processId);
    const ready = !!prisoner.outcome;
    const name = `Rank ${prisoner.rank} prisoner`;
    return {
      id: `cell-${index}`,
      label: `Cell ${index + 1}`,
      emptyArtSrc: emptyCellImage,
      prisoner: {
        id: prisoner.id,
        canClaim: ready && !state.gameOver,
        name,
        portrait: prisonerPortrait(prisoner.id),
        processLabel: ready ? 'Interrogation complete' : 'Interrogation',
        remainingLabel: ready ? 'Ready to claim' : process ? fmtHours(Math.max(0, process.endHour - state.hours)) : 'Waiting',
        remainingTooltip: ready ? 'Claim the interrogation result' : `${name} is being interrogated`,
        progress: ready ? 1 : process ? Math.min(1, Math.max(0, (state.hours - process.startHour) / (process.endHour - process.startHour))) : 0,
      },
    };
  });

  const occupied = cells.filter(c => c.prisoner).length;
  return {
    room: {
      id: 'dungeon',
      title: 'Dungeon',
      imageSrc: roomImage,
      imageAlt: 'The Dungeon room',
      stats: [
        { id: 'cells', icon: '⛓️', label: 'Cells occupied', value: `${occupied} / ${total}` },
        { id: 'torture-speed', icon: '⏱️', label: 'Processing speed', value: `${Math.round((1 / state.tortureEfficiencyMultiplier()) * 100)}%`, emphasized: true },
      ],
    },
    upgrades,
    cells,
    cellsCaption: 'Prisoners',
    countCaption: `${occupied} / ${total}`,
    emptyMessage: 'No prisoners currently held. Raid the world map to capture some.',
  };
}

export function handleDungeonAction(engine: GameEngine, action: DungeonAction): void {
  switch (action.type) {
    case 'claimRequested':
      engine.claimInterrogation(action.prisonerId);
      return;
    case 'upgradeRequested':
      requestRoomUpgrade(engine, 'dungeon', action.upgradeId);
      return;
  }
}
