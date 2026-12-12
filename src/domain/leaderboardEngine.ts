import { TRAINING_GOALS } from './constants';
import {
  BENCHMARK_HUNTERS,
  CHEST_REWARD_SUMMARY,
  HUNTER_CARD_CODE_PREFIX,
  MAX_CLAIMED_CHESTS,
  MAX_LEADERBOARD_FRIENDS,
  MONTHLY_CHEST_REWARD_POOL,
  WEEKLY_CHEST_REWARD_POOL,
} from './leaderboardConstants';
import type {
  ChestEligibilityStatus,
  ChestPeriodKind,
  ClaimedChestRecord,
  CycleHalfSlot,
  CyclePeriodInfo,
  DecodeHunterCardResult,
  LeaderboardCycleSnapshot,
  LeaderboardEntry,
  LeaderboardMetricId,
  LeaderboardMutationOutcome,
  LeaderboardScope,
  LeaderboardState,
  LeaderboardSummary,
  PendingPowerUpdateInfo,
  PersonalBestRecord,
  RankedLeaderboardRow,
  SeasonalPeriodInfo,
} from './leaderboardTypes';
import type { LevelProgress } from './phase2Types';
import { EQUIPMENT_CATALOG_MAP } from './phase3Constants';
import { hashStringFNV1a, isKnownCatalogItemId, mulberry32Next } from './phase3Engine';
import type { EffectiveStatsBreakdown, Phase3State } from './phase3Types';
import { resolveRankTier } from './statsEngine';
import type { HunterRank, SavedHunterRecord } from './types';
import { calculateLevelProgress } from './workoutEngine';

const BASE64URL_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const BASE64URL_DECODE_TABLE: Record<string, number> = Object.fromEntries(
  BASE64URL_ALPHABET.split('').map((ch, idx) => [ch, idx]),
);

const MAX_CODE_LENGTH = 600;
const MIN_BASE_STAT = 10;
const MAX_BASE_STAT = 100;
const MAX_EFFECTIVE_STAT = 160;
const MAX_TOTAL_XP = 1_000_000;
const MAX_BOSS_VICTORIES = 10_000;
const MAX_EQUIPPED_COUNT = 3;

interface CompactHunterCardPayload {
  v: 1;
  n: string;
  s: [number, number, number, number];
  b: [number, number, number, number];
  x: number;
  w: number;
  e: number;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;

    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64URL_ALPHABET[(triple >>> 18) & 0x3f];
    out += BASE64URL_ALPHABET[(triple >>> 12) & 0x3f];
    if (hasB1) {
      out += BASE64URL_ALPHABET[(triple >>> 6) & 0x3f];
    }
    if (hasB2) {
      out += BASE64URL_ALPHABET[triple & 0x3f];
    }
  }
  return out;
}

function base64UrlToBytes(encoded: string): Uint8Array | null {
  if (!encoded || encoded.length % 4 === 1) {
    return null;
  }

  const values = new Array<number>(encoded.length);
  for (let i = 0; i < encoded.length; i += 1) {
    const ch = encoded[i];
    if (!Object.prototype.hasOwnProperty.call(BASE64URL_DECODE_TABLE, ch)) {
      return null;
    }
    values[i] = BASE64URL_DECODE_TABLE[ch];
  }

  const remainder = encoded.length % 4;
  // Reject non-canonical trailing padding bits
  if (remainder === 2 && (values[encoded.length - 1] & 0x0f) !== 0) {
    return null;
  }
  if (remainder === 3 && (values[encoded.length - 1] & 0x03) !== 0) {
    return null;
  }

  const byteLength = Math.floor((encoded.length * 3) / 4);
  const bytes = new Uint8Array(byteLength);
  let byteIdx = 0;

  for (let i = 0; i < values.length; i += 4) {
    const c0 = values[i];
    const c1 = values[i + 1];
    const hasC2 = i + 2 < values.length;
    const hasC3 = i + 3 < values.length;
    const c2 = hasC2 ? values[i + 2] : 0;
    const c3 = hasC3 ? values[i + 3] : 0;

    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    bytes[byteIdx] = (triple >>> 16) & 0xff;
    byteIdx += 1;
    if (hasC2 && byteIdx < byteLength) {
      bytes[byteIdx] = (triple >>> 8) & 0xff;
      byteIdx += 1;
    }
    if (hasC3 && byteIdx < byteLength) {
      bytes[byteIdx] = triple & 0xff;
      byteIdx += 1;
    }
  }

  return bytes;
}

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}

function normalizeDisplayName(raw: string): string {
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
}

export function buildFriendEntryId(displayName: string): string {
  const normalizedKey = normalizeDisplayName(displayName).toLowerCase();
  return `friend_${hashStringFNV1a(normalizedKey).toString(36)}`;
}

export function createEmptyLeaderboardState(): LeaderboardState {
  return {
    version: 1,
    friends: [],
    personalBest: null,
    currentSnapshot: null,
    previousSnapshot: null,
    claimedChests: [],
  };
}

export function getLeaderboardMetricValue(
  entry: LeaderboardEntry,
  metric: LeaderboardMetricId,
): number {
  switch (metric) {
    case 'effective_power':
      return entry.effectivePower;
    case 'base_power':
      return entry.basePower;
    case 'xp':
      return entry.totalXp;
    case 'boss_wins':
      return entry.bossVictories;
    case 'str':
      return entry.stats.str;
    case 'vit':
      return entry.stats.vit;
    case 'end':
      return entry.stats.end;
    case 'agi':
      return entry.stats.agi;
  }
}

export function buildSelfLeaderboardEntry(
  savedRecord: SavedHunterRecord | null,
  effectiveBreakdown: EffectiveStatsBreakdown,
  levelProgress: LevelProgress,
  phase3State: Phase3State,
): LeaderboardEntry {
  const trimmedName = savedRecord?.profile.displayName.trim() ?? '';
  const displayName = trimmedName.length > 0 ? trimmedName : 'Bạn (Chưa tạo hồ sơ)';

  const bossVictories = phase3State.bossHistory.reduce(
    (count, attempt) => (attempt.outcome === 'victory' ? count + 1 : count),
    0,
  );

  const specialty = savedRecord
    ? TRAINING_GOALS.find((g) => g.id === savedRecord.profile.goal)?.label
    : undefined;

  return {
    id: 'self',
    displayName,
    source: 'self',
    effectivePower: effectiveBreakdown.effective.powerScore,
    basePower: effectiveBreakdown.base.powerScore,
    rank: effectiveBreakdown.effective.rank,
    title: effectiveBreakdown.effective.title,
    level: levelProgress.level,
    totalXp: levelProgress.totalXp,
    bossVictories,
    equippedCount: effectiveBreakdown.equippedCount,
    stats: {
      str: effectiveBreakdown.effective.str,
      vit: effectiveBreakdown.effective.vit,
      end: effectiveBreakdown.effective.end,
      agi: effectiveBreakdown.effective.agi,
    },
    baseStats: {
      str: effectiveBreakdown.base.str,
      vit: effectiveBreakdown.base.vit,
      end: effectiveBreakdown.base.end,
      agi: effectiveBreakdown.base.agi,
    },
    ...(specialty ? { specialty } : {}),
  };
}

