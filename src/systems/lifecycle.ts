import { CONFIG } from "../data/config";
import type { WeekDef } from "../data/types";
import weeksData from "../data/weeks.json";
import type { GameState } from "../model/GameState";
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

export function checkDepartures(state: GameState, now: number): void {
    const departing = state.minions.filter(m =>
        m.waitingSince !== null && now - m.waitingSince > CONFIG.constants.bedEvictionHours);
    if (departing.length === 0) return;

    state.minions = state.minions.filter(m => !departing.includes(m));
    for (const minion of departing) {
        const notice = `A Rank ${minion.rank} minion left the tower after too long without a bed.`;
        state.departureNotices.push(notice);
        state.log(notice);
    }
}

export function triggerPaydayDue(state: GameState, now: number): void {
    state.paydayPending = true;
    state.paydayDueAtHour = now + CONFIG.constants.paydayWindowHours;
    const { emoji, title, flavor, reward } = weeks.find(week => week.weekNumber === state.week + 1)
        ?? randomWeeks[Math.floor(state.rng() * randomWeeks.length)];
    const rewardMessage = reward && state.addItems(reward.itemId, reward.count, { allowOverflow: true }) === 0
        ? reward.message : undefined;
    state.paydayAnnouncement = { emoji, title, flavor, rewardMessage };
    state.paused = true;
    state.log(`Payday has arrived. The Dark Lord awaits payment. ${emoji} ${title} — ${flavor}`);
    if (rewardMessage) state.log(rewardMessage);
}

export function checkBankruptcy(state: GameState, now: number): void {
    if (state.gameOver) return;
    if (state.paydayPending && state.paydayDueAtHour !== null && now >= state.paydayDueAtHour) {
        state.gameOver = "bankruptcy";
        state.log("GAME OVER — Bankruptcy. The weekly payroll went unpaid.");
    }
}
