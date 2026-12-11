import { describe, expect, it } from 'vitest';
import {
  BENCHMARK_HUNTERS,
  LEADERBOARD_METRICS,
  MAX_LEADERBOARD_FRIENDS,
} from '../leaderboardConstants';
import {
  buildFriendEntryId,
  buildSelfLeaderboardEntry,
  computeLeaderboardSummary,
  computeUpdatedPersonalBest,
  decodeHunterCardCode,
  encodeHunterCardCode,
  getLeaderboardMetricValue,
  rankLeaderboardEntries,
} from '../leaderboardEngine';
import type { LeaderboardEntry, LeaderboardMetricId } from '../leaderboardTypes';
import {
  calculateEffectiveStats,
  createEmptyPhase3State,
  equipItemInState,
  recordBossAttemptInState,
} from '../phase3Engine';
import { resolveRankTier } from '../statsEngine';
import { calculateLevelProgress, createEmptyPhase2State } from '../workoutEngine';
import {
  importFriendCodeInStorage,
  LEADERBOARD_STORAGE_KEY,
  loadLeaderboardState,
  removeFriendInStorage,
  syncPersonalBestInStorage,
} from '../../storage/leaderboardStorage';
import { loadPhase2State, PHASE2_STORAGE_KEY, savePhase2State } from '../../storage/phase2Storage';
import { loadPhase3State, PHASE3_STORAGE_KEY, savePhase3State } from '../../storage/phase3Storage';
import { loadPhase4State, PHASE4_STORAGE_KEY } from '../../storage/phase4Storage';
import {
  createHunterRecord,
  loadHunterRecord,
  saveHunterRecord,
  STORAGE_KEY as PHASE1_STORAGE_KEY,
  type StorageLike,
} from '../../storage/profileStorage';

