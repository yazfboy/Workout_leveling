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

export interface LeaderboardState {
  version: 1;
  friends: LeaderboardEntry[];
  personalBest: PersonalBestRecord | null;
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
