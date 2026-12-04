/** `flowing`: time advances and the wheel turns freely; `landing`: the result is known and the wheel slows onto it. */
export type WheelSpinPhase = 'idle' | 'flowing' | 'landing';

export interface WheelSectorViewModel {
  readonly id: string;
  readonly icon: string;
  readonly label: string;
  readonly description: string;
  readonly chanceLabel: string;
  /** Relative size of the slice; matches the sector's chance. */
  readonly weight: number;
  readonly color: string;
}

export interface SpinLogBlockViewModel {
  /** Unique per block (the clock the spin reached). */
  readonly id: number;
  readonly heading: string;
  readonly lines: readonly string[];
  /** Alternates 0/1 by in-game day so consecutive days read apart. */
  readonly tone: 0 | 1;
}

export interface ClockTileViewModel {
  readonly label: string;
  readonly active: boolean;
}

export interface WeekDayCellViewModel {
  /** One-letter weekday, e.g. "M". */
  readonly letter: string;
  readonly name: string;
  readonly current: boolean;
  readonly past: boolean;
  /** Salaries fall due on this day. */
  readonly payday: boolean;
}

export interface WheelWidgetViewModel {
  readonly weekLabel: string;
  readonly dayLabel: string;
  readonly days: readonly WeekDayCellViewModel[];
  readonly clocks: readonly ClockTileViewModel[];
  readonly sectors: readonly WheelSectorViewModel[];
  /** Sector shown under the pointer when the wheel is at rest. */
  readonly restingSectorIndex: number | null;
  readonly canSpin: boolean;
  readonly spinHint: string;
  /** Increments once per resolved spin; the view lands on `restingSectorIndex` when it changes. */
  readonly spinId: number;
  readonly phase: WheelSpinPhase;
  readonly log: readonly SpinLogBlockViewModel[];
}

export type WheelWidgetAction = Readonly<{ type: 'spin' }>;

export type WheelWidgetActionHandler = (action: WheelWidgetAction) => void;

export interface WheelWidgetHandle {
  setModel(model: Readonly<WheelWidgetViewModel>): void;
  destroy(): void;
}