export function rankLeaderboardEntries(
  entries: LeaderboardEntry[],
  metric: LeaderboardMetricId,
  options?: {
    scope?: LeaderboardScope;
    rankFilter?: HunterRank | 'all';
  },
): RankedLeaderboardRow[] {
  const scope: LeaderboardScope = options?.scope ?? 'all';
  const rankFilter: HunterRank | 'all' = options?.rankFilter ?? 'all';

  // Deduplicate by id (preserve first)
  const deduped: LeaderboardEntry[] = [];
  const seenIds = new Set<string>();
  for (const entry of entries) {
    if (!seenIds.has(entry.id)) {
      seenIds.add(entry.id);
      deduped.push(entry);
    }
  }

  const selfEntry = deduped.find((entry) => entry.source === 'self') ?? null;
  const selfMetricValue = selfEntry ? getLeaderboardMetricValue(selfEntry, metric) : 0;

  const filtered = deduped.filter((entry) => {
    if (scope === 'benchmarks' && entry.source !== 'self' && entry.source !== 'benchmark') {
      return false;
    }
    if (scope === 'friends' && entry.source !== 'self' && entry.source !== 'friend') {
      return false;
    }
    if (rankFilter !== 'all' && entry.rank !== rankFilter) {
      return false;
    }
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    const metricDiff =
      getLeaderboardMetricValue(b, metric) - getLeaderboardMetricValue(a, metric);
    if (metricDiff !== 0) return metricDiff;

    const effDiff = b.effectivePower - a.effectivePower;
    if (effDiff !== 0) return effDiff;

    const xpDiff = b.totalXp - a.totalXp;
    if (xpDiff !== 0) return xpDiff;

    const bossDiff = b.bossVictories - a.bossVictories;
    if (bossDiff !== 0) return bossDiff;

    if (a.source === 'self' && b.source !== 'self') return -1;
    if (b.source === 'self' && a.source !== 'self') return 1;

    return a.id.localeCompare(b.id);
  });

  return sorted.map((entry, idx) => {
    const metricValue = getLeaderboardMetricValue(entry, metric);
    const isSelf = entry.source === 'self';
    return {
      entry,
      position: idx + 1,
      metricValue,
      isSelf,
      deltaFromSelf: isSelf ? 0 : metricValue - selfMetricValue,
    };
  });
}

export function computeLeaderboardSummary(rows: RankedLeaderboardRow[]): LeaderboardSummary {
  const totalCount = rows.length;
  const selfIndex = rows.findIndex((row) => row.isSelf);

  if (selfIndex === -1 || totalCount === 0) {
    return {
      selfRow: null,
      totalCount,
      percentileTop: null,
      nextRivalRow: null,
      gapToNextRival: 0,
      progressToNextRivalPct: 0,
    };
  }

  const selfRow = rows[selfIndex];

  if (totalCount <= 1) {
    return {
      selfRow,
      totalCount,
      percentileTop: null,
      nextRivalRow: null,
      gapToNextRival: 0,
      progressToNextRivalPct: 0,
    };
  }

  const percentileTop = Math.max(1, Math.round((selfRow.position / totalCount) * 100));
  const nextRivalRow = selfIndex > 0 ? rows[selfIndex - 1] : null;

  if (!nextRivalRow) {
    return {
      selfRow,
      totalCount,
      percentileTop,
      nextRivalRow: null,
      gapToNextRival: 0,
      progressToNextRivalPct: 100,
    };
  }

  const gapToNextRival = Math.max(0, nextRivalRow.metricValue - selfRow.metricValue);
  const progressToNextRivalPct =
    nextRivalRow.metricValue <= 0
      ? 100
      : Math.min(100, Math.max(0, Math.round((selfRow.metricValue / nextRivalRow.metricValue) * 100)));

  return {
    selfRow,
    totalCount,
    percentileTop,
    nextRivalRow,
    gapToNextRival,
    progressToNextRivalPct,
  };
}

export function encodeHunterCardCode(entry: LeaderboardEntry): string {
  const cleanedName = normalizeDisplayName(entry.displayName).slice(0, 40);
  const safeName = cleanedName.length >= 2 ? cleanedName : 'Chiến binh';

  const clampInt = (val: number, min: number, max: number) =>
    Math.min(Math.max(Math.round(Number.isFinite(val) ? val : min), min), max);

  const bStr = clampInt(entry.baseStats.str, MIN_BASE_STAT, MAX_BASE_STAT);
  const bVit = clampInt(entry.baseStats.vit, MIN_BASE_STAT, MAX_BASE_STAT);
  const bEnd = clampInt(entry.baseStats.end, MIN_BASE_STAT, MAX_BASE_STAT);
  const bAgi = clampInt(entry.baseStats.agi, MIN_BASE_STAT, MAX_BASE_STAT);

  const sStr = clampInt(entry.stats.str, bStr, MAX_EFFECTIVE_STAT);
  const sVit = clampInt(entry.stats.vit, bVit, MAX_EFFECTIVE_STAT);
  const sEnd = clampInt(entry.stats.end, bEnd, MAX_EFFECTIVE_STAT);
  const sAgi = clampInt(entry.stats.agi, bAgi, MAX_EFFECTIVE_STAT);

  const payload: CompactHunterCardPayload = {
    v: 1,
    n: safeName,
    s: [sStr, sVit, sEnd, sAgi],
    b: [bStr, bVit, bEnd, bAgi],
    x: clampInt(entry.totalXp, 0, MAX_TOTAL_XP),
    w: clampInt(entry.bossVictories, 0, MAX_BOSS_VICTORIES),
    e: clampInt(entry.equippedCount, 0, MAX_EQUIPPED_COUNT),
  };

  const json = JSON.stringify(payload);
  const utf8Bytes = new TextEncoder().encode(json);
  return `${HUNTER_CARD_CODE_PREFIX}${bytesToBase64Url(utf8Bytes)}`;
}

