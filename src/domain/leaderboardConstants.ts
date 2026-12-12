import type {
  ChestPeriodKind,
  LeaderboardEntry,
  LeaderboardMetricId,
  LeaderboardMetricSpec,
  LeaderboardStatBlock,
} from './leaderboardTypes';
import { resolveRankTier } from './statsEngine';
import { calculateLevelProgress } from './workoutEngine';

export const MAX_LEADERBOARD_FRIENDS = 30;

export const MAX_CLAIMED_CHESTS = 100;

export const HUNTER_CARD_CODE_PREFIX = 'WL1-';

export const WEEKLY_CHEST_REWARD_POOL: readonly string[] = [
  'item_twin_blades',
  'item_pulse_ring',
  'item_iron_greatsword',
  'item_titan_plate',
  'item_gale_amulet',
];

export const MONTHLY_CHEST_REWARD_POOL: readonly string[] = [
  'item_iron_greatsword',
  'item_titan_plate',
  'item_gale_amulet',
];

export const CHEST_REWARD_SUMMARY: Record<ChestPeriodKind, string> = {
  weekly: '1 trang bị Hiếm / Sử thi đảm bảo',
  monthly: '2 trang bị Sử thi đảm bảo',
};

export const LEADERBOARD_METRICS: LeaderboardMetricSpec[] = [
  {
    id: 'effective_power',
    label: 'Lực chiến',
    shortLabel: 'Lực chiến',
    unit: 'điểm',
    group: 'primary',
  },
  {
    id: 'base_power',
    label: 'Thể lực gốc',
    shortLabel: 'Thể lực gốc',
    unit: 'điểm',
    group: 'primary',
  },
  {
    id: 'xp',
    label: 'Cấp độ & XP',
    shortLabel: 'Cấp độ & XP',
    unit: 'XP',
    group: 'primary',
  },
  {
    id: 'boss_wins',
    label: 'Chiến tích Boss',
    shortLabel: 'Boss',
    unit: 'trận thắng',
    group: 'primary',
  },
  {
    id: 'str',
    label: 'STR',
    shortLabel: 'STR',
    unit: 'STR',
    group: 'stat',
  },
  {
    id: 'vit',
    label: 'VIT',
    shortLabel: 'VIT',
    unit: 'VIT',
    group: 'stat',
  },
  {
    id: 'end',
    label: 'END',
    shortLabel: 'END',
    unit: 'END',
    group: 'stat',
  },
  {
    id: 'agi',
    label: 'AGI',
    shortLabel: 'AGI',
    unit: 'AGI',
    group: 'stat',
  },
];

export const LEADERBOARD_METRIC_MAP: Record<LeaderboardMetricId, LeaderboardMetricSpec> =
  Object.fromEntries(LEADERBOARD_METRICS.map((spec) => [spec.id, spec])) as Record<
    LeaderboardMetricId,
    LeaderboardMetricSpec
  >;

interface BenchmarkHunterSeed {
  id: string;
  displayName: string;
  baseStats: LeaderboardStatBlock;
  stats: LeaderboardStatBlock;
  totalXp: number;
  bossVictories: number;
  equippedCount: number;
  specialty: string;
}

function buildBenchmarkEntry(seed: BenchmarkHunterSeed): LeaderboardEntry {
  const basePower =
    seed.baseStats.str + seed.baseStats.vit + seed.baseStats.end + seed.baseStats.agi;
  const effectivePower = seed.stats.str + seed.stats.vit + seed.stats.end + seed.stats.agi;
  const { rank, title } = resolveRankTier(effectivePower);
  const { level } = calculateLevelProgress(seed.totalXp);

  return {
    id: seed.id,
    displayName: seed.displayName,
    source: 'benchmark',
    effectivePower,
    basePower,
    rank,
    title,
    level,
    totalXp: seed.totalXp,
    bossVictories: seed.bossVictories,
    equippedCount: seed.equippedCount,
    stats: { ...seed.stats },
    baseStats: { ...seed.baseStats },
    specialty: seed.specialty,
  };
}

/**
 * 16 original local Association benchmark profiles spanning all 6 tiers (S..E).
 * Every stat block, total power, rank tier, and level is mathematically consistent.
 */
