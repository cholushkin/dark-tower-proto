import { CONFIG } from "../data/config";
import type { WeekDef } from "../data/types";
import weeksData from "../data/weeks.json";
import { DEFAULT_WHEEL_ID } from "../data/wheels";
import type { GameState } from "../model/GameState";
import { clocksToHours } from "./clock";
import { markWaitingIfIdle } from "./recovery";

const weeks: readonly WeekDef[] = weeksData;
const randomWeeks = weeks.filter(week => week.weekNumber === undefined);

export function nightfall(state: GameState, now: number): void {
    for (const minion of state.minions) {
        if (!minion.tired && minion.activity.type === "treatment") {
            const process = state.processes.find(p => p.id === minion.activity.processId);
            if (process?.type === "treatment") process.restStartHour = now;
        }
        minion.tired = true;
        markWaitingIfIdle(state, minion, now);
    }
    state.log("Nightfall. All minions grow tired.");
}

/** Removes minions who waited too long for a bed and returns one notice per departure. */
export function checkDepartures(state: GameState, now: number): string[] {
    const limit = clocksToHours(CONFIG.constants.bedEvictionClocks);
    const departing = state.minions.filter(m => m.waitingSince !== null && now - m.waitingSince > limit + 1e-9);
    if (departing.length === 0) return [];

    state.minions = state.minions.filter(m => !departing.includes(m));
    const notices = departing.map(minion => `A Rank ${minion.rank} minion left the tower after too long without a bed.`);
    for (const notice of notices) {
        state.departureNotices.push(notice);
        state.log(notice);
    }
    return notices;
}

/**
 * Picks the current week's event, which also decides the week's wheel. Loaded games that predate
 * weekly wheels pass `announce: false` so they get a wheel without a duplicate gift or popup.
 */
export function startWeek(state: GameState, { announce }: { announce: boolean }): void {
    const { emoji, title, flavor, reward, wheelId } = weeks.find(week => week.weekNumber === state.week + 1)
        ?? randomWeeks[Math.min(randomWeeks.length - 1, Math.floor(state.rng() * randomWeeks.length))];
    state.weekEvent = { emoji, title, flavor, wheelId: wheelId ?? DEFAULT_WHEEL_ID };
    state.lastSectorId = null;
    if (!announce) return;
    const rewardMessage = reward && state.addItems(reward.itemId, reward.count, { allowOverflow: true }) === 0
        ? reward.message : undefined;
    state.weekAnnouncement = { emoji, title, flavor, rewardMessage };
    state.log(`Week ${state.week + 1} begins: ${emoji} ${title} — ${flavor}`);
    if (rewardMessage) state.log(rewardMessage);
}

export function triggerPaydayDue(state: GameState): void {
    state.paydayPending = true;
    state.paydayNotice = true;
    state.log("Payday has arrived. Pay all salaries before the week's final spin.");
}

/** Only an unpayable outstanding payroll can be declared; it ends the game permanently. */
export function declareBankruptcy(state: GameState): boolean {
    if (state.gameOver || !state.paydayPending || state.gold >= state.weeklySalary()) return false;
    state.gameOver = "bankruptcy";
    state.log("GAME OVER — Bankruptcy. The weekly payroll went unpaid.");
    return true;
}