export function decodeHunterCardCode(
  rawCode: string,
  importedAt: string = new Date().toISOString(),
): DecodeHunterCardResult {
  const trimmed = rawCode.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Vui lòng nhập mã chiến lực của bạn bè (bắt đầu bằng WL1-).',
    };
  }

  if (!trimmed.startsWith(HUNTER_CARD_CODE_PREFIX)) {
    return {
      ok: false,
      error: 'Mã chiến lực không đúng định dạng (cần bắt đầu bằng WL1-).',
    };
  }

  if (trimmed.length > MAX_CODE_LENGTH) {
    return {
      ok: false,
      error: 'Mã chiến lực vượt quá độ dài cho phép.',
    };
  }

  const encodedPart = trimmed.slice(HUNTER_CARD_CODE_PREFIX.length);
  const bytes = base64UrlToBytes(encodedPart);
  if (!bytes || bytes.length === 0) {
    return {
      ok: false,
      error: 'Mã chiến lực bị hỏng hoặc chứa ký tự không hợp lệ.',
    };
  }

  let jsonText: string;
  try {
    jsonText = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return {
      ok: false,
      error: 'Không thể giải mã nội dung UTF-8 của mã chiến lực.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return {
      ok: false,
      error: 'Dữ liệu bên trong mã chiến lực không hợp lệ.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      error: 'Cấu trúc mã chiến lực không hợp lệ.',
    };
  }

  if (
    Object.prototype.hasOwnProperty.call(parsed, '__proto__') ||
    Object.prototype.hasOwnProperty.call(parsed, 'constructor') ||
    Object.prototype.hasOwnProperty.call(parsed, 'prototype')
  ) {
    return { ok: false, error: 'Cấu trúc mã chiến lực không hợp lệ.' };
  }

  const candidate = parsed as Partial<CompactHunterCardPayload>;
  if (candidate.v !== 1) {
    return {
      ok: false,
      error: 'Phiên bản mã chiến lực không được hỗ trợ.',
    };
  }

  if (typeof candidate.n !== 'string') {
    return {
      ok: false,
      error: 'Tên người chơi trong mã chiến lực không hợp lệ.',
    };
  }

  const displayName = normalizeDisplayName(candidate.n);
  if (displayName.length < 2 || displayName.length > 40) {
    return {
      ok: false,
      error: 'Tên người chơi trong mã phải dài từ 2 đến 40 ký tự.',
    };
  }

  if (!Array.isArray(candidate.b) || candidate.b.length !== 4) {
    return {
      ok: false,
      error: 'Thiếu dữ liệu 4 chỉ số gốc trong mã chiến lực.',
    };
  }

  if (!Array.isArray(candidate.s) || candidate.s.length !== 4) {
    return {
      ok: false,
      error: 'Thiếu dữ liệu 4 chỉ số hiệu lực trong mã chiến lực.',
    };
  }

  const baseArr = candidate.b;
  const effArr = candidate.s;

  for (let i = 0; i < 4; i += 1) {
    if (!isIntInRange(baseArr[i], MIN_BASE_STAT, MAX_BASE_STAT)) {
      return {
        ok: false,
        error: 'Chỉ số gốc trong mã nằm ngoài biên hợp lệ (10–100).',
      };
    }
    if (!isIntInRange(effArr[i], baseArr[i], MAX_EFFECTIVE_STAT)) {
      return {
        ok: false,
        error: 'Chỉ số hiệu lực trong mã nằm ngoài biên hợp lệ (từ chỉ số gốc đến 160).',
      };
    }
  }

  if (!isIntInRange(candidate.x, 0, MAX_TOTAL_XP)) {
    return {
      ok: false,
      error: 'Tổng XP trong mã không hợp lệ (0–1.000.000).',
    };
  }

  if (!isIntInRange(candidate.w, 0, MAX_BOSS_VICTORIES)) {
    return {
      ok: false,
      error: 'Số trận thắng Boss trong mã không hợp lệ (0–10.000).',
    };
  }

  if (!isIntInRange(candidate.e, 0, MAX_EQUIPPED_COUNT)) {
    return {
      ok: false,
      error: 'Số ô trang bị trong mã không hợp lệ (0–3).',
    };
  }

  const [bStr, bVit, bEnd, bAgi] = baseArr;
  const [str, vit, end, agi] = effArr;
  const totalXp = candidate.x === 0 ? 0 : candidate.x;
  const bossVictories = candidate.w === 0 ? 0 : candidate.w;
  const equippedCount = candidate.e === 0 ? 0 : candidate.e;

  const basePower = bStr + bVit + bEnd + bAgi;
  const effectivePower = str + vit + end + agi;
  const { rank, title } = resolveRankTier(effectivePower);
  const { level } = calculateLevelProgress(totalXp);

  const entry: LeaderboardEntry = {
    id: buildFriendEntryId(displayName),
    displayName,
    source: 'friend',
    effectivePower,
    basePower,
    rank,
    title,
    level,
    totalXp,
    bossVictories,
    equippedCount,
    stats: { str, vit, end, agi },
    baseStats: { str: bStr, vit: bVit, end: bEnd, agi: bAgi },
    importedAt,
  };

  return { ok: true, entry };
}

