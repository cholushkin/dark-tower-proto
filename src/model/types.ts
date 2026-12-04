import type { PrisonerDef } from '../data/types';

export type MinionActivityType = "idle" | "raid" | "training" | "resting" | "treatment";

export interface MinionActivity {
    type: MinionActivityType;
    processId?: string;
    missionId?: string;
}

export interface Minion {
    id: string;
    rank: number;
    tired: boolean;
    injured: boolean;
    activity: MinionActivity;
    /** Game-hour timestamp since this minion became free + (Tired or Injured) without a bed. */
    waitingSince: number | null;
}

export type PrisonerFallbackOutcome =
    | { type: 'recruit'; injured: boolean; ransomGold: number }
    | { type: 'death' };

export type PrisonerOutcome =
    | PrisonerFallbackOutcome
    | { type: 'reveal'; locationId: string }
    | { type: 'upgrade'; upgradeId: string };

export interface InterrogationResult {
    title: string;
    message: string;
    upgradeId?: string;
    gold?: number;
}

export interface Prisoner extends PrisonerDef {
    id: string;
    rank: number;
    processId: string | null;
    outcome?: PrisonerOutcome;
    /** Prepared alongside discoveries so a duplicate reward can fall back without rerolling. */
    fallbackOutcome?: PrisonerFallbackOutcome;
}

export interface ItemStack {
    id: string;
    itemId: string;
    count: number;
}

interface BaseProcess {
    id: string;
    startHour: number;
    endHour: number;
}

export interface RaidProcess extends BaseProcess {
    type: "raid";
    missionId: string;
    squad: string[];
    /** Launch snapshots isolate ongoing raids from weekly recovery. Optional for old saves. */
    raidWeek?: number;
    defenderRanks?: number[];
    rewards?: VillageRewards;
}

export interface VillageRewards {
    gold: number;
    crystals: number;
    lootCopies: string[];
    prisoners: PrisonerDef[];
}

export interface VillageState {
    week: number;
    activeDefenderRanks: number[];
    rewards: VillageRewards;
    raided: boolean;
}

export interface RestProcess extends BaseProcess {
    type: "rest";
    minionId: string;
}

export interface TreatmentProcess extends BaseProcess {
    type: "treatment";
    minionId: string;
    /** Fatigue gained during treatment starts a new rest interval. Defaults to admission. */
    restStartHour?: number;
}

export interface TrainingProcess extends BaseProcess {
    type: "training";
    minionId: string;
    fromRank: number;
    toRank: number;
}

export interface SaleProcess extends BaseProcess {
    type: "sale";
    stackId: string;
    itemId: string;
    count: number;
    goldValue: number;
}

export interface UpgradeProcess extends BaseProcess {
    type: "upgrade";
    upgradeId: string;
}

export interface IncrementalUpgradeProcess extends BaseProcess {
    type: "incrementalUpgrade";
    upgradeId: string;
    /** Preserve the agreed completion reward when migrating old construction. */
    completionXp?: number;
}

export interface DungeonProcess extends BaseProcess {
    type: "dungeon";
    prisonerId: string;
    rank: number;
}

export type Process =
    | RaidProcess
    | RestProcess
    | TreatmentProcess
    | TrainingProcess
    | SaleProcess
    | UpgradeProcess
    | IncrementalUpgradeProcess
    | DungeonProcess;

export type MissionState =
    | "LOCKED"
    | "AVAILABLE"
    | "RUNNING"
    | "COMPLETED_UNCLAIMED"
    | "COOLDOWN";

export interface BattleReplayUnit {
    readonly id: string;
    readonly rank: number;
    readonly health: number;
}

export interface BattleReplayHit {
    readonly attackerId: string;
    readonly targetId: string;
    readonly damage: number;
    readonly instantKill?: true;
}

export interface BattleReplayRound {
    readonly hits: readonly BattleReplayHit[];
    readonly endHealth: readonly { readonly unitId: string; readonly health: number }[];
}

export interface BattleReplay {
    readonly attackers: readonly BattleReplayUnit[];
    readonly defenders: readonly BattleReplayUnit[];
    readonly rounds: readonly BattleReplayRound[];
}

export interface RaidReportDraft {
    missionId: string;
    success: boolean;
    squad: string[];
    goldFound: number;
    crystalsFound: number;
    /** One entry per discovered physical item copy. */
    lootCopies: string[];
    prisonersFound: PrisonerDef[];
    injuredMinionIds: string[];
    raidWeek?: number;
    defendersBefore?: number;
    defenderLosses?: number;
    defendersRemaining?: number;
    durationHours?: number;
    battleReplay?: BattleReplay;
}

export interface WeekEvent {
    emoji: string;
    title: string;
    flavor: string;
    wheelId: string;
}

export interface WeekAnnouncement {
    emoji: string;
    title: string;
    flavor: string;
    rewardMessage?: string;
}

/** One Spin Log block: everything that happened during one spin. */
export interface SpinLogEntry {
    /** Absolute clock index reached by this spin (hours / clockHours). */
    clock: number;
    lines: string[];
}
