export interface PayrollGroupViewModel {
  label: string;
  countLabel: string;
  salaryText: string;
}

export interface PayrollViewModel {
  currentGoldText: string;
  upkeepText: string;
  groups: readonly PayrollGroupViewModel[];
  canPayAll: boolean;
  disabledReason?: string;
  /** Present while payroll is due, e.g. "3 spins left before the final spin". */
  spinsLeftText?: string;
  canDeclareBankruptcy: boolean;
}

export type PayrollAction = { type: 'payAllRequested' } | { type: 'closeRequested' } | { type: 'declareBankruptcyRequested' };