function createMemoryStorage(initial?: Record<string, string>): StorageLike & {
  setItemCalls: number;
} {
  const store = new Map<string, string>(Object.entries(initial ?? {}));
  const storage = {
    setItemCalls: 0,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      storage.setItemCalls += 1;
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
  return storage;
}

function createFailingWriteStorage(initial?: Record<string, string>): StorageLike {
  const store = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: () => {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError');
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

function makeCustomEntry(overrides: Partial<LeaderboardEntry> = {}): LeaderboardEntry {
  const baseStats = overrides.baseStats ?? { str: 50, vit: 50, end: 50, agi: 50 };
  const stats = overrides.stats ?? { ...baseStats };
  const basePower = baseStats.str + baseStats.vit + baseStats.end + baseStats.agi;
  const effectivePower = stats.str + stats.vit + stats.end + stats.agi;
  const { rank, title } = resolveRankTier(effectivePower);
  const totalXp = overrides.totalXp ?? 400;
  const { level } = calculateLevelProgress(totalXp);

  return {
    id: overrides.id ?? 'custom_1',
    displayName: overrides.displayName ?? 'Chiến Binh Mẫu',
    source: overrides.source ?? 'friend',
    effectivePower,
    basePower,
    rank,
    title,
    level,
    totalXp,
    bossVictories: overrides.bossVictories ?? 2,
    equippedCount: overrides.equippedCount ?? 0,
    stats,
    baseStats,
    specialty: overrides.specialty,
    importedAt: overrides.importedAt,
  };
}

describe('Combat Power Leaderboard Domain & Storage', () => {
  it('1. All 16 BENCHMARK_HUNTERS are mathematically consistent across all 6 rank tiers (S..E)', () => {
    expect(BENCHMARK_HUNTERS).toHaveLength(16);
    expect(LEADERBOARD_METRICS).toHaveLength(8);

    const expectedPowers = [
      418, 378, 346, 326, 304, 288, 268, 246, 228, 210, 190, 170, 148, 122, 96, 76,
    ];
    expect(BENCHMARK_HUNTERS.map((h) => h.effectivePower)).toEqual(expectedPowers);

    const rankCounts: Record<string, number> = { S: 0, A: 0, B: 0, C: 0, D: 0, E: 0 };
    const seenIds = new Set<string>();
    const forbiddenNames = /sung\s*jin|cha\s*hae|choi\s*jong|go\s*gun|thomas\s*andre|igris|beru/i;

    for (const hunter of BENCHMARK_HUNTERS) {
      expect(seenIds.has(hunter.id)).toBe(false);
      seenIds.add(hunter.id);
      expect(hunter.source).toBe('benchmark');
      expect(forbiddenNames.test(hunter.displayName)).toBe(false);

      const sumBase =
        hunter.baseStats.str +
        hunter.baseStats.vit +
        hunter.baseStats.end +
        hunter.baseStats.agi;
      const sumEff = hunter.stats.str + hunter.stats.vit + hunter.stats.end + hunter.stats.agi;

      expect(hunter.basePower).toBe(sumBase);
      expect(hunter.effectivePower).toBe(sumEff);

      for (const key of ['str', 'vit', 'end', 'agi'] as const) {
        expect(Number.isInteger(hunter.baseStats[key])).toBe(true);
        expect(hunter.baseStats[key]).toBeGreaterThanOrEqual(10);
        expect(hunter.baseStats[key]).toBeLessThanOrEqual(100);
        expect(Number.isInteger(hunter.stats[key])).toBe(true);
        expect(hunter.stats[key]).toBeGreaterThanOrEqual(hunter.baseStats[key]);
      }

      const resolved = resolveRankTier(hunter.effectivePower);
      expect(hunter.rank).toBe(resolved.rank);
      expect(hunter.title).toBe(resolved.title);
      expect(hunter.level).toBe(1 + Math.floor(hunter.totalXp / 200));

      rankCounts[hunter.rank] += 1;
    }

    expect(rankCounts).toEqual({ S: 3, A: 3, B: 3, C: 3, D: 2, E: 2 });
  });

  it('2. Ranks entries accurately across all 8 metrics with correct descending order and deltaFromSelf', () => {
    const selfEntry = makeCustomEntry({
      id: 'self',
      source: 'self',
      displayName: 'Minh Khôi',
      baseStats: { str: 60, vit: 55, end: 50, agi: 65 },
      stats: { str: 70, vit: 60, end: 55, agi: 75 },
      totalXp: 1600,
      bossVictories: 6,
      equippedCount: 2,
    });

    const entries = [selfEntry, ...BENCHMARK_HUNTERS];
    const allMetrics: LeaderboardMetricId[] = [
      'effective_power',
      'base_power',
      'xp',
      'boss_wins',
      'str',
      'vit',
      'end',
      'agi',
    ];

    for (const metric of allMetrics) {
      const rows = rankLeaderboardEntries(entries, metric, { scope: 'all', rankFilter: 'all' });
      expect(rows).toHaveLength(17);

      const selfMetric = getLeaderboardMetricValue(selfEntry, metric);
      for (let i = 0; i < rows.length; i += 1) {
        expect(rows[i].position).toBe(i + 1);
        expect(rows[i].metricValue).toBe(getLeaderboardMetricValue(rows[i].entry, metric));
        expect(rows[i].deltaFromSelf).toBe(rows[i].isSelf ? 0 : rows[i].metricValue - selfMetric);
        if (i > 0) {
          expect(rows[i - 1].metricValue).toBeGreaterThanOrEqual(rows[i].metricValue);
        }
      }
    }
  });

  it('3. Applies deterministic tie-breakers: metric -> effectivePower -> totalXp -> bossVictories -> self -> id', () => {
    // All share STR = 70
    const benchHigherEff = makeCustomEntry({
      id: 'bench_high_eff',
      source: 'benchmark',
      stats: { str: 70, vit: 60, end: 60, agi: 60 }, // eff 250
      totalXp: 200,
      bossVictories: 1,
    });
    const benchHigherXp = makeCustomEntry({
      id: 'bench_high_xp',
      source: 'benchmark',
      stats: { str: 70, vit: 50, end: 50, agi: 50 }, // eff 220
      totalXp: 1200,
      bossVictories: 1,
    });
    const benchHigherBoss = makeCustomEntry({
      id: 'bench_high_boss',
      source: 'benchmark',
      stats: { str: 70, vit: 50, end: 50, agi: 50 }, // eff 220
      totalXp: 800,
      bossVictories: 5,
    });
    const selfExactTie = makeCustomEntry({
      id: 'self',
      source: 'self',
      stats: { str: 70, vit: 50, end: 50, agi: 50 }, // eff 220
      totalXp: 800,
      bossVictories: 3,
    });
    const friendExactTieA = makeCustomEntry({
      id: 'friend_alpha',
      source: 'friend',
      stats: { str: 70, vit: 50, end: 50, agi: 50 }, // eff 220
      totalXp: 800,
      bossVictories: 3,
    });
    const friendExactTieB = makeCustomEntry({
      id: 'friend_beta',
      source: 'friend',
      stats: { str: 70, vit: 50, end: 50, agi: 50 }, // eff 220
      totalXp: 800,
      bossVictories: 3,
    });

    const rows = rankLeaderboardEntries(
      [
        friendExactTieB,
        selfExactTie,
        benchHigherBoss,
        friendExactTieA,
        benchHigherXp,
        benchHigherEff,
      ],
      'str',
    );

    expect(rows.map((r) => r.entry.id)).toEqual([
      'bench_high_eff',
      'bench_high_xp',
      'bench_high_boss',
      'self',
      'friend_alpha',
      'friend_beta',
    ]);
  });

  it('4. Filters by scope (all / benchmarks / friends) and rank tier cleanly', () => {
    const selfEntry = makeCustomEntry({
      id: 'self',
      source: 'self',
      displayName: 'Bạn',
      baseStats: { str: 45, vit: 45, end: 45, agi: 45 }, // 180 -> C
    });
    const friendB = makeCustomEntry({
      id: 'friend_b',
      source: 'friend',
      displayName: 'Quốc Trung',
      baseStats: { str: 60, vit: 60, end: 60, agi: 60 }, // 240 -> B
    });

    const allEntries = [selfEntry, ...BENCHMARK_HUNTERS, friendB];

    const benchScope = rankLeaderboardEntries(allEntries, 'effective_power', {
      scope: 'benchmarks',
    });
    expect(benchScope).toHaveLength(17);
    expect(benchScope.some((r) => r.entry.id === 'friend_b')).toBe(false);

    const friendsScope = rankLeaderboardEntries(allEntries, 'effective_power', {
      scope: 'friends',
    });
    expect(friendsScope.map((r) => r.entry.id)).toEqual(['friend_b', 'self']);

    const rankSOnly = rankLeaderboardEntries(allEntries, 'effective_power', {
      scope: 'all',
      rankFilter: 'S',
    });
    expect(rankSOnly).toHaveLength(3);
    expect(rankSOnly.every((r) => r.entry.rank === 'S')).toBe(true);

    const summaryOutsideFilter = computeLeaderboardSummary(rankSOnly);
    expect(summaryOutsideFilter.selfRow).toBeNull();
    expect(summaryOutsideFilter.percentileTop).toBeNull();
    expect(summaryOutsideFilter.nextRivalRow).toBeNull();
  });

  it('5. Equipping gear lifts combat power from 182 -> 225, advancing rank by 2 places and updating nextRivalRow & gap', () => {
    const record = createHunterRecord(
      {
        displayName: 'Minh Khôi',
        goal: 'strength',
        muscleGroups: ['chest', 'legs', 'core'],
        equipment: ['dumbbells'],
      },
      {
        pushupsReps: 40,
        squatsReps: 40,
        plankSeconds: 90,
        runDistanceKm: 5,
        runDurationMinutes: 30,
      },
    );
    // Base stats: STR 44, VIT 38, END 40, AGI 60 => basePower = 182 (Rank C)
    expect(record.stats.powerScore).toBe(182);

    let p3 = createEmptyPhase3State();
    const levelProgress = calculateLevelProgress(600);

    // Before equipping: effectivePower = 182
    const beforeBreakdown = calculateEffectiveStats(record.stats, p3);
    const selfBefore = buildSelfLeaderboardEntry(record, beforeBreakdown, levelProgress, p3);
    expect(selfBefore.effectivePower).toBe(182);
    expect(selfBefore.rank).toBe('C');

    const rowsBefore = rankLeaderboardEntries(
      [selfBefore, ...BENCHMARK_HUNTERS],
      'effective_power',
    );
    const summaryBefore = computeLeaderboardSummary(rowsBefore);
    // 11 benchmarks > 182 (418..190), so self is #12
    expect(summaryBefore.selfRow?.position).toBe(12);
    expect(summaryBefore.nextRivalRow?.entry.displayName).toBe('David Park');
    expect(summaryBefore.nextRivalRow?.entry.effectivePower).toBe(190);
    expect(summaryBefore.gapToNextRival).toBe(8);
    expect(summaryBefore.progressToNextRivalPct).toBe(96);

    // Win 2 bosses to acquire Iron Greatsword (+14 +5 passive = +19) & Titan Plate (+14 +10 passive = +24) => +43 => 225!
    const win1 = recordBossAttemptInState(
      p3,
      'boss_iron_warden',
      'att_w1',
      '50',
      '2026-12-11T08:00:00.000Z',
      () => ({ dropRoll: 0.05, itemRoll: 0.8, seedUsed: 'T' }), // item_iron_greatsword
    );
    expect(win1.status).toBe('recorded');
    if (win1.status === 'recorded') {
      p3 = win1.state;
      const eq1 = equipItemInState(p3, win1.droppedItem!.instanceId);
      expect(eq1.status).toBe('ok');
      p3 = eq1.state;
    }

    const win2 = recordBossAttemptInState(
      p3,
      'boss_sandstorm_sentinel',
      'att_w2',
      '100',
      '2026-12-11T08:10:00.000Z',
      () => ({ dropRoll: 0.05, itemRoll: 0.4, seedUsed: 'T' }), // item_titan_plate
    );
    expect(win2.status).toBe('recorded');
    if (win2.status === 'recorded') {
      p3 = win2.state;
      const eq2 = equipItemInState(p3, win2.droppedItem!.instanceId);
      expect(eq2.status).toBe('ok');
      p3 = eq2.state;
    }

    // After equipping: effectivePower = 225 (Rank B), bossVictories = 2
    const afterBreakdown = calculateEffectiveStats(record.stats, p3);
    const selfAfter = buildSelfLeaderboardEntry(record, afterBreakdown, levelProgress, p3);
    expect(selfAfter.effectivePower).toBe(225);
    expect(selfAfter.basePower).toBe(182);
    expect(selfAfter.rank).toBe('B');
    expect(selfAfter.bossVictories).toBe(2);
    expect(selfAfter.equippedCount).toBe(2);

    const rowsAfter = rankLeaderboardEntries(
      [selfAfter, ...BENCHMARK_HUNTERS],
      'effective_power',
    );
    const summaryAfter = computeLeaderboardSummary(rowsAfter);
    // Surpassed David Park (190) and Đỗ Minh Châu (210) -> now #10 (moved up 2 places)
    expect(summaryAfter.selfRow?.position).toBe(10);
    expect(summaryAfter.nextRivalRow?.entry.displayName).toBe('Võ Thành Nam');
    expect(summaryAfter.nextRivalRow?.entry.effectivePower).toBe(228);
    expect(summaryAfter.gapToNextRival).toBe(3);
    expect(summaryAfter.progressToNextRivalPct).toBe(99);
  });

  it('6. buildSelfLeaderboardEntry handles missing profile gracefully and counts only boss victories', () => {
    let p3 = createEmptyPhase3State();
    const defeat = recordBossAttemptInState(
      p3,
      'boss_iron_warden',
      'att_defeat',
      '20',
      '2026-12-11T08:00:00.000Z',
    );
    if (defeat.status === 'recorded') p3 = defeat.state;

    const victory = recordBossAttemptInState(
      p3,
      'boss_iron_warden',
      'att_win',
      '45',
      '2026-12-11T08:05:00.000Z',
      () => ({ dropRoll: 0.99, itemRoll: 0.5, seedUsed: 'T' }),
    );
    if (victory.status === 'recorded') p3 = victory.state;

    const fallbackBreakdown = calculateEffectiveStats(null, p3);
    const entry = buildSelfLeaderboardEntry(null, fallbackBreakdown, calculateLevelProgress(0), p3);

    expect(entry.id).toBe('self');
    expect(entry.source).toBe('self');
    expect(entry.displayName).toBe('Bạn (Chưa tạo hồ sơ)');
    expect(entry.basePower).toBe(40);
    expect(entry.effectivePower).toBe(40);
    expect(entry.bossVictories).toBe(1);
    expect(entry.specialty).toBeUndefined();
  });

  it('7. Encode & Decode WL1-... hunter card code round-trips cleanly with Vietnamese diacritics', () => {
    const sourceEntry = makeCustomEntry({
      id: 'self',
      source: 'self',
      displayName: 'Minh Khôi',
      baseStats: { str: 52, vit: 48, end: 46, agi: 58 },
      stats: { str: 67, vit: 58, end: 52, agi: 63 },
      totalXp: 1450,
      bossVictories: 9,
      equippedCount: 3,
    });

    const code = encodeHunterCardCode(sourceEntry);
    expect(code.startsWith('WL1-')).toBe(true);
    expect(code.length).toBeLessThan(600);

    const decoded = decodeHunterCardCode(code, '2026-12-11T10:00:00.000Z');
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.entry.displayName).toBe('Minh Khôi');
      expect(decoded.entry.source).toBe('friend');
      expect(decoded.entry.id).toBe(buildFriendEntryId('Minh Khôi'));
      expect(decoded.entry.baseStats).toEqual({ str: 52, vit: 48, end: 46, agi: 58 });
      expect(decoded.entry.stats).toEqual({ str: 67, vit: 58, end: 52, agi: 63 });
      expect(decoded.entry.basePower).toBe(204);
      expect(decoded.entry.effectivePower).toBe(240);
      expect(decoded.entry.rank).toBe('B');
      expect(decoded.entry.level).toBe(8);
      expect(decoded.entry.totalXp).toBe(1450);
      expect(decoded.entry.bossVictories).toBe(9);
      expect(decoded.entry.equippedCount).toBe(3);
    }

    // Complex multi-diacritic Vietnamese name
    const complexNameEntry = makeCustomEntry({
      displayName: 'Nguyễn Thị Ánh Dương',
      baseStats: { str: 30, vit: 30, end: 30, agi: 30 },
    });
    const decodedComplex = decodeHunterCardCode(encodeHunterCardCode(complexNameEntry));
    expect(decodedComplex.ok).toBe(true);
    if (decodedComplex.ok) {
      expect(decodedComplex.entry.displayName).toBe('Nguyễn Thị Ánh Dương');
    }
  });

  it('8. Rejects invalid, malformed, oversized, and cheated WL1 codes (e.g. str: 999)', () => {
    const toBase64Url = (obj: unknown) => {
      const bytes = new TextEncoder().encode(JSON.stringify(obj));
      const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
      let out = '';
      for (let i = 0; i < bytes.length; i += 3) {
        const b0 = bytes[i];
        const has1 = i + 1 < bytes.length;
        const has2 = i + 2 < bytes.length;
        const triple = (b0 << 16) | ((has1 ? bytes[i + 1] : 0) << 8) | (has2 ? bytes[i + 2] : 0);
        out += alphabet[(triple >>> 18) & 63];
        out += alphabet[(triple >>> 12) & 63];
        if (has1) out += alphabet[(triple >>> 6) & 63];
        if (has2) out += alphabet[triple & 63];
      }
      return `WL1-${out}`;
    };

    expect(decodeHunterCardCode('').ok).toBe(false);
    expect(decodeHunterCardCode('INVALID-abc').ok).toBe(false);
    expect(decodeHunterCardCode('WL1-!!!invalid-chars!!!').ok).toBe(false);
    expect(decodeHunterCardCode(`WL1-${'A'.repeat(605)}`).ok).toBe(false);

    // Cheated effective stat (str: 999 > 160)
    expect(
      decodeHunterCardCode(
        toBase64Url({
          v: 1,
          n: 'Hacker',
          s: [999, 50, 50, 50],
          b: [50, 50, 50, 50],
          x: 100,
          w: 1,
          e: 3,
        }),
      ).ok,
    ).toBe(false);

    // Effective stat lower than base stat
    expect(
      decodeHunterCardCode(
        toBase64Url({
          v: 1,
          n: 'Invalid Lower',
          s: [30, 50, 50, 50],
          b: [50, 50, 50, 50],
          x: 100,
          w: 1,
          e: 0,
        }),
      ).ok,
    ).toBe(false);

    // Base stat outside 10..100
    expect(
      decodeHunterCardCode(
        toBase64Url({
          v: 1,
          n: 'Too High Base',
          s: [105, 50, 50, 50],
          b: [105, 50, 50, 50],
          x: 100,
          w: 1,
          e: 0,
        }),
      ).ok,
    ).toBe(false);

    // Float stat / out-of-range equippedCount / short display name
    expect(
      decodeHunterCardCode(
        toBase64Url({
          v: 1,
          n: 'Float Stat',
          s: [50.5, 50, 50, 50],
          b: [50, 50, 50, 50],
          x: 100,
          w: 1,
          e: 1,
        }),
      ).ok,
    ).toBe(false);

    expect(
      decodeHunterCardCode(
        toBase64Url({
          v: 1,
          n: 'Too Many Slots',
          s: [50, 50, 50, 50],
          b: [50, 50, 50, 50],
          x: 100,
          w: 1,
          e: 4,
        }),
      ).ok,
    ).toBe(false);

    expect(
      decodeHunterCardCode(
        toBase64Url({
          v: 1,
          n: 'A',
          s: [50, 50, 50, 50],
          b: [50, 50, 50, 50],
          x: 100,
          w: 1,
          e: 0,
        }),
      ).ok,
    ).toBe(false);
  });

  it('8b. Security & boundary validation for WL1 decoder: rejects __proto__/constructor, bad padding, negative stats, whitespace/overlong names, normalizes -0, and recomputes spoofed derived fields', () => {
    const rawJsonToCode = (rawJson: string) => {
      const bytes = new TextEncoder().encode(rawJson);
      const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
      let out = '';
      for (let i = 0; i < bytes.length; i += 3) {
        const b0 = bytes[i];
        const has1 = i + 1 < bytes.length;
        const has2 = i + 2 < bytes.length;
        const triple = (b0 << 16) | ((has1 ? bytes[i + 1] : 0) << 8) | (has2 ? bytes[i + 2] : 0);
        out += alphabet[(triple >>> 18) & 63];
        out += alphabet[(triple >>> 12) & 63];
        if (has1) out += alphabet[(triple >>> 6) & 63];
        if (has2) out += alphabet[triple & 63];
      }
      return `WL1-${out}`;
    };

    // Prototype pollution keys rejected explicitly
    expect(
      decodeHunterCardCode(
        rawJsonToCode(
          '{"__proto__":{"polluted":true},"v":1,"n":"ProtoTest","s":[30,30,30,30],"b":[30,30,30,30],"x":0,"w":0,"e":0}',
        ),
      ).ok,
    ).toBe(false);

    expect(
      decodeHunterCardCode(
        rawJsonToCode(
          '{"constructor":{"prototype":{"polluted":true}},"v":1,"n":"CtorTest","s":[30,30,30,30],"b":[30,30,30,30],"x":0,"w":0,"e":0}',
        ),
      ).ok,
    ).toBe(false);

    expect(
      decodeHunterCardCode(
        rawJsonToCode(
          '{"prototype":{},"v":1,"n":"ProtoKey","s":[30,30,30,30],"b":[30,30,30,30],"x":0,"w":0,"e":0}',
        ),
      ).ok,
    ).toBe(false);

    // Base64URL padding '=' and invalid length % 4 === 1 and invalid symbols rejected
    expect(decodeHunterCardCode('WL1-eyJ2IjoxfQ==').ok).toBe(false);
    expect(decodeHunterCardCode('WL1-ABCDE').ok).toBe(false);
    expect(decodeHunterCardCode('WL1-abc+def/ghi').ok).toBe(false);

    // Negative values rejected (-10)
    expect(
      decodeHunterCardCode(
        rawJsonToCode(
          '{"v":1,"n":"NegXp","s":[30,30,30,30],"b":[30,30,30,30],"x":-10,"w":0,"e":0}',
        ),
      ).ok,
    ).toBe(false);
    expect(
      decodeHunterCardCode(
        rawJsonToCode(
          '{"v":1,"n":"NegStat","s":[-10,30,30,30],"b":[30,30,30,30],"x":0,"w":0,"e":0}',
        ),
      ).ok,
    ).toBe(false);

    // Whitespace-only display name & > 40 char display name rejected
    expect(
      decodeHunterCardCode(
        rawJsonToCode(
          '{"v":1,"n":"     ","s":[30,30,30,30],"b":[30,30,30,30],"x":0,"w":0,"e":0}',
        ),
      ).ok,
    ).toBe(false);
    expect(
      decodeHunterCardCode(
        rawJsonToCode(
          `{"v":1,"n":"${'A'.repeat(41)}","s":[30,30,30,30],"b":[30,30,30,30],"x":0,"w":0,"e":0}`,
        ),
      ).ok,
    ).toBe(false);

    // -0 normalization & spoofed derived fields ignored and deterministically recomputed
    const spoofedRes = decodeHunterCardCode(
      rawJsonToCode(
        '{"v":1,"n":"Người Chơi Thật","s":[30,30,30,30],"b":[30,30,30,30],"x":-0,"w":-0,"e":-0,"rank":"S","effectivePower":999,"basePower":999,"level":99}',
      ),
    );
    expect(spoofedRes.ok).toBe(true);
    if (spoofedRes.ok) {
      expect(Object.is(spoofedRes.entry.totalXp, 0)).toBe(true);
      expect(Object.is(spoofedRes.entry.bossVictories, 0)).toBe(true);
      expect(Object.is(spoofedRes.entry.equippedCount, 0)).toBe(true);
      expect(spoofedRes.entry.basePower).toBe(120);
      expect(spoofedRes.entry.effectivePower).toBe(120);
      expect(spoofedRes.entry.rank).toBe('D');
      expect(spoofedRes.entry.level).toBe(1);
    }
  });

  it('8c. Summary edge cases: totalCount === 1 (alone in friends) returns null percentile & 0% progress, whereas true #1 (totalCount > 1) returns 100%, and metric tie yields gap 0', () => {
    const selfEntry = makeCustomEntry({
      id: 'self',
      source: 'self',
      displayName: 'Minh Khôi',
      baseStats: { str: 50, vit: 50, end: 50, agi: 50 },
      stats: { str: 50, vit: 50, end: 50, agi: 50 }, // eff 200
      totalXp: 400,
      bossVictories: 2,
    });

    // Alone in friends scope (totalCount === 1)
    const aloneRows = rankLeaderboardEntries([selfEntry, ...BENCHMARK_HUNTERS], 'effective_power', {
      scope: 'friends',
    });
    expect(aloneRows).toHaveLength(1);
    const aloneSummary = computeLeaderboardSummary(aloneRows);
    expect(aloneSummary.selfRow?.position).toBe(1);
    expect(aloneSummary.totalCount).toBe(1);
    expect(aloneSummary.percentileTop).toBeNull();
    expect(aloneSummary.nextRivalRow).toBeNull();
    expect(aloneSummary.progressToNextRivalPct).toBe(0);

    // True #1 with totalCount > 1
    const lowerFriend = makeCustomEntry({
      id: 'friend_low',
      source: 'friend',
      displayName: 'Bạn Thấp Hơn',
      baseStats: { str: 30, vit: 30, end: 30, agi: 30 },
      stats: { str: 30, vit: 30, end: 30, agi: 30 }, // eff 120
    });
    const leaderRows = rankLeaderboardEntries([selfEntry, lowerFriend], 'effective_power', {
      scope: 'friends',
    });
    const leaderSummary = computeLeaderboardSummary(leaderRows);
    expect(leaderSummary.selfRow?.position).toBe(1);
    expect(leaderSummary.totalCount).toBe(2);
    expect(leaderSummary.percentileTop).toBe(50);
    expect(leaderSummary.nextRivalRow).toBeNull();
    expect(leaderSummary.progressToNextRivalPct).toBe(100);

    // Exact tie on metricValue where rival wins secondary tie-breaker -> gapToNextRival === 0
    const tiedRival = makeCustomEntry({
      id: 'friend_tie',
      source: 'friend',
      displayName: 'Đối Thủ Đồng Điểm',
      baseStats: { str: 50, vit: 50, end: 50, agi: 50 },
      stats: { str: 50, vit: 50, end: 50, agi: 50 }, // eff 200
      totalXp: 1000, // higher XP breaks tie above self
    });
    const tiedRows = rankLeaderboardEntries([selfEntry, tiedRival], 'effective_power', {
      scope: 'friends',
    });
    const tiedSummary = computeLeaderboardSummary(tiedRows);
    expect(tiedSummary.selfRow?.position).toBe(2);
    expect(tiedSummary.nextRivalRow?.entry.displayName).toBe('Đối Thủ Đồng Điểm');
    expect(tiedSummary.gapToNextRival).toBe(0);
    expect(tiedSummary.progressToNextRivalPct).toBe(100);
  });

  it('9. Importing an updated WL1 code for the same friend updates in place without duplicating and enforces 30-friend cap', () => {
    const storage = createMemoryStorage();

    const v1 = makeCustomEntry({
      displayName: 'Minh Khôi',
      baseStats: { str: 30, vit: 30, end: 30, agi: 30 },
      stats: { str: 30, vit: 30, end: 30, agi: 30 },
      totalXp: 200,
    });
    const firstImport = importFriendCodeInStorage(encodeHunterCardCode(v1), storage);
    expect(firstImport.status).toBe('ok');
    expect(firstImport.state.friends).toHaveLength(1);
    expect(firstImport.state.friends[0].effectivePower).toBe(120);

    // Re-import with same name (different casing) & higher stats -> updates in place!
    const v2 = makeCustomEntry({
      displayName: 'minh khôi',
      baseStats: { str: 50, vit: 50, end: 50, agi: 50 },
      stats: { str: 65, vit: 60, end: 55, agi: 60 },
      totalXp: 1200,
      bossVictories: 7,
      equippedCount: 3,
    });
    const secondImport = importFriendCodeInStorage(encodeHunterCardCode(v2), storage);
    expect(secondImport.status).toBe('ok');
    expect(secondImport.state.friends).toHaveLength(1);
    expect(secondImport.state.friends[0].effectivePower).toBe(240);
    expect(secondImport.state.friends[0].bossVictories).toBe(7);

    // Fill up to 30 friends total (29 more)
    for (let i = 1; i < MAX_LEADERBOARD_FRIENDS; i += 1) {
      const friend = makeCustomEntry({
        displayName: `Người Bạn ${i}`,
        baseStats: { str: 25, vit: 25, end: 25, agi: 25 },
      });
      const res = importFriendCodeInStorage(encodeHunterCardCode(friend), storage);
      expect(res.status).toBe('ok');
    }
    expect(loadLeaderboardState(storage).friends).toHaveLength(30);

    // 31st distinct friend is rejected cleanly
    const extraFriend = makeCustomEntry({
      displayName: 'Bạn Thứ 31',
      baseStats: { str: 25, vit: 25, end: 25, agi: 25 },
    });
    const rejectedExtra = importFriendCodeInStorage(encodeHunterCardCode(extraFriend), storage);
    expect(rejectedExtra.status).toBe('rejected');
    expect(loadLeaderboardState(storage).friends).toHaveLength(30);
  });

  it('10. Storage is 100% isolated from Phase 1-4 and rolls back cleanly on QuotaExceededError', () => {
    const storage = createMemoryStorage();

    // Seed Phase 1, 2, 3, 4 storage keys
    const p1 = createHunterRecord(
      {
        displayName: 'Tài Khoản Gốc',
        goal: 'hybrid',
        muscleGroups: ['chest', 'core'],
        equipment: ['none'],
      },
      {
        pushupsReps: 25,
        squatsReps: 35,
        plankSeconds: 70,
        runDistanceKm: 2,
        runDurationMinutes: 14,
      },
    );
    saveHunterRecord(p1, storage);
    savePhase2State(createEmptyPhase2State(), storage);
    savePhase3State(createEmptyPhase3State(), storage);
    storage.setItem(PHASE4_STORAGE_KEY, JSON.stringify({ version: 1, importedDrafts: [] }));

    const p1Before = storage.getItem(PHASE1_STORAGE_KEY);
    const p2Before = storage.getItem(PHASE2_STORAGE_KEY);
    const p3Before = storage.getItem(PHASE3_STORAGE_KEY);
    const p4Before = storage.getItem(PHASE4_STORAGE_KEY);

    // Import friend into leaderboard storage
    const friendCode = encodeHunterCardCode(
      makeCustomEntry({
        displayName: 'Hoàng Nam',
        baseStats: { str: 40, vit: 40, end: 40, agi: 40 },
      }),
    );
    const imported = importFriendCodeInStorage(friendCode, storage);
    expect(imported.status).toBe('ok');
    expect(storage.getItem(LEADERBOARD_STORAGE_KEY)).toBeTruthy();

    // Verify Phase 1–4 keys are byte-for-byte untouched
    expect(storage.getItem(PHASE1_STORAGE_KEY)).toBe(p1Before);
    expect(storage.getItem(PHASE2_STORAGE_KEY)).toBe(p2Before);
    expect(storage.getItem(PHASE3_STORAGE_KEY)).toBe(p3Before);
    expect(storage.getItem(PHASE4_STORAGE_KEY)).toBe(p4Before);
    expect(loadHunterRecord(storage)?.profile.displayName).toBe('Tài Khoản Gốc');
    expect(loadPhase2State(storage).version).toBe(1);
    expect(loadPhase3State(storage).version).toBe(1);
    expect(loadPhase4State(storage).version).toBe(1);

    // Verify QuotaExceededError rollback on import & remove
    const snapshotBeforeFail = storage.getItem(LEADERBOARD_STORAGE_KEY)!;
    const failingStorage = createFailingWriteStorage({
      [LEADERBOARD_STORAGE_KEY]: snapshotBeforeFail,
    });

    const secondFriendCode = encodeHunterCardCode(
      makeCustomEntry({
        displayName: 'Thu Hằng',
        baseStats: { str: 45, vit: 45, end: 45, agi: 45 },
      }),
    );
    const failedImport = importFriendCodeInStorage(secondFriendCode, failingStorage);
    expect(failedImport.status).toBe('rejected');
    expect(failedImport.state.friends).toHaveLength(1);
    expect(loadLeaderboardState(failingStorage).friends).toHaveLength(1);

    const existingFriendId = imported.entry!.id;
    const failedRemove = removeFriendInStorage(existingFriendId, failingStorage);
    expect(failedRemove.status).toBe('rejected');
    expect(failedRemove.state.friends).toHaveLength(1);
    expect(loadLeaderboardState(failingStorage).friends).toHaveLength(1);
  });

  it('11. Removes existing friend cleanly and rejects deleting an unknown friend ID', () => {
    const storage = createMemoryStorage();
    const friendCode = encodeHunterCardCode(
      makeCustomEntry({
        displayName: 'Tuấn Anh',
        baseStats: { str: 55, vit: 50, end: 45, agi: 50 },
      }),
    );

    const added = importFriendCodeInStorage(friendCode, storage);
    expect(added.status).toBe('ok');
    const friendId = added.entry!.id;

    const removeUnknown = removeFriendInStorage('friend_nonexistent', storage);
    expect(removeUnknown.status).toBe('rejected');
    expect(loadLeaderboardState(storage).friends).toHaveLength(1);

    const removed = removeFriendInStorage(friendId, storage);
    expect(removed.status).toBe('ok');
    expect(removed.state.friends).toHaveLength(0);
    expect(loadLeaderboardState(storage).friends).toHaveLength(0);
  });

  it('12. PersonalBest only records when hasProfile or effectivePower > 40 and avoids redundant writes', () => {
    const storage = createMemoryStorage();

    // No profile & default effectivePower 40 -> must NOT write to storage
    const fallbackSelf = makeCustomEntry({
      id: 'self',
      source: 'self',
      displayName: 'Bạn (Chưa tạo hồ sơ)',
      baseStats: { str: 10, vit: 10, end: 10, agi: 10 },
      stats: { str: 10, vit: 10, end: 10, agi: 10 },
      totalXp: 0,
      bossVictories: 0,
    });
    const noProfileSync = syncPersonalBestInStorage(
      fallbackSelf,
      17,
      false,
      storage,
      '2026-12-11T09:00:00.000Z',
    );
    expect(noProfileSync.updated).toBe(false);
    expect(noProfileSync.state.personalBest).toBeNull();
    expect(storage.setItemCalls).toBe(0);

    // Profile exists -> records initial personal best
    const profileSelf = makeCustomEntry({
      id: 'self',
      source: 'self',
      displayName: 'Minh Khôi',
      baseStats: { str: 44, vit: 38, end: 40, agi: 60 },
      stats: { str: 44, vit: 38, end: 40, agi: 60 },
    });
    const firstSync = syncPersonalBestInStorage(
      profileSelf,
      12,
      true,
      storage,
      '2026-12-11T09:05:00.000Z',
    );
    expect(firstSync.updated).toBe(true);
    expect(firstSync.state.personalBest).toEqual({
      highestEffectivePower: 182,
      highestBasePower: 182,
      bestPositionAll: 12,
      updatedAt: '2026-12-11T09:05:00.000Z',
    });
    expect(storage.setItemCalls).toBe(1);

    // Repeating with same or lower values -> ZERO redundant storage writes!
    const repeatSync = syncPersonalBestInStorage(
      profileSelf,
      14,
      true,
      storage,
      '2026-12-11T09:06:00.000Z',
    );
    expect(repeatSync.updated).toBe(false);
    expect(storage.setItemCalls).toBe(1);

    // Improving effectivePower (225) & rank (#10) -> writes once & updates bests
    const boostedSelf = makeCustomEntry({
      id: 'self',
      source: 'self',
      displayName: 'Minh Khôi',
      baseStats: { str: 44, vit: 38, end: 40, agi: 60 },
      stats: { str: 59, vit: 56, end: 50, agi: 60 },
    });
    const improvedSync = syncPersonalBestInStorage(
      boostedSelf,
      10,
      true,
      storage,
      '2026-12-11T09:10:00.000Z',
    );
    expect(improvedSync.updated).toBe(true);
    expect(improvedSync.state.personalBest).toEqual({
      highestEffectivePower: 225,
      highestBasePower: 182,
      bestPositionAll: 10,
      updatedAt: '2026-12-11T09:10:00.000Z',
    });
    expect(storage.setItemCalls).toBe(2);

    // Pure function preserves reference identity when unchanged
    const sameRef = computeUpdatedPersonalBest(
      improvedSync.state.personalBest,
      boostedSelf,
      11,
      true,
    );
    expect(sameRef).toBe(improvedSync.state.personalBest);
  });
});
