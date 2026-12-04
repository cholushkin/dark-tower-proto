export interface WheelSectorSummaryViewModel {
  icon:string;
  label:string;
  chanceLabel:string;
  description:string;
}
/** Shared by the New Week Announcement and the Payday Announcement. */
export interface NewWeekViewModel {
  title:string;
  weekLabel:string;
  weekName:string;
  message:string;
  rewardMessage?:string;
  recoveryMessage?:string;
  /** The week's wheel, listed on the New Week Announcement only. */
  sectors?:readonly WheelSectorSummaryViewModel[];
  paydayTitle?:string;
  paydayMessage?:string;
  illustrationSrc:string;
  canOpenPayroll:boolean;
  payrollDisabledReason?:string;
  continueLabel:string;
}
export type NewWeekAction = {type:'continueRequested'} | {type:'openPayrollRequested'};