function sanitizeFriendEntry(entry: LeaderboardEntry): LeaderboardEntry | null {
  if (!entry || typeof entry !== 'object') return null;
  if (typeof entry.displayName !== 'string') return null;

  const displayName = normalizeDisplayName(entry.displayName);
  if (displayName.length < 2 || displayName.length > 40) {
    return null;
  }

  if (!entry.baseStats || !entry.stats) {
    return null;
  }

  const { str: bStr, vit: bVit, end: bEnd, agi: bAgi } = entry.baseStats;
  const { str, vit, end, agi } = entry.stats;

  if (
    !isIntInRange(bStr, MIN_BASE_STAT, MAX_BASE_STAT) ||
    !isIntInRange(bVit, MIN_BASE_STAT, MAX_BASE_STAT) ||
    !isIntInRange(bEnd, MIN_BASE_STAT, MAX_BASE_STAT) ||
    !isIntInRange(bAgi, MIN_BASE_STAT, MAX_BASE_STAT)
  ) {
    return null;
  }

  if (
    !isIntInRange(str, bStr, MAX_EFFECTIVE_STAT) ||
    !isIntInRange(vit, bVit, MAX_EFFECTIVE_STAT) ||
    !isIntInRange(end, bEnd, MAX_EFFECTIVE_STAT) ||
    !isIntInRange(agi, bAgi, MAX_EFFECTIVE_STAT)
  ) {
    return null;
  }

  if (
    !isIntInRange(entry.totalXp, 0, MAX_TOTAL_XP) ||
    !isIntInRange(entry.bossVictories, 0, MAX_BOSS_VICTORIES) ||
    !isIntInRange(entry.equippedCount, 0, MAX_EQUIPPED_COUNT)
  ) {
    return null;
  }

  const basePower = bStr + bVit + bEnd + bAgi;
  const effectivePower = str + vit + end + agi;
  const { rank, title } = resolveRankTier(effectivePower);
  const { level } = calculateLevelProgress(entry.totalXp);

  return {
    id: buildFriendEntryId(displayName),
    displayName,
    source: 'friend',
    effectivePower,
    basePower,
    rank,
    title,
    level,
    totalXp: entry.totalXp,
    bossVictories: entry.bossVictories,
    equippedCount: entry.equippedCount,
    stats: { str, vit, end, agi },
    baseStats: { str: bStr, vit: bVit, end: bEnd, agi: bAgi },
    ...(typeof entry.specialty === 'string' && entry.specialty.trim()
      ? { specialty: entry.specialty.trim().slice(0, 40) }
      : {}),
    ...(typeof entry.importedAt === 'string' && entry.importedAt.trim()
      ? { importedAt: entry.importedAt.trim() }
      : {}),
  };
}

function sanitizePersonalBest(record: PersonalBestRecord | null): PersonalBestRecord | null {
  if (!record || typeof record !== 'object') {
    return null;
  }

  if (
    !isIntInRange(record.highestEffectivePower, 0, MAX_EFFECTIVE_STAT * 4) ||
    !isIntInRange(record.highestBasePower, 0, MAX_BASE_STAT * 4)
  ) {
    return null;
  }

  const bestPositionAll =
    record.bestPositionAll === null
      ? null
      : isIntInRange(record.bestPositionAll, 1, 10_000)
        ? record.bestPositionAll
        : null;

  const updatedAt =
    typeof record.updatedAt === 'string' && record.updatedAt.trim().length > 0
      ? record.updatedAt.trim()
      : new Date().toISOString();

  return {
    highestEffectivePower: record.highestEffectivePower,
    highestBasePower: record.highestBasePower,
    bestPositionAll,
    updatedAt,
  };
}

function sanitizeSelfEntrySnapshot(entry: LeaderboardEntry): LeaderboardEntry | null {
  if (!entry || typeof entry !== 'object') return null;
  if (typeof entry.displayName !== 'string') return null;

  const displayName = normalizeDisplayName(entry.displayName);
  if (displayName.length < 2 || displayName.length > 40) {
    return null;
  }

  if (!entry.baseStats || !entry.stats) {
    return null;
  }

  const { str: bStr, vit: bVit, end: bEnd, agi: bAgi } = entry.baseStats;
  const { str, vit, end, agi } = entry.stats;

  if (
    !isIntInRange(bStr, MIN_BASE_STAT, MAX_BASE_STAT) ||
    !isIntInRange(bVit, MIN_BASE_STAT, MAX_BASE_STAT) ||
    !isIntInRange(bEnd, MIN_BASE_STAT, MAX_BASE_STAT) ||
    !isIntInRange(bAgi, MIN_BASE_STAT, MAX_BASE_STAT)
  ) {
    return null;
  }

  if (
    !isIntInRange(str, bStr, MAX_EFFECTIVE_STAT) ||
    !isIntInRange(vit, bVit, MAX_EFFECTIVE_STAT) ||
    !isIntInRange(end, bEnd, MAX_EFFECTIVE_STAT) ||
    !isIntInRange(agi, bAgi, MAX_EFFECTIVE_STAT)
  ) {
    return null;
  }

  if (
    !isIntInRange(entry.totalXp, 0, MAX_TOTAL_XP) ||
    !isIntInRange(entry.bossVictories, 0, MAX_BOSS_VICTORIES) ||
    !isIntInRange(entry.equippedCount, 0, MAX_EQUIPPED_COUNT)
  ) {
    return null;
  }

  const basePower = bStr + bVit + bEnd + bAgi;
  const effectivePower = str + vit + end + agi;
  const { rank, title } = resolveRankTier(effectivePower);
  const { level } = calculateLevelProgress(entry.totalXp);

  return {
    id: 'self',
    displayName,
    source: 'self',
    effectivePower,
    basePower,
    rank,
    title,
    level,
    totalXp: entry.totalXp,
    bossVictories: entry.bossVictories,
    equippedCount: entry.equippedCount,
    stats: { str, vit, end, agi },
    baseStats: { str: bStr, vit: bVit, end: bEnd, agi: bAgi },
    ...(typeof entry.specialty === 'string' && entry.specialty.trim()
      ? { specialty: entry.specialty.trim().slice(0, 40) }
      : {}),
  };
}

const CYCLE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})-(AM|PM)$/;

function sanitizeCycleSnapshot(
  raw: LeaderboardCycleSnapshot | null | undefined,
): LeaderboardCycleSnapshot | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  if (typeof raw.cycleKey !== 'string' || !CYCLE_KEY_PATTERN.test(raw.cycleKey.trim())) {
    return null;
  }
  if (typeof raw.capturedAt !== 'string' || raw.capturedAt.trim().length === 0) {
    return null;
  }
  if (
    !isIntInRange(raw.rankEffectiveAll, 1, 10_000) ||
    !isIntInRange(raw.rankStrAll, 1, 10_000)
  ) {
    return null;
  }
  const sanitizedSelf = sanitizeSelfEntrySnapshot(raw.selfEntry);
  if (!sanitizedSelf) {
    return null;
  }
  return {
    cycleKey: raw.cycleKey.trim(),
    capturedAt: raw.capturedAt.trim(),
    selfEntry: sanitizedSelf,
    rankEffectiveAll: raw.rankEffectiveAll,
    rankStrAll: raw.rankStrAll,
    ...(typeof raw.hasProfile === 'boolean' ? { hasProfile: raw.hasProfile } : {}),
  };
}

