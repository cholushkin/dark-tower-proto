import { CONFIG } from "../data/config";

export const CLOCK_NAMES = ["Morning", "Day", "Evening", "Night"] as const;
export type ClockName = (typeof CLOCK_NAMES)[number];
export const NIGHT_CLOCK = 3;
const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function clocksToHours(clocks: number): number {
    return clocks * CONFIG.constants.clockHours;
}

/** Absolute clock index for an internal hour value. */
export function clockOfHour(hours: number): number {
    return Math.floor(hours / CONFIG.constants.clockHours + 1e-9);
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

export function formatClockLabel(clock: number): string {
    return `Day ${dayOfClock(clock) + 1} · ${CLOCK_NAMES[clockOfDay(clock)]}`;
}
