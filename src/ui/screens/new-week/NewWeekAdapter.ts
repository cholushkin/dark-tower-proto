import type { GameEngine } from '../../../engine/GameEngine';
import { currentWheel } from '../../../systems/wheel';
import { asset } from '../assets';
import { pct } from '../shared';
import type { NewWeekAction, NewWeekViewModel } from './NewWeekViewModel';

const illustration = asset('week-spider.webp');

/** The New Week Announcement comes first; the Payday Announcement shows once it is dismissed. */
export function buildNewWeekViewModel(engine: GameEngine): NewWeekViewModel | null {
  const state = engine.state;
  const weekLabel = `Week ${state.week + 1}`;
  const announcement = state.weekAnnouncement;
  if (announcement) {
    const { sectors } = currentWheel(state);
    const total = sectors.reduce((sum, sector) => sum + sector.weight, 0);
    return {
      title: 'New Week',
      weekLabel,
      weekName: `${announcement.emoji} ${announcement.title}`,
      message: announcement.flavor,
      rewardMessage: announcement.rewardMessage,
      recoveryMessage: state.week > 0
        ? 'Village defenders have recovered and rewards have been replenished. Completed missions stay checked. Raids in progress and unclaimed reports are still reserved.'
        : undefined,
      sectors: sectors.map(sector => ({
        icon: sector.icon, label: sector.label, description: sector.description,
        chanceLabel: pct(total > 0 ? sector.weight / total : 0),
      })),
      illustrationSrc: illustration,
      canOpenPayroll: false,
      continueLabel: 'Continue',
    };
  }
  if (!state.paydayNotice || !state.paydayPending) return null;
  const event = state.weekEvent;
  return {
    title: 'Payday',
    weekLabel,
    weekName: event ? `${event.emoji} ${event.title}` : weekLabel,
    message: 'The last day of the week has begun. Your minions expect their wages.',
    paydayTitle: 'Payday has arrived',
    paydayMessage: `Pay ${state.weeklySalary()} Gold in salaries. The week's final spin stays locked until everyone is paid.`,
    illustrationSrc: illustration,
    canOpenPayroll: true,
    continueLabel: 'Continue',
  };
}

export interface NewWeekNav {
  dismiss(): void;
  openPayroll(): void;
}

export function handleNewWeekAction(engine: GameEngine, action: NewWeekAction, nav: NewWeekNav): void {
  if (engine.state.weekAnnouncement) engine.dismissNewWeekAnnouncement();
  else engine.dismissPaydayNotice();
  nav.dismiss();
  if (action.type === 'openPayrollRequested') nav.openPayroll();
}
