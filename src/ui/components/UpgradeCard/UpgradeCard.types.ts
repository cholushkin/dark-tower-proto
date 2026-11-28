export interface UpgradeCardViewModel {
  readonly hidden?: boolean;
  readonly id: string;
  readonly icon: string;
  readonly iconSrc?: string;
  readonly title: string;
  readonly cardText: string;
  readonly description: string;
  readonly progress?: number;
  readonly remainingLabel?: string;
  readonly completed: boolean;
  /** A display-ready label. Prices and affordability are calculated outside this component. */
  readonly buttonLabel: string;
  readonly canUpgrade: boolean;
  readonly disabledReason?: string;
}
export interface UpgradeCardHandle {
  setModel(model: Readonly<UpgradeCardViewModel>): void;
  destroy(): void;
}
export type UpgradeCardActionHandler = (upgradeId: string) => void;