function sanitizeClaimedChests(
  raw: ClaimedChestRecord[] | undefined,
): ClaimedChestRecord[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const seen = new Set<string>();
  const result: ClaimedChestRecord[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const chestKey = typeof item.chestKey === 'string' ? item.chestKey.trim() : '';
    if (!chestKey || chestKey.length > 64 || seen.has(chestKey)) continue;
    if (item.kind !== 'weekly' && item.kind !== 'monthly') continue;

    const periodKey = typeof item.periodKey === 'string' ? item.periodKey.trim() : '';
    const periodLabel = typeof item.periodLabel === 'string' ? item.periodLabel.trim() : '';
    const claimedAt = typeof item.claimedAt === 'string' ? item.claimedAt.trim() : '';
    const qualifiedReason =
      typeof item.qualifiedReason === 'string' ? item.qualifiedReason.trim() : '';
    const badgeTitle = typeof item.badgeTitle === 'string' ? item.badgeTitle.trim() : '';

    if (!periodKey || !periodLabel || !claimedAt || !qualifiedReason || !badgeTitle) {
      continue;
    }

    const grantedItemIds = Array.isArray(item.grantedItemIds)
      ? item.grantedItemIds.filter((id): id is string => typeof id === 'string' && isKnownCatalogItemId(id))
      : [];
    if (grantedItemIds.length === 0) {
      continue;
    }

    const grantedItemNames = grantedItemIds.map((id) => EQUIPMENT_CATALOG_MAP[id].name);

    seen.add(chestKey);
    result.push({
      chestKey,
      kind: item.kind,
      periodKey: periodKey.slice(0, 32),
      periodLabel: periodLabel.slice(0, 64),
      claimedAt,
      qualifiedReason: qualifiedReason.slice(0, 120),
      grantedItemIds,
      grantedItemNames,
      badgeTitle: badgeTitle.slice(0, 80),
    });

    if (result.length >= MAX_CLAIMED_CHESTS) {
      break;
    }
  }

  return result;
}

export function reconcileLeaderboardState(state: LeaderboardState): LeaderboardState {
  const friendMap = new Map<string, LeaderboardEntry>();
  const rawFriends = Array.isArray(state.friends) ? state.friends : [];

  for (const item of rawFriends) {
    const sanitized = sanitizeFriendEntry(item);
    if (sanitized && !friendMap.has(sanitized.id)) {
      friendMap.set(sanitized.id, sanitized);
      if (friendMap.size >= MAX_LEADERBOARD_FRIENDS) {
        break;
      }
    }
  }

  return {
    version: 1,
    friends: Array.from(friendMap.values()),
    personalBest: sanitizePersonalBest(state.personalBest),
    currentSnapshot: sanitizeCycleSnapshot(state.currentSnapshot),
    previousSnapshot: sanitizeCycleSnapshot(state.previousSnapshot),
    claimedChests: sanitizeClaimedChests(state.claimedChests),
  };
}

export function upsertFriendInState(
  state: LeaderboardState,
  friendEntry: LeaderboardEntry,
): LeaderboardMutationOutcome {
  const sanitized = sanitizeFriendEntry(friendEntry);
  if (!sanitized) {
    return {
      status: 'rejected',
      state,
      message: 'Thông tin chiến binh không hợp lệ.',
    };
  }

  const existingIndex = state.friends.findIndex((item) => item.id === sanitized.id);
  if (existingIndex !== -1) {
    const nextFriends = state.friends.map((item, idx) =>
      idx === existingIndex ? sanitized : item,
    );
    const nextState = reconcileLeaderboardState({
      ...state,
      friends: nextFriends,
    });
    return {
      status: 'ok',
      state: nextState,
      entry: sanitized,
      message: `Đã cập nhật chỉ số mới nhất của "${sanitized.displayName}" trên bảng xếp hạng.`,
    };
  }

  if (state.friends.length >= MAX_LEADERBOARD_FRIENDS) {
    return {
      status: 'rejected',
      state,
      message: `Danh sách bạn bè đã đạt tối đa ${MAX_LEADERBOARD_FRIENDS} người. Hãy xóa bớt trước khi thêm mới.`,
    };
  }

  const nextState = reconcileLeaderboardState({
    ...state,
    friends: [sanitized, ...state.friends],
  });

  return {
    status: 'ok',
    state: nextState,
    entry: sanitized,
    message: `Đã thêm "${sanitized.displayName}" vào bảng xếp hạng bạn bè.`,
  };
}

export function removeFriendInState(
  state: LeaderboardState,
  friendId: string,
): LeaderboardMutationOutcome {
  const trimmedId = friendId.trim();
  const existing = state.friends.find((item) => item.id === trimmedId);
  if (!existing) {
    return {
      status: 'rejected',
      state,
      message: 'Không tìm thấy người bạn này trong danh sách xếp hạng.',
    };
  }

  const nextState = reconcileLeaderboardState({
    ...state,
    friends: state.friends.filter((item) => item.id !== trimmedId),
  });

  return {
    status: 'ok',
    state: nextState,
    entry: existing,
    message: `Đã xóa "${existing.displayName}" khỏi bảng xếp hạng bạn bè.`,
  };
}

export function computeUpdatedPersonalBest(
  current: PersonalBestRecord | null,
  selfEntry: LeaderboardEntry,
  positionAll: number | null,
  hasProfile: boolean,
  nowIso: string = new Date().toISOString(),
): PersonalBestRecord | null {
  if (!hasProfile && selfEntry.effectivePower <= 40) {
    return current;
  }

  const validPosition =
    typeof positionAll === 'number' && Number.isInteger(positionAll) && positionAll >= 1
      ? positionAll
      : null;

  if (!current) {
    return {
      highestEffectivePower: selfEntry.effectivePower,
      highestBasePower: selfEntry.basePower,
      bestPositionAll: validPosition,
      updatedAt: nowIso,
    };
  }

  const highestEffectivePower = Math.max(
    current.highestEffectivePower,
    selfEntry.effectivePower,
  );
  const highestBasePower = Math.max(current.highestBasePower, selfEntry.basePower);
  const bestPositionAll =
    validPosition === null
      ? current.bestPositionAll
      : current.bestPositionAll === null
        ? validPosition
        : Math.min(current.bestPositionAll, validPosition);

  const improved =
    highestEffectivePower !== current.highestEffectivePower ||
    highestBasePower !== current.highestBasePower ||
    bestPositionAll !== current.bestPositionAll;

  if (!improved) {
    return current;
  }

  return {
    highestEffectivePower,
    highestBasePower,
    bestPositionAll,
    updatedAt: nowIso,
  };
}

// ── 12-Hour Power Cycle Helpers ─────────────────────────────────────────────

