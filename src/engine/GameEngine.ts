import { CONFIG } from "../data/config";
import type { WheelSectorDef } from "../data/types";
import { GameState } from "../model/GameState";
import type { Process, RaidProcess, SpinLogEntry } from "../model/types";
import { clockOfDay, clocksToHours, dayOfWeekOfClock, NIGHT_CLOCK } from "../systems/clock";
import { completeRest, completeTreatment, completeTreatmentRestUpTo, assignBeds } from "../systems/recovery";
import { completeTraining, startTraining as sysStartTraining } from "../systems/trainingHall";
import { cancelNormalSale, completeSale, startNormalSale as sysStartNormalSale, instantSale as sysInstantSale, useItem as sysUseItem } from "../systems/storehouse";
import { completeUpgrade, purchaseUpgrade as sysPurchaseUpgrade } from "../systems/upgrades";
import { completeIncrementalUpgrade, purchaseIncremental as sysPurchaseIncremental } from "../systems/incrementalUpgrades";
import { completeDungeonProcess, assignCells, claimInterrogation as sysClaimInterrogation } from "../systems/dungeon";
import { launchRaid as sysLaunchRaid, resolveRaid, missionDef, recoverVillages, ensureRaidSnapshot, unlockTier } from "../systems/world";
import { claimReport as sysClaimReport } from "../systems/raidReport";
import { creditGold } from "../systems/economy";
import { payAll as sysPayAll } from "../systems/payroll";
import { nightfall, checkDepartures, triggerPaydayDue, startWeek, declareBankruptcy as sysDeclareBankruptcy } from "../systems/lifecycle";
import { applySector, currentWheel, rollSector, spinBlockReason } from "../systems/wheel";

const SPIN_LOG_LIMIT = 300;

export interface SpinResult {
    readonly sector: WheelSectorDef;
    /** Index of the landed sector in the week's wheel, for the wheel animation. */
    readonly sectorIndex: number;
    readonly entry: SpinLogEntry;
}

export class GameEngine {
    readonly state: GameState;

    constructor(state = new GameState()) {
        this.state = state;
        for (const process of state.processes) {
            if (process.type === "raid") ensureRaidSnapshot(state, process);
        }
        completeTreatmentRestUpTo(state, state.hours);
        recoverVillages(state);
        if (!state.weekEvent) startWeek(state, { announce: state.hours === 0 && state.spinLog.length === 0 });
    }

    /** Null when the player may spin; otherwise the reason the Spin button is locked. */
    get spinBlockReason(): string | null {
        return spinBlockReason(this.state);
    }

    /**
     * Advances exactly one clock, then lands one wheel sector. Everything that happened is
     * returned as a Spin Log entry and appended to the state's log. `sectorId` forces a sector of
     * the current wheel (debug tools and tests); it is ignored when the wheel lacks that sector.
     */
    spin({ sectorId }: { sectorId?: string } = {}): SpinResult | null {
        const state = this.state;
        if (spinBlockReason(state)) return null;
        const target = state.hours + clocksToHours(1);
        const lines = this.completeProcessesUpTo(target);
        state.hours = target;

        const clock = state.clock;
        const clockInDay = clockOfDay(clock);
        const dayOfWeek = dayOfWeekOfClock(clock);
        if (clockInDay === NIGHT_CLOCK) {
            nightfall(state, target);
            lines.push("🌙 Nightfall: all minions grow Tired.");
        }
        if (clockInDay === 0 && dayOfWeek === 0) {
            recoverVillages(state);
            startWeek(state, { announce: true });
            const event = state.weekEvent!;
            lines.push(`📅 Week ${state.week + 1} begins: ${event.emoji} ${event.title}. Villages have recovered.`);
            if (state.weekAnnouncement?.rewardMessage) lines.push(`🎁 ${state.weekAnnouncement.rewardMessage}`);
        }
        if (clockInDay === 0 && dayOfWeek === CONFIG.constants.weekDays - 1) {
            triggerPaydayDue(state);
            lines.push(`👑 Payday: ${state.weeklySalary()} Gold in salaries is due before the week's final spin.`);
        }
        this.runAutoAssignment(target);

        const wheel = currentWheel(state);
        const sector = wheel.sectors.find(entry => entry.id === sectorId) ?? rollSector(state);
        lines.push(applySector(state, sector, target));
        state.lastSectorId = sector.id;
        this.runAutoAssignment(target);

        lines.push(...checkDepartures(state, target).map(notice => `🚪 ${notice}`));
        const entry: SpinLogEntry = { clock, lines };
        state.spinLog.push(entry);
        if (state.spinLog.length > SPIN_LOG_LIMIT) state.spinLog.splice(0, state.spinLog.length - SPIN_LOG_LIMIT);
        return { sector, sectorIndex: wheel.sectors.indexOf(sector), entry };
    }

    dismissNewWeekAnnouncement(): void {
        this.state.weekAnnouncement = null;
    }

    dismissPaydayNotice(): void {
        this.state.paydayNotice = false;
    }

    declareBankruptcy(): boolean {
        return sysDeclareBankruptcy(this.state);
    }

    private runAutoAssignment(now: number): void {
        assignBeds(this.state, now);
        assignCells(this.state, now);
    }

    /** Completes due processes in end-time order and returns their Spin Log lines. */
    private completeProcessesUpTo(boundary: number): string[] {
        const due = this.state.processes
            .filter(p => p.endHour <= boundary + 1e-9)
            .sort((a, b) => a.endHour - b.endHour);
        const lines: string[] = [];
        let rested = 0;
        let healed = 0;
        for (const process of due) {
            if (process.type === "rest") rested++;
            else if (process.type === "treatment") healed++;
            this.dispatchCompletion(process, process.endHour);
            this.state.processes = this.state.processes.filter(p => p.id !== process.id);
            const line = this.describeCompletion(process);
            if (line) lines.push(line);
        }
        completeTreatmentRestUpTo(this.state, boundary);
        if (healed > 0) lines.unshift(`🩹 ${healed} minion${healed === 1 ? "" : "s"} recovered from injuries.`);
        if (rested > 0) lines.unshift(`🛏️ ${rested} minion${rested === 1 ? "" : "s"} finished resting.`);
        return lines;
    }

