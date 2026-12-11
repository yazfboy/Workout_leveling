import { TRAINING_GOALS } from './constants';
import {
  HUNTER_CARD_CODE_PREFIX,
  MAX_LEADERBOARD_FRIENDS,
} from './leaderboardConstants';
import type {
  DecodeHunterCardResult,
  LeaderboardEntry,
  LeaderboardMetricId,
  LeaderboardMutationOutcome,
  LeaderboardScope,
  LeaderboardState,
  LeaderboardSummary,
  PersonalBestRecord,
  RankedLeaderboardRow,
} from './leaderboardTypes';
import type { LevelProgress } from './phase2Types';
import { hashStringFNV1a } from './phase3Engine';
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
