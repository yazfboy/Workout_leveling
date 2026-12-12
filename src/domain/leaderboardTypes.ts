import type { InventoryItemInstance, Phase3State } from './phase3Types';
import type { HunterRank } from './types';

export type LeaderboardMetricId =
  | 'effective_power'
  | 'base_power'
  | 'xp'
  | 'boss_wins'
  | 'str'
  | 'vit'
  | 'end'
  | 'agi';

export type LeaderboardScope = 'all' | 'benchmarks' | 'friends';

export type LeaderboardEntrySource = 'self' | 'benchmark' | 'friend';

export interface LeaderboardStatBlock {
  str: number;
  vit: number;
  end: number;
  agi: number;
}

export interface LeaderboardMetricSpec {
  id: LeaderboardMetricId;
  label: string;
  shortLabel: string;
  unit: string;
  group: 'primary' | 'stat';
}

export interface LeaderboardEntry {
  id: string;
  displayName: string;
  source: LeaderboardEntrySource;
  effectivePower: number;
  basePower: number;
  rank: HunterRank;
  title: string;
  level: number;
  totalXp: number;
  bossVictories: number;
  equippedCount: number;
  stats: LeaderboardStatBlock;
  baseStats: LeaderboardStatBlock;
  specialty?: string;
  importedAt?: string;
  cyclePowerDelta?: number;
}

export interface RankedLeaderboardRow {
  entry: LeaderboardEntry;
  position: number;
  metricValue: number;
  isSelf: boolean;
  deltaFromSelf: number;
}

export interface LeaderboardSummary {
  selfRow: RankedLeaderboardRow | null;
  totalCount: number;
  percentileTop: number | null;
  nextRivalRow: RankedLeaderboardRow | null;
  gapToNextRival: number;
  progressToNextRivalPct: number;
}

export interface PersonalBestRecord {
  highestEffectivePower: number;
  highestBasePower: number;
  bestPositionAll: number | null;
  updatedAt: string;
}

export type CycleHalfSlot = 'AM' | 'PM';

export interface CyclePeriodInfo {
  cycleKey: string;
  slot: CycleHalfSlot;
  slotLabel: string;
  dateLabel: string;
  cycleStartMs: number;
  nextRefreshMs: number;
  msUntilNextRefresh: number;
}

export interface LeaderboardCycleSnapshot {
  cycleKey: string;
  capturedAt: string;
  selfEntry: LeaderboardEntry;
  rankEffectiveAll: number;
  rankStrAll: number;
  hasProfile?: boolean;
}

export type ChestPeriodKind = 'weekly' | 'monthly';

export interface SeasonalPeriodInfo {
  kind: ChestPeriodKind;
  periodKey: string;
  label: string;
  msRemaining: number;
}

export interface ClaimedChestRecord {
  chestKey: string;
  kind: ChestPeriodKind;
  periodKey: string;
  periodLabel: string;
  claimedAt: string;
  qualifiedReason: string;
  grantedItemIds: string[];
  grantedItemNames: string[];
  badgeTitle: string;
}

export interface ChestEligibilityStatus {
  kind: ChestPeriodKind;
  chestKey: string;
  periodInfo: SeasonalPeriodInfo;
  claimedRecord: ClaimedChestRecord | null;
  isEligible: boolean;
  qualifiedReason: string | null;
  gapEffectivePower: number;
  gapStr: number;
  rewardSummary: string;
}

export interface PendingPowerUpdateInfo {
  hasPendingPowerUpdate: boolean;
  pendingPowerDelta: number;
}

export interface LeaderboardState {
  version: 1;
  friends: LeaderboardEntry[];
  personalBest: PersonalBestRecord | null;
  currentSnapshot: LeaderboardCycleSnapshot | null;
  previousSnapshot: LeaderboardCycleSnapshot | null;
  claimedChests: ClaimedChestRecord[];
}

export interface SyncLeaderboardSnapshotResult {
  state: LeaderboardState;
  synced: boolean;
  saved: boolean;
  message?: string;
}

export interface ClaimLeaderboardChestResult {
  status: 'claimed' | 'already_claimed' | 'rejected';
  leaderboardState: LeaderboardState;
  phase3State: Phase3State;
  claimedRecord?: ClaimedChestRecord;
  grantedItems?: InventoryItemInstance[];
  message: string;
}

export interface LeaderboardMutationOutcome {
  status: 'ok' | 'rejected';
  state: LeaderboardState;
  message: string;
  entry?: LeaderboardEntry;
}

export type DecodeHunterCardResult =
  | {
      ok: true;
      entry: LeaderboardEntry;
    }
  | {
      ok: false;
      error: string;
    };