const STAT_KEYS = ['str', 'vit', 'end', 'agi'] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getRankPowerBounds(rank: HunterRank): { min: number; max: number } {
  switch (rank) {
    case 'S':
      return { min: 340, max: MAX_EFFECTIVE_STAT * 4 };
    case 'A':
      return { min: 285, max: 339 };
    case 'B':
      return { min: 225, max: 284 };
    case 'C':
      return { min: 165, max: 224 };
    case 'D':
      return { min: 110, max: 164 };
    case 'E':
      return { min: MIN_BASE_STAT * 4, max: 109 };
  }
}

/**
 * Returns local 12-hour cycle metadata (00:00–11:59 = AM, 12:00–23:59 = PM).
 */
export function getLeaderboardCycleInfo(now: Date = new Date()): CyclePeriodInfo {
  const year = now.getFullYear();
  const monthIndex = now.getMonth();
  const day = now.getDate();
  const hour = now.getHours();

  const isPm = hour >= 12;
  const slot: CycleHalfSlot = isPm ? 'PM' : 'AM';
  const slotLabel = isPm ? '12:00' : '00:00';
  const mm = pad2(monthIndex + 1);
  const dd = pad2(day);

  const cycleKey = `${year}-${mm}-${dd}-${slot}`;
  const dateLabel = `${dd}/${mm}/${year}`;

  const cycleStartDate = new Date(year, monthIndex, day, isPm ? 12 : 0, 0, 0, 0);
  const nextRefreshDate = isPm
    ? new Date(year, monthIndex, day + 1, 0, 0, 0, 0)
    : new Date(year, monthIndex, day, 12, 0, 0, 0);

  const cycleStartMs = cycleStartDate.getTime();
  const nextRefreshMs = nextRefreshDate.getTime();
  const msUntilNextRefresh = Math.max(0, nextRefreshMs - now.getTime());

  return {
    cycleKey,
    slot,
    slotLabel,
    dateLabel,
    cycleStartMs,
    nextRefreshMs,
    msUntilNextRefresh,
  };
}

/**
 * Returns the immediately preceding 12-hour cycle key.
 * Example: '2026-12-11-PM' -> '2026-12-11-AM', '2026-12-11-AM' -> '2026-12-10-PM'.
 */
