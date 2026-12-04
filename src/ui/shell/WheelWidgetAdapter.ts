import { CONFIG } from '../../data/config';
import type { WheelSectorEffect } from '../../data/types';
import type { GameEngine } from '../../engine/GameEngine';
import { CLOCK_NAMES, clockOfDay, dayOfClock, dayOfWeekOfClock, weekOfClock, weekdayName } from '../../systems/clock';
import { currentWheel } from '../../systems/wheel';
import { pct } from '../screens/shared';
import type { WheelSpinPhase, WheelWidgetViewModel } from './WheelWidget.types';

/** UI-only wheel state owned by the App controller. */
export interface WheelWidgetUiState {
  spinId: number;
  phase: WheelSpinPhase;
}

export function createWheelWidgetUiState(): WheelWidgetUiState {
  return { spinId: 0, phase: 'idle' };
}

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

  // While the wheel is landing, the newest block stays hidden so the result isn't spoiled.
  const visibleLog = ui.phase === 'landing' ? state.spinLog.slice(0, -1) : state.spinLog;
  return {
    weekLabel: `Week ${weekOfClock(clock) + 1}`,
    dayLabel: `Day ${dayOfWeek + 1} of 7: ${weekdayName(dayOfWeek)}`,
    days: Array.from({ length: CONFIG.constants.weekDays }, (_, index) => {
      const name = weekdayName(index);
      return { letter: name[0], name, current: index === dayOfWeek, past: index < dayOfWeek, payday: index === CONFIG.constants.weekDays - 1 };
    }),
    clocks: CLOCK_NAMES.map((label, index) => ({ label, active: index === clockOfDay(clock) })),
    sectors: wheel.sectors.map(sector => ({
      id: sector.id, icon: sector.icon, label: sector.label, description: sector.description,
      chanceLabel: pct(total > 0 ? sector.weight / total : 0), weight: sector.weight,
      color: SECTOR_COLORS[sector.effect.type],
    })),
    restingSectorIndex: resting >= 0 ? resting : null,
    canSpin: !blocked && ui.phase === 'idle' && !overlayOpen,
    spinHint: blocked ?? (ui.phase !== 'idle' ? 'The wheel is turning…' : 'Advance one clock and trigger one event (Space).'),
    spinId: ui.spinId,
    phase: ui.phase,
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
