import type { WheelSectorEffect } from '../../data/types';
import type { GameEngine } from '../../engine/GameEngine';
import { CLOCK_NAMES, clockOfDay, dayOfClock, dayOfWeekOfClock, weekOfClock, weekdayName } from '../../systems/clock';
import { currentWheel } from '../../systems/wheel';
import { pct } from '../screens/shared';
import type { WheelWidgetViewModel } from './WheelWidget.types';

/** UI-only wheel state owned by the App controller. */
export interface WheelWidgetUiState {
  spinId: number;
  spinning: boolean;
}

export function createWheelWidgetUiState(): WheelWidgetUiState {
  return { spinId: 0, spinning: false };
}

const CLOCK_ICONS = ['🌅', '☀️', '🌇', '🌙'];

const SECTOR_COLORS: Record<WheelSectorEffect['type'], string> = {
  quiet: '#4f9b4a',
  gold: '#e7a92c',
  item: '#e7a92c',
  crystals: '#d9579a',
  loseGold: '#9a6a28',
  restIdle: '#6b4fa0',
  injureRandom: '#c8463e',
  reinforce: '#3d7fc4',
  dragon: '#d0622f',
  hasteRaids: '#3aa6a0',
};

export function buildWheelWidgetModel(engine: GameEngine, ui: WheelWidgetUiState, overlayOpen: boolean): WheelWidgetViewModel {
  const state = engine.state;
  const clock = state.clock;
  const wheel = currentWheel(state);
  const total = wheel.sectors.reduce((sum, sector) => sum + sector.weight, 0);
  const resting = wheel.sectors.findIndex(sector => sector.id === state.lastSectorId);
  const blocked = engine.spinBlockReason;
  const dayOfWeek = dayOfWeekOfClock(clock);

  // While the wheel is still turning, the newest block stays hidden so the result isn't spoiled.
  const visibleLog = ui.spinning ? state.spinLog.slice(0, -1) : state.spinLog;
  return {
    weekLabel: `Week ${weekOfClock(clock) + 1}`,
    dayLabel: `Day ${dayOfWeek + 1} of 7: ${weekdayName(dayOfWeek)}`,
    clocks: CLOCK_NAMES.map((label, index) => ({ label, icon: CLOCK_ICONS[index], active: index === clockOfDay(clock) })),
    sectors: wheel.sectors.map(sector => ({
      id: sector.id, icon: sector.icon, label: sector.label, description: sector.description,
      chanceLabel: pct(total > 0 ? sector.weight / total : 0), weight: sector.weight,
      color: SECTOR_COLORS[sector.effect.type],
    })),
    restingSectorIndex: resting >= 0 ? resting : null,
    canSpin: !blocked && !ui.spinning && !overlayOpen,
    spinHint: blocked ?? (ui.spinning ? 'The wheel is turning…' : 'Advance one clock and trigger one event (Space).'),
    spinId: ui.spinId,
    spinning: ui.spinning,
    log: visibleLog.map(entry => {
      const day = dayOfClock(entry.clock);
      return {
        id: entry.clock,
        heading: `Week ${weekOfClock(entry.clock) + 1}, Day ${dayOfWeekOfClock(entry.clock) + 1} · ${CLOCK_NAMES[clockOfDay(entry.clock)]}`,
        lines: entry.lines,
        tone: (day % 2) as 0 | 1,
      };
    }),
  };
}