export function getPreviousCycleKey(cycleKey: string): string {
  const match = CYCLE_KEY_PATTERN.exec(cycleKey.trim());
  if (!match) {
    return `${cycleKey}-prev`;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const slot = match[4] as CycleHalfSlot;

  if (slot === 'PM') {
    return `${year}-${pad2(month)}-${pad2(day)}-AM`;
  }

  const prevDay = new Date(year, month - 1, day - 1, 0, 0, 0, 0);
  return `${prevDay.getFullYear()}-${pad2(prevDay.getMonth() + 1)}-${pad2(prevDay.getDate())}-PM`;
}

/**
 * Formats remaining duration cleanly as `HH:MM:SS` (< 24h) or `Xd HH:MM` (>= 24h).
 */
export function formatCountdown(ms: number): string {
  const safeMs = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  const totalSeconds = Math.ceil(safeMs / 1000);

  if (totalSeconds >= 86_400) {
    const days = Math.floor(totalSeconds / 86_400);
    const hours = Math.floor((totalSeconds % 86_400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    return `${days}d ${pad2(hours)}:${pad2(minutes)}`;
  }

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
}

function buildCycleBenchmarksRaw(cycleKey: string): LeaderboardEntry[] {
  return BENCHMARK_HUNTERS.map((hunter) => {
    const seed = hashStringFNV1a(`WL_CYCLE_BENCH::${cycleKey}::${hunter.id}`);
    const r1 = mulberry32Next(seed);
    const r2 = mulberry32Next(r1.nextSeed);
    const r3 = mulberry32Next(r2.nextSeed);
    const r4 = mulberry32Next(r3.nextSeed);
    const r5 = mulberry32Next(r4.nextSeed);

    const numStats = r1.value < 0.45 ? 1 : 2;
    const primaryIdx = Math.floor(r2.value * 4) % 4;
    const secondaryOffset = 1 + (Math.floor(r3.value * 3) % 3);
    const secondaryIdx = (primaryIdx + secondaryOffset) % 4;

    const delta1 = Math.floor(r4.value * 8) - 3; // -3..+4
    const delta2 = Math.floor(r5.value * 6) - 2; // -2..+3

    const nextBase = { ...hunter.baseStats };
    const nextStats = { ...hunter.stats };
    const bounds = getRankPowerBounds(hunter.rank);
    let runningEffPower = hunter.effectivePower;

    const adjustments: { key: (typeof STAT_KEYS)[number]; rawDelta: number }[] = [
      { key: STAT_KEYS[primaryIdx], rawDelta: delta1 },
    ];
    if (numStats === 2) {
      adjustments.push({ key: STAT_KEYS[secondaryIdx], rawDelta: delta2 });
    }

    for (const { key, rawDelta } of adjustments) {
      if (rawDelta === 0) continue;
      const minDeltaBase = MIN_BASE_STAT - nextBase[key];
      const maxDeltaBase = MAX_BASE_STAT - nextBase[key];
      const maxDeltaEff = MAX_EFFECTIVE_STAT - nextStats[key];
      const minDeltaTier = bounds.min - runningEffPower;
      const maxDeltaTier = bounds.max - runningEffPower;

      const minAllowed = Math.max(minDeltaBase, minDeltaTier);
      const maxAllowed = Math.min(maxDeltaBase, maxDeltaEff, maxDeltaTier);
      if (minAllowed > maxAllowed) continue;

      const clampedDelta = Math.max(minAllowed, Math.min(maxAllowed, rawDelta));
      nextBase[key] += clampedDelta;
      nextStats[key] += clampedDelta;
      runningEffPower += clampedDelta;
    }

    const basePower = nextBase.str + nextBase.vit + nextBase.end + nextBase.agi;
    const effectivePower = nextStats.str + nextStats.vit + nextStats.end + nextStats.agi;
    const { rank, title } = resolveRankTier(effectivePower);

    return {
      ...hunter,
      baseStats: nextBase,
      stats: nextStats,
      basePower,
      effectivePower,
      rank,
      title,
    };
  });
}

/**
 * Generates deterministic 12-hour cycle fluctuations for the 16 benchmark hunters,
 * preserving rank tiers, stat bounds, and mathematical consistency, with cyclePowerDelta
 * compared against the immediately preceding 12-hour cycle.
 */
export function getCycleBenchmarkHunters(cycleKey: string): LeaderboardEntry[] {
  const currentList = buildCycleBenchmarksRaw(cycleKey);
  const previousList = buildCycleBenchmarksRaw(getPreviousCycleKey(cycleKey));
  const prevPowerMap = new Map(previousList.map((item) => [item.id, item.effectivePower]));

  return currentList.map((entry) => ({
    ...entry,
    cyclePowerDelta: entry.effectivePower - (prevPowerMap.get(entry.id) ?? entry.effectivePower),
  }));
}

export function snapshotHadNoProfile(snapshot: LeaderboardCycleSnapshot): boolean {
  if (typeof snapshot.hasProfile === 'boolean') {
    return !snapshot.hasProfile;
  }
  return snapshot.selfEntry.displayName === 'Bạn (Chưa tạo hồ sơ)';
}

export function hasSelfEntryDiverged(
  liveSelf: LeaderboardEntry,
  snapshotSelf: LeaderboardEntry,
): boolean {
  return (
    liveSelf.effectivePower !== snapshotSelf.effectivePower ||
    liveSelf.basePower !== snapshotSelf.basePower ||
    liveSelf.totalXp !== snapshotSelf.totalXp ||
    liveSelf.bossVictories !== snapshotSelf.bossVictories ||
    liveSelf.displayName !== snapshotSelf.displayName ||
    liveSelf.stats.str !== snapshotSelf.stats.str ||
    liveSelf.stats.vit !== snapshotSelf.stats.vit ||
    liveSelf.stats.end !== snapshotSelf.stats.end ||
    liveSelf.stats.agi !== snapshotSelf.stats.agi ||
    liveSelf.baseStats.str !== snapshotSelf.baseStats.str ||
    liveSelf.baseStats.vit !== snapshotSelf.baseStats.vit ||
    liveSelf.baseStats.end !== snapshotSelf.baseStats.end ||
    liveSelf.baseStats.agi !== snapshotSelf.baseStats.agi
  );
}

export function shouldAutoRefreshSnapshot(
  currentSnapshot: LeaderboardCycleSnapshot | null,
  currentCycleKey: string,
  hasProfile: boolean,
): boolean {
  if (!currentSnapshot) {
    return true;
  }
  if (currentSnapshot.cycleKey !== currentCycleKey) {
    return true;
  }
  const snapshotHasProfile = !snapshotHadNoProfile(currentSnapshot);
  if (snapshotHasProfile !== hasProfile) {
    return true;
  }
  return false;
}

export function buildLeaderboardCycleSnapshot(
  selfEntry: LeaderboardEntry,
  cycleBenchmarks: LeaderboardEntry[],
  friends: LeaderboardEntry[],
  cycleKey: string,
  capturedAt: string = new Date().toISOString(),
  hasProfile?: boolean,
): LeaderboardCycleSnapshot {
  const entries = [selfEntry, ...cycleBenchmarks, ...friends];
  const effRows = rankLeaderboardEntries(entries, 'effective_power', {
    scope: 'all',
    rankFilter: 'all',
  });
  const strRows = rankLeaderboardEntries(entries, 'str', {
    scope: 'all',
    rankFilter: 'all',
  });

  const rankEffectiveAll = effRows.find((r) => r.isSelf)?.position ?? entries.length;
  const rankStrAll = strRows.find((r) => r.isSelf)?.position ?? entries.length;

  return {
    cycleKey,
    capturedAt,
    selfEntry: {
      ...selfEntry,
      stats: { ...selfEntry.stats },
      baseStats: { ...selfEntry.baseStats },
    },
    rankEffectiveAll,
    rankStrAll,
    ...(typeof hasProfile === 'boolean' ? { hasProfile } : {}),
  };
}

export function getPendingPowerUpdate(
  liveSelfEntry: LeaderboardEntry,
  currentSnapshot: LeaderboardCycleSnapshot | null,
  currentCycleKey: string,
): PendingPowerUpdateInfo {
  if (!currentSnapshot || currentSnapshot.cycleKey !== currentCycleKey) {
    return {
      hasPendingPowerUpdate: false,
      pendingPowerDelta: 0,
    };
  }

  const diverged = hasSelfEntryDiverged(liveSelfEntry, currentSnapshot.selfEntry);
  return {
    hasPendingPowerUpdate: diverged,
    pendingPowerDelta: liveSelfEntry.effectivePower - currentSnapshot.selfEntry.effectivePower,
  };
}

// ── Weekly / Monthly Periods & Top 1 Reward Chests ──────────────────────────

/**
 * Returns local ISO week period metadata (Monday 00:00 -> Sunday 23:59:59.999).
 */
export function getWeeklyPeriodInfo(now: Date = new Date()): SeasonalPeriodInfo {
  const dayOfWeekMon0 = (now.getDay() + 6) % 7;
  const weekStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - dayOfWeekMon0,
    0,
    0,
    0,
    0,
  );
  const weekEndDisplay = new Date(
    weekStart.getFullYear(),
    weekStart.getMonth(),
    weekStart.getDate() + 6,
    0,
    0,
    0,
    0,
  );
  const nextWeekStart = new Date(
    weekStart.getFullYear(),
    weekStart.getMonth(),
    weekStart.getDate() + 7,
    0,
    0,
    0,
    0,
  );

  // Thursday determines the ISO week-year
  const thursday = new Date(
    weekStart.getFullYear(),
    weekStart.getMonth(),
    weekStart.getDate() + 3,
    0,
    0,
    0,
    0,
  );
  const isoYear = thursday.getFullYear();

  // ISO Week 1 always contains January 4 of isoYear
  const jan4 = new Date(isoYear, 0, 4, 0, 0, 0, 0);
  const jan4Mon0 = (jan4.getDay() + 6) % 7;
  const week1Monday = new Date(isoYear, 0, 4 - jan4Mon0, 0, 0, 0, 0);

  // Use UTC midnight delta to avoid DST 23h/25h drift
  const weekStartUtc = Date.UTC(
    weekStart.getFullYear(),
    weekStart.getMonth(),
    weekStart.getDate(),
  );
  const week1MondayUtc = Date.UTC(
    week1Monday.getFullYear(),
    week1Monday.getMonth(),
    week1Monday.getDate(),
  );
  const weekNumber = Math.round((weekStartUtc - week1MondayUtc) / (7 * 86_400_000)) + 1;

  const periodKey = `${isoYear}-W${pad2(weekNumber)}`;
  const startStr = `${pad2(weekStart.getDate())}/${pad2(weekStart.getMonth() + 1)}`;
  const endStr = `${pad2(weekEndDisplay.getDate())}/${pad2(weekEndDisplay.getMonth() + 1)}`;
  const label = `Tuần ${weekNumber} (${startStr} – ${endStr})`;
  const msRemaining = Math.max(0, nextWeekStart.getTime() - now.getTime());

  return {
    kind: 'weekly',
    periodKey,
    label,
    msRemaining,
  };
}

/**
 * Returns local calendar month period metadata (Day 1 00:00 -> Last day 23:59:59.999).
 */
export function getMonthlyPeriodInfo(now: Date = new Date()): SeasonalPeriodInfo {
  const year = now.getFullYear();
  const monthIndex = now.getMonth();
  const mm = pad2(monthIndex + 1);
  const nextMonthStart = new Date(year, monthIndex + 1, 1, 0, 0, 0, 0);

  return {
    kind: 'monthly',
    periodKey: `${year}-${mm}`,
    label: `Tháng ${mm}/${year}`,
    msRemaining: Math.max(0, nextMonthStart.getTime() - now.getTime()),
  };
}

export function buildChestKey(kind: ChestPeriodKind, periodKey: string): string {
  return `${kind}:${periodKey}`;
}

export function buildChestBadgeTitle(
  kind: ChestPeriodKind,
  periodInfo: SeasonalPeriodInfo,
): string {
  if (kind === 'weekly') {
    const weekMatch = /-W(\d{2})$/.exec(periodInfo.periodKey);
    const weekNum = weekMatch ? Number(weekMatch[1]) : periodInfo.periodKey;
    return `Quán Quân Tuần ${weekNum}`;
  }
  const monthText = periodInfo.label.replace(/^Tháng\s+/i, '');
  return `Đế Vương Tháng ${monthText}`;
}

/**
 * Deterministically picks guaranteed reward catalog item IDs for Weekly (1 rare/epic)
 * or Monthly (2 distinct epic items) Top 1 chests.
 */
export function pickChestRewardItemIds(
  kind: ChestPeriodKind,
  chestKey: string,
  activeRngSeed: string = '',
): string[] {
  const seedBase = `${activeRngSeed.trim() || 'WL_CHEST_DEFAULT'}::${kind}::${chestKey}`;
  const firstHash = hashStringFNV1a(seedBase);
  const r1 = mulberry32Next(firstHash);

  if (kind === 'weekly') {
    const idx = Math.floor(Math.min(Math.max(r1.value, 0), 0.999999) * WEEKLY_CHEST_REWARD_POOL.length);
    return [WEEKLY_CHEST_REWARD_POOL[idx]];
  }

  // Monthly: 2 distinct epic items
  const idx1 = Math.floor(Math.min(Math.max(r1.value, 0), 0.999999) * MONTHLY_CHEST_REWARD_POOL.length);
  const remaining = MONTHLY_CHEST_REWARD_POOL.filter((_, i) => i !== idx1);
  const r2 = mulberry32Next(r1.nextSeed);
  const idx2 = Math.floor(Math.min(Math.max(r2.value, 0), 0.999999) * remaining.length);
  return [MONTHLY_CHEST_REWARD_POOL[idx1], remaining[idx2]];
}

export function evaluateTop1ChestEligibility(params: {
  kind: ChestPeriodKind;
  periodInfo: SeasonalPeriodInfo;
  publishedSelf: LeaderboardEntry;
  cycleBenchmarks: LeaderboardEntry[];
  friends: LeaderboardEntry[];
  hasProfile: boolean;
  claimedChests: ClaimedChestRecord[];
}): ChestEligibilityStatus {
  const {
    kind,
    periodInfo,
    publishedSelf,
    cycleBenchmarks,
    friends,
    hasProfile,
    claimedChests,
  } = params;

  const chestKey = buildChestKey(kind, periodInfo.periodKey);
  const claimedRecord = claimedChests.find((record) => record.chestKey === chestKey) ?? null;

  const allEntries = [publishedSelf, ...cycleBenchmarks, ...friends];
  const allEffRows = rankLeaderboardEntries(allEntries, 'effective_power', {
    scope: 'all',
    rankFilter: 'all',
  });
  const allStrRows = rankLeaderboardEntries(allEntries, 'str', {
    scope: 'all',
    rankFilter: 'all',
  });

  const isTop1AllEff = allEffRows.length >= 2 && allEffRows[0].isSelf;
  const isTop1AllStr = allStrRows.length >= 2 && allStrRows[0].isSelf;

  const gapEffectivePower = isTop1AllEff
    ? 0
    : allEffRows.length > 0
      ? Math.max(1, allEffRows[0].metricValue - publishedSelf.effectivePower)
      : 0;
  const gapStr = isTop1AllStr
    ? 0
    : allStrRows.length > 0
      ? Math.max(1, allStrRows[0].metricValue - publishedSelf.stats.str)
      : 0;

  let isTop1FriendsEff = false;
  let isTop1FriendsStr = false;
  if (friends.length >= 1) {
    const friendsEntries = [publishedSelf, ...friends];
    const friendsEffRows = rankLeaderboardEntries(friendsEntries, 'effective_power', {
      scope: 'friends',
      rankFilter: 'all',
    });
    const friendsStrRows = rankLeaderboardEntries(friendsEntries, 'str', {
      scope: 'friends',
      rankFilter: 'all',
    });
    isTop1FriendsEff = friendsEffRows.length >= 2 && friendsEffRows[0].isSelf;
    isTop1FriendsStr = friendsStrRows.length >= 2 && friendsStrRows[0].isSelf;
  }

  let liveReason: string | null = null;
  if (hasProfile) {
    if (isTop1AllEff) {
      liveReason = 'Top 1 Lực chiến (Toàn bảng)';
    } else if (isTop1AllStr) {
      liveReason = 'Top 1 Sức mạnh STR (Toàn bảng)';
    } else if (isTop1FriendsEff) {
      liveReason = 'Top 1 Lực chiến (Nhóm Bạn bè)';
    } else if (isTop1FriendsStr) {
      liveReason = 'Top 1 Sức mạnh STR (Nhóm Bạn bè)';
    }
  }

  const isEligible = Boolean(hasProfile && !claimedRecord && liveReason !== null);
  const qualifiedReason = claimedRecord ? claimedRecord.qualifiedReason : liveReason;

  return {
    kind,
    chestKey,
    periodInfo,
    claimedRecord,
    isEligible,
    qualifiedReason,
    gapEffectivePower,
    gapStr,
    rewardSummary: CHEST_REWARD_SUMMARY[kind],
  };
}