    private describeCompletion(process: Process): string | null {
        switch (process.type) {
            case "rest":
            case "treatment":
                return null;
            case "training": {
                const rank = CONFIG.ranks[process.toRank - 1];
                return `🎓 Training complete: a minion is now Rank ${rank.rank} (${rank.name}).`;
            }
            case "sale": {
                const item = CONFIG.items.find(entry => entry.id === process.itemId);
                return `💰 Sale complete: +${process.goldValue} Gold for ${process.count} ${item?.name ?? process.itemId}.`;
            }
            case "upgrade":
            case "incrementalUpgrade": {
                const def = [...CONFIG.upgrades, ...CONFIG.incrementalUpgrades].find(entry => entry.id === process.upgradeId);
                return `🔨 Upgrade complete: ${def?.name ?? process.upgradeId}.`;
            }
            case "dungeon":
                return `⛓️ A Rank ${process.rank} prisoner is ready for interrogation.`;
            case "raid": {
                const report = this.state.pendingReports.get(process.missionId);
                const outcome = report?.success ? "victory" : "defeat";
                return `⚔️ Raid on ${missionDef(process.missionId).name}: ${outcome}. The report is ready to Claim.`;
            }
        }
    }

    private dispatchCompletion(process: Process, now: number): void {
        switch (process.type) {
            case "rest": completeRest(this.state, process, now); break;
            case "treatment": completeTreatment(this.state, process, now); break;
            case "training": completeTraining(this.state, process, now); break;
            case "sale": completeSale(this.state, process); break;
            case "upgrade": completeUpgrade(this.state, process); break;
            case "incrementalUpgrade": completeIncrementalUpgrade(this.state, process); break;
            case "dungeon": completeDungeonProcess(this.state, process); break;
            case "raid": this.completeRaid(process); break;
        }
    }

    /** The raid's clocks include the trip home, so the report is ready as soon as it ends. */
    private completeRaid(process: RaidProcess): void {
        const draft = resolveRaid(this.state, process);
        this.state.pendingReports.set(process.missionId, draft);
        this.state.missionRunningProcess.delete(process.missionId);
        this.state.log(`Raid on ${missionDef(process.missionId).name} is over. The report is ready.`);
    }

    forceCompleteProcess(processId: string): void {
        const process = this.state.processes.find(p => p.id === processId);
        if (!process) return;
        this.dispatchCompletion(process, this.state.hours);
        this.state.processes = this.state.processes.filter(p => p.id !== processId);
        this.runAutoAssignment(this.state.hours);
    }

    get nextDebugTier(): number | undefined {
        const missions = this.state.activeMissions();
        return CONFIG.worldTiers.find(({ tier }) => tier <= 4 && !this.state.unlockedTiers.has(tier)
            && missions.some(mission => mission.tier === tier))?.tier;
    }

    debugUnlockNextTier(): void {
        const tier = this.nextDebugTier;
        if (tier !== undefined) unlockTier(this.state, tier);
    }

    debugGiveAllUpgrades(): void {
        for (const upgrade of [...CONFIG.upgrades, ...CONFIG.incrementalUpgrades]) {
            this.acquireUpgrade(upgrade.id);
        }
    }

    debugAddGold(): void {
        creditGold(this.state, 1_000);
    }

    /** Spins up to `count` times, stopping early at a locked spin. */
    debugSpin(count: number): void {
        for (let i = 0; i < count; i++) if (!this.spin()) return;
    }

    // ---- Action API (thin pass-throughs the UI calls directly) ----

    claimInterrogation(prisonerId: string): boolean {
        const claimed = sysClaimInterrogation(this.state, prisonerId, this.state.hours);
        if (claimed) this.runAutoAssignment(this.state.hours);
        return claimed;
    }

    dismissInterrogationResult(): void {
        this.state.interrogationResult = null;
    }

    buyUpgrade(upgradeId: string): boolean {
        return sysPurchaseUpgrade(this.state, upgradeId, this.state.hours);
    }

    buyIncremental(upgradeId: string): boolean {
        return sysPurchaseIncremental(this.state, upgradeId, this.state.hours);
    }

    startTraining(minionId: string): boolean {
        return sysStartTraining(this.state, minionId, this.state.hours);
    }

    acquireUpgrade(upgradeId: string): boolean {
        return this.state.acquireUpgrade(upgradeId);
    }

    useItem(stackId: string): string | null {
        return sysUseItem(this.state, stackId);
    }

    startNormalSale(stackId: string): boolean {
        return sysStartNormalSale(this.state, stackId, this.state.hours);
    }

    cancelNormalSale(stackId: string): boolean {
        return cancelNormalSale(this.state, stackId);
    }

    instantSale(stackId: string): boolean {
        return sysInstantSale(this.state, stackId);
    }

    launchRaid(missionId: string, squad: string[]): boolean {
        return sysLaunchRaid(this.state, missionId, squad, this.state.hours);
    }

    claimReport(missionId: string): boolean {
        const claimed = sysClaimReport(this.state, missionId, this.state.hours);
        if (claimed) this.runAutoAssignment(this.state.hours);
        return claimed;
    }

    payPayroll(): boolean {
        const paid = sysPayAll(this.state);
        if (paid) this.state.paydayNotice = false;
        return paid;
    }
}
