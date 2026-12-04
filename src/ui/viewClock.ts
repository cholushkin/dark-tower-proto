import type { GameState } from '../model/GameState';
import { clocksUntil } from '../systems/clock';

/**
 * The time the UI draws, which runs ahead of `state.hours` while a spin plays out so timers and
 * progress bars visibly advance before the engine resolves the clock. Presentation only:
 * gameplay always reads `state.hours`.
 */
let displayHours: number | null = null;

export function setDisplayHours(hours: number | null): void {
  displayHours = hours;
}

export function viewHours(state: GameState): number {
  return displayHours ?? state.hours;
}

interface Timed { readonly startHour: number; readonly endHour: number }

export function processProgress(state: GameState, process: Timed): number {
  const span = Math.max(Number.EPSILON, process.endHour - process.startHour);
  return Math.min(1, Math.max(0, (viewHours(state) - process.startHour) / span));
}

/** Whole clocks still to run; a partly elapsed clock counts as one. */
export function processClocksLeft(state: GameState, process: Timed): number {
  return clocksUntil(process.endHour, viewHours(state));
}

export function processRemainingLabel(state: GameState, process: Timed): string {
  const clocks = processClocksLeft(state, process);
  return `${clocks} clock${clocks === 1 ? '' : 's'}`;
}
