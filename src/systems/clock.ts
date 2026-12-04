import { CONFIG } from "../data/config";

export const CLOCK_NAMES = ["Morning", "Day", "Evening", "Night"] as const;
export const NIGHT_CLOCK = 3;
const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function clocksToHours(clocks: number): number {
    return clocks * CONFIG.constants.clockHours;
}

export function clocksPerWeek(): number {
    return CONFIG.constants.clocksPerDay * CONFIG.constants.weekDays;
}

/** 0 = Morning … 3 = Night. */
export function clockOfDay(clock: number): number {
    return clock % CONFIG.constants.clocksPerDay;
}

export function dayOfClock(clock: number): number {
    return Math.floor(clock / CONFIG.constants.clocksPerDay);
}

export function weekOfClock(clock: number): number {
    return Math.floor(clock / clocksPerWeek());
}

/** 0-based day within the week. */
export function dayOfWeekOfClock(clock: number): number {
    return dayOfClock(clock) % CONFIG.constants.weekDays;
}

export function weekdayName(dayOfWeek: number): string {
    return WEEKDAY_NAMES[dayOfWeek % WEEKDAY_NAMES.length];
}

/** Remaining whole clocks until an internal end hour (at least 0). */
export function clocksUntil(endHour: number, now: number): number {
    return Math.max(0, Math.ceil((endHour - now) / CONFIG.constants.clockHours - 1e-9));
}