const BENCHMARK_SEEDS: BenchmarkHunterSeed[] = [
  // Rank S (>= 340): 418, 378, 346
  {
    id: 'bench_s1',
    displayName: 'Trần Quốc Bảo',
    baseStats: { str: 96, vit: 92, end: 88, agi: 84 },
    stats: { str: 112, vit: 106, end: 102, agi: 98 },
    totalXp: 6400,
    bossVictories: 28,
    equippedCount: 3,
    specialty: 'Toàn diện',
  },
  {
    id: 'bench_s2',
    displayName: 'Elena Novak',
    baseStats: { str: 84, vit: 82, end: 86, agi: 80 },
    stats: { str: 94, vit: 92, end: 98, agi: 94 },
    totalXp: 5200,
    bossVictories: 22,
    equippedCount: 3,
    specialty: 'Tăng sức bền',
  },
  {
    id: 'bench_s3',
    displayName: 'Nguyễn Hải Đăng',
    baseStats: { str: 90, vit: 82, end: 68, agi: 66 },
    stats: { str: 104, vit: 92, end: 76, agi: 74 },
    totalXp: 4350,
    bossVictories: 19,
    equippedCount: 3,
    specialty: 'Tăng sức mạnh',
  },

  // Rank A (285..339): 326, 304, 288
  {
    id: 'bench_a1',
    displayName: 'Kenji Takahashi',
    baseStats: { str: 76, vit: 74, end: 70, agi: 72 },
    stats: { str: 86, vit: 82, end: 76, agi: 82 },
    totalXp: 3650,
    bossVictories: 16,
    equippedCount: 3,
    specialty: 'Toàn diện',
  },
  {
    id: 'bench_a2',
    displayName: 'Lê Thảo Vy',
    baseStats: { str: 64, vit: 68, end: 74, agi: 70 },
    stats: { str: 70, vit: 74, end: 82, agi: 78 },
    totalXp: 3100,
    bossVictories: 14,
    equippedCount: 2,
    specialty: 'Tăng sức bền',
  },
  {
    id: 'bench_a3',
    displayName: 'Marcus Vance',
    baseStats: { str: 78, vit: 70, end: 56, agi: 58 },
    stats: { str: 88, vit: 78, end: 60, agi: 62 },
    totalXp: 2680,
    bossVictories: 12,
    equippedCount: 2,
    specialty: 'Tăng sức mạnh',
  },

  // Rank B (225..284): 268, 246, 228
  {
    id: 'bench_b1',
    displayName: 'Phạm Đức Anh',
    baseStats: { str: 68, vit: 64, end: 56, agi: 56 },
    stats: { str: 76, vit: 70, end: 60, agi: 62 },
    totalXp: 2200,
    bossVictories: 10,
    equippedCount: 2,
    specialty: 'Tăng cơ bắp',
  },
  {
    id: 'bench_b2',
    displayName: 'Hannah Lin',
    baseStats: { str: 54, vit: 58, end: 60, agi: 56 },
    stats: { str: 58, vit: 62, end: 66, agi: 60 },
    totalXp: 1850,
    bossVictories: 8,
    equippedCount: 2,
    specialty: 'Giảm mỡ & siết cơ',
  },
  {
    id: 'bench_b3',
    displayName: 'Võ Thành Nam',
    baseStats: { str: 62, vit: 56, end: 48, agi: 48 },
    stats: { str: 68, vit: 60, end: 50, agi: 50 },
    totalXp: 1520,
    bossVictories: 7,
    equippedCount: 2,
    specialty: 'Tăng sức mạnh',
  },

  // Rank C (165..224): 210, 190, 170
  {
    id: 'bench_c1',
    displayName: 'Đỗ Minh Châu',
    baseStats: { str: 50, vit: 52, end: 48, agi: 48 },
    stats: { str: 54, vit: 55, end: 50, agi: 51 },
    totalXp: 1240,
    bossVictories: 5,
    equippedCount: 1,
    specialty: 'Toàn diện',
  },
  {
    id: 'bench_c2',
    displayName: 'David Park',
    baseStats: { str: 46, vit: 44, end: 46, agi: 44 },
    stats: { str: 50, vit: 46, end: 48, agi: 46 },
    totalXp: 980,
    bossVictories: 4,
    equippedCount: 1,
    specialty: 'Tăng sức bền',
  },
  {
    id: 'bench_c3',
    displayName: 'Bùi Gia Huy',
    baseStats: { str: 44, vit: 42, end: 38, agi: 38 },
    stats: { str: 48, vit: 44, end: 38, agi: 40 },
    totalXp: 760,
    bossVictories: 3,
    equippedCount: 1,
    specialty: 'Tăng cơ bắp',
  },

  // Rank D (110..164): 148, 122
  {
    id: 'bench_d1',
    displayName: 'Hoàng Khánh Linh',
    baseStats: { str: 34, vit: 36, end: 36, agi: 36 },
    stats: { str: 36, vit: 38, end: 36, agi: 38 },
    totalXp: 520,
    bossVictories: 2,
    equippedCount: 1,
    specialty: 'Giảm mỡ & siết cơ',
  },
  {
    id: 'bench_d2',
    displayName: 'Lý Tuấn Kiệt',
    baseStats: { str: 32, vit: 30, end: 30, agi: 30 },
    stats: { str: 32, vit: 30, end: 30, agi: 30 },
    totalXp: 340,
    bossVictories: 1,
    equippedCount: 0,
    specialty: 'Toàn diện',
  },

  // Rank E (< 110): 96, 76
  {
    id: 'bench_e1',
    displayName: 'Ngô Phương Anh',
    baseStats: { str: 24, vit: 24, end: 24, agi: 24 },
    stats: { str: 24, vit: 24, end: 24, agi: 24 },
    totalXp: 160,
    bossVictories: 0,
    equippedCount: 0,
    specialty: 'Giảm mỡ & siết cơ',
  },
  {
    id: 'bench_e2',
    displayName: 'Tạ Quang Minh',
    baseStats: { str: 20, vit: 20, end: 18, agi: 18 },
    stats: { str: 20, vit: 20, end: 18, agi: 18 },
    totalXp: 60,
    bossVictories: 0,
    equippedCount: 0,
    specialty: 'Tăng sức mạnh',
  },
];

export const BENCHMARK_HUNTERS: LeaderboardEntry[] = BENCHMARK_SEEDS.map(buildBenchmarkEntry);
