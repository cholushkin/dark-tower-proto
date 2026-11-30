import { CONFIG } from "../data/config";
import { GameState } from "../model/GameState";
import type { Process, RaidProcess, WalkbackProcess } from "../model/types";
import { realSecondsToGameHours } from "./Clock";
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
import { nightfall, checkDepartures, triggerPaydayDue, checkBankruptcy } from "../systems/lifecycle";

export class GameEngine {
    readonly state: GameState;

    constructor(state = new GameState()) {
        this.state = state;
        for (const process of state.processes) {
            if (process.type === "raid") ensureRaidSnapshot(state, process);
        }
        completeTreatmentRestUpTo(state, state.hours);
        recoverVillages(state);
    }

    tick(realDeltaSeconds: number): void {
        if (this.state.gameOver || this.state.paused) return;
        const deltaHours = realSecondsToGameHours(realDeltaSeconds, this.state.speed);
        this.advance(deltaHours);
    }

    setPaused(paused: boolean): void {
        this.state.paused = paused;
    }

    dismissNewWeekAnnouncement(): void {
        this.state.paydayAnnouncement = null;
    }

    setSpeed(speed: number): void {
        this.state.speed = speed;
    }

    private advance(deltaHours: number): void {
        const target = this.state.hours + deltaHours;
        let guard = 0;
        while (!this.state.paused && this.state.hours < target - 1e-9 && guard++ < 100000) {
            const nextDayBoundary = (Math.floor(this.state.hours / 24) + 1) * 24;
            const stepTo = Math.min(nextDayBoundary, target);
            this.completeProcessesUpTo(stepTo);
            this.state.hours = stepTo;
            this.runAutoAssignment(stepTo);
            if (Math.abs(stepTo - nextDayBoundary) < 1e-6) {
                this.onDayBoundary(stepTo);
                this.runAutoAssignment(stepTo);
            }
        }
        checkBankruptcy(this.state, this.state.hours);
    }

    private onDayBoundary(now: number): void {
        nightfall(this.state, now);
        const day = Math.round(now / 24);
        if (day > 0 && day % CONFIG.constants.weekDays === 0) {
            recoverVillages(this.state);
            triggerPaydayDue(this.state, now);
        }
        checkDepartures(this.state, now);
    }

    private runAutoAssignment(now: number): void {
        assignBeds(this.state, now);
        assignCells(this.state, now);
    }

    private completeProcessesUpTo(boundary: number): void {
        const due = this.state.processes
            .filter(p => p.endHour <= boundary + 1e-9)
            .sort((a, b) => a.endHour - b.endHour);
        for (const process of due) {
            this.dispatchCompletion(process, process.endHour);
            this.state.processes = this.state.processes.filter(p => p.id !== process.id);
        }
        completeTreatmentRestUpTo(this.state, boundary);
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
            case "walkback": this.completeWalkback(process, now); break;
        }
    }

    private completeRaid(process: RaidProcess): void {
        const draft = resolveRaid(this.state, process);
        this.state.pendingReports.set(process.missionId, draft);
        this.state.missionRunningProcess.delete(process.missionId);
        const raidDurationHours = process.endHour - process.startHour;
        const walkback: WalkbackProcess = {
            id: this.state.genId("walkback"), type: "walkback",
            startHour: process.endHour, endHour: process.endHour + raidDurationHours,
            missionId: process.missionId,
        };
        this.state.processes.push(walkback);
        this.state.log(`Raid on ${missionDef(process.missionId).name} is over. The squad is walking back to the tower.`);
    }

    private completeWalkback(process: WalkbackProcess, now: number): void {
        if (!this.state.pendingReports.has(process.missionId)) return;
        this.state.log(`The squad walked back from ${missionDef(process.missionId).name} without being teleported.`);
        sysClaimReport(this.state, process.missionId, now);
        this.runAutoAssignment(now);
    }

    forceCompleteProcess(processId: string): void {
        const process = this.state.processes.find(p => p.id === processId);
        if (!process) return;
        this.dispatchCompletion(process, this.state.hours);
        this.state.processes = this.state.processes.filter(p => p.id !== processId);
        this.runAutoAssignment(this.state.hours);
        checkBankruptcy(this.state, this.state.hours);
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
        return sysPayAll(this.state);
    }
}
