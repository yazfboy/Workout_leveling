import {
  buildChestBadgeTitle,
  buildChestKey,
  buildLeaderboardCycleSnapshot,
  computeUpdatedPersonalBest,
  createEmptyLeaderboardState,
  decodeHunterCardCode,
  hasSelfEntryDiverged,
  pickChestRewardItemIds,
  reconcileLeaderboardState,
  removeFriendInState,
  shouldAutoRefreshSnapshot,
  snapshotHadNoProfile,
  upsertFriendInState,
} from '../domain/leaderboardEngine';
import type {
  ChestEligibilityStatus,
  ChestPeriodKind,
  ClaimedChestRecord,
  ClaimLeaderboardChestResult,
  CyclePeriodInfo,
  LeaderboardCycleSnapshot,
  LeaderboardEntry,
  LeaderboardMutationOutcome,
  LeaderboardState,
  PersonalBestRecord,
  SyncLeaderboardSnapshotResult,
} from '../domain/leaderboardTypes';
import { EQUIPMENT_CATALOG_MAP } from '../domain/phase3Constants';
import { buildChestLootSourceKey } from '../domain/phase3Engine';
import {
  grantChestRewardsInStorage,
  loadPhase3State,
  PHASE3_STORAGE_KEY,
  savePhase3State,
} from './phase3Storage';
import type { StorageLike } from './profileStorage';

/**
 * Isolated storage key for the Combat Power Leaderboard.
 * Strictly separated from Phase 1–4 storage keys.
 */
export const LEADERBOARD_STORAGE_KEY = 'workout_leveling_leaderboard_v1';

const STORAGE_WRITE_ERROR_MESSAGE =
  'Không thể lưu dữ liệu Bảng xếp hạng vào bộ nhớ trình duyệt (bộ nhớ đầy hoặc bị chặn). Không có thay đổi nào được ghi.';

function getDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null;
  }
  return window.localStorage;
}

export function loadLeaderboardState(
  storage: StorageLike | null = getDefaultStorage(),
): LeaderboardState {
  if (!storage) {
    return createEmptyLeaderboardState();
  }

  try {
    const raw = storage.getItem(LEADERBOARD_STORAGE_KEY);
    if (!raw) {
      return createEmptyLeaderboardState();
    }

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return createEmptyLeaderboardState();
    }

    const candidate = parsed as Partial<LeaderboardState>;
    if (candidate.version !== 1) {
      return createEmptyLeaderboardState();
    }

    return reconcileLeaderboardState({
      version: 1,
      friends: Array.isArray(candidate.friends) ? (candidate.friends as LeaderboardEntry[]) : [],
      personalBest:
        candidate.personalBest && typeof candidate.personalBest === 'object'
          ? (candidate.personalBest as PersonalBestRecord)
          : null,
      currentSnapshot:
        candidate.currentSnapshot && typeof candidate.currentSnapshot === 'object'
          ? (candidate.currentSnapshot as LeaderboardCycleSnapshot)
          : null,
      previousSnapshot:
        candidate.previousSnapshot && typeof candidate.previousSnapshot === 'object'
          ? (candidate.previousSnapshot as LeaderboardCycleSnapshot)
          : null,
      claimedChests: Array.isArray(candidate.claimedChests)
        ? (candidate.claimedChests as ClaimedChestRecord[])
        : [],
    });
  } catch {
    return createEmptyLeaderboardState();
  }
}

export function saveLeaderboardState(
  state: LeaderboardState,
  storage: StorageLike | null = getDefaultStorage(),
): { ok: boolean; error?: string } {
  if (!storage) {
    return { ok: false, error: STORAGE_WRITE_ERROR_MESSAGE };
  }

  try {
    const reconciled = reconcileLeaderboardState(state);
    storage.setItem(LEADERBOARD_STORAGE_KEY, JSON.stringify(reconciled));
    return { ok: true };
  } catch {
    return { ok: false, error: STORAGE_WRITE_ERROR_MESSAGE };
  }
}

export function importFriendCodeInStorage(
  rawCode: string,
  storage: StorageLike | null = getDefaultStorage(),
  nowIso: string = new Date().toISOString(),
): LeaderboardMutationOutcome {
  // Read-before-write to prevent stale-tab clobbering
  const latest = loadLeaderboardState(storage);
  const decoded = decodeHunterCardCode(rawCode, nowIso);
  if (!decoded.ok) {
    return {
      status: 'rejected',
      state: latest,
      message: decoded.error,
    };
  }

  const outcome = upsertFriendInState(latest, decoded.entry);
  if (outcome.status !== 'ok') {
    return outcome;
  }

  const saved = saveLeaderboardState(outcome.state, storage);
  if (!saved.ok) {
    return {
      status: 'rejected',
      state: latest,
      message: saved.error ?? STORAGE_WRITE_ERROR_MESSAGE,
    };
  }

  return outcome;
}

export function removeFriendInStorage(
  friendId: string,
  storage: StorageLike | null = getDefaultStorage(),
): LeaderboardMutationOutcome {
  // Read-before-write to prevent stale-tab clobbering
  const latest = loadLeaderboardState(storage);
  const outcome = removeFriendInState(latest, friendId);
  if (outcome.status !== 'ok') {
    return outcome;
  }

  const saved = saveLeaderboardState(outcome.state, storage);
  if (!saved.ok) {
    return {
      status: 'rejected',
      state: latest,
      message: saved.error ?? STORAGE_WRITE_ERROR_MESSAGE,
    };
  }

  return outcome;
}

export function syncPersonalBestInStorage(
  selfEntry: LeaderboardEntry,
  positionAll: number | null,
  hasProfile: boolean,
  storage: StorageLike | null = getDefaultStorage(),
  nowIso: string = new Date().toISOString(),
): {
  state: LeaderboardState;
  updated: boolean;
  saved: boolean;
} {
  const latest = loadLeaderboardState(storage);
  const nextPersonalBest = computeUpdatedPersonalBest(
    latest.personalBest,
    selfEntry,
    positionAll,
    hasProfile,
    nowIso,
  );

  // Skip storage write completely when no record improved
  if (nextPersonalBest === latest.personalBest) {
    return {
      state: latest,
      updated: false,
      saved: true,
    };
  }

  const nextState = reconcileLeaderboardState({
    ...latest,
    personalBest: nextPersonalBest,
  });

  const saved = saveLeaderboardState(nextState, storage);
  if (!saved.ok) {
    return {
      state: latest,
      updated: false,
      saved: false,
    };
  }

  return {
    state: nextState,
    updated: true,
    saved: true,
  };
}

/**
 * Coordinates 12-hour Leaderboard Cycle Snapshot syncing with read-before-write & rollback.
 * Automatically captures when missing, on 12h cycle rollover, or on first profile creation;
 * supports manual forceSync inside the active 12h slot.
 */
export function syncLeaderboardSnapshotInStorage(
  liveSelfEntry: LeaderboardEntry,
  cycleBenchmarks: LeaderboardEntry[],
  hasProfile: boolean,
  cycleInfo: CyclePeriodInfo,
  forceSync: boolean = false,
  storage: StorageLike | null = getDefaultStorage(),
  nowIso: string = new Date().toISOString(),
): SyncLeaderboardSnapshotResult {
  const latest = loadLeaderboardState(storage);
  const autoRefresh = shouldAutoRefreshSnapshot(
    latest.currentSnapshot,
    cycleInfo.cycleKey,
    hasProfile,
  );

  if (!autoRefresh && !forceSync) {
    return {
      state: latest,
      synced: false,
      saved: true,
    };
  }

  const nextSnapshot = buildLeaderboardCycleSnapshot(
    liveSelfEntry,
    cycleBenchmarks,
    latest.friends,
    cycleInfo.cycleKey,
    nowIso,
    hasProfile,
  );

  const crossedProfileBoundary =
    !hasProfile ||
    (latest.currentSnapshot !== null && snapshotHadNoProfile(latest.currentSnapshot) === hasProfile);

  let nextPreviousSnapshot = latest.previousSnapshot;
  if (crossedProfileBoundary) {
    nextPreviousSnapshot = null;
  } else if (latest.currentSnapshot) {
    const cycleChanged = latest.currentSnapshot.cycleKey !== cycleInfo.cycleKey;
    const dataChanged =
      hasSelfEntryDiverged(liveSelfEntry, latest.currentSnapshot.selfEntry) ||
      nextSnapshot.rankEffectiveAll !== latest.currentSnapshot.rankEffectiveAll ||
      nextSnapshot.rankStrAll !== latest.currentSnapshot.rankStrAll;

    if (cycleChanged || dataChanged) {
      nextPreviousSnapshot = latest.currentSnapshot;
    }
  }

  const nextState = reconcileLeaderboardState({
    ...latest,
    currentSnapshot: nextSnapshot,
    previousSnapshot: nextPreviousSnapshot,
  });

  if (!nextState.currentSnapshot) {
    return {
      state: latest,
      synced: false,
      saved: false,
      message: 'Không thể chốt mốc sức mạnh hiện tại.',
    };
  }

  const saved = saveLeaderboardState(nextState, storage);
  if (!saved.ok) {
    return {
      state: latest,
      synced: false,
      saved: false,
      message: saved.error ?? STORAGE_WRITE_ERROR_MESSAGE,
    };
  }

  return {
    state: nextState,
    synced: true,
    saved: true,
    ...(forceSync
      ? {
          message: `Đã cập nhật sức mạnh mới (${nextSnapshot.selfEntry.effectivePower} lực chiến) lên Bảng xếp hạng.`,
        }
      : {}),
  };
}

/**
 * Atomic cross-store Top 1 Chest claim:
 * 1. Re-verifies idempotency against BOTH `workout_leveling_leaderboard_v1` (claimedChests)
 *    and `workout_leveling_phase3_v1` (lootLedger) to eliminate duplicate rewards.
 * 2. Grants deterministic guaranteed items into Phase 3 inventory + lootLedger (`sourceKind: 'chest'`).
 * 3. Persists ClaimedChestRecord into Leaderboard storage.
 * 4. Rolls back Phase 3 cleanly if Leaderboard persistence hits QuotaExceededError.
 */
export function claimLeaderboardChestInStorage(
  kind: ChestPeriodKind,
  eligibility: ChestEligibilityStatus,
  activeRngSeed: string,
  storage: StorageLike | null = getDefaultStorage(),
  nowIso: string = new Date().toISOString(),
): ClaimLeaderboardChestResult {
  const latestLeaderboard = loadLeaderboardState(storage);
  const latestPhase3 = loadPhase3State(storage);

  const expectedKey = buildChestKey(kind, eligibility.periodInfo.periodKey);
  if (eligibility.kind !== kind || eligibility.chestKey !== expectedKey) {
    return {
      status: 'rejected',
      leaderboardState: latestLeaderboard,
      phase3State: latestPhase3,
      message: 'Thông tin rương thưởng không khớp kỳ xếp hạng.',
    };
  }

  const chestKey = eligibility.chestKey;
  const sourceKey = buildChestLootSourceKey(chestKey);

  // Strict cross-store idempotency guard (blocks double-click & stale tab)
  const existingLeaderboardRecord = latestLeaderboard.claimedChests.find(
    (item) => item.chestKey === chestKey,
  );
  const alreadyInPhase3 = latestPhase3.lootLedger.some((entry) => entry.sourceKey === sourceKey);
  if (existingLeaderboardRecord || alreadyInPhase3) {
    return {
      status: 'already_claimed',
      leaderboardState: latestLeaderboard,
      phase3State: latestPhase3,
      ...(existingLeaderboardRecord ? { claimedRecord: existingLeaderboardRecord } : {}),
      message: 'Rương thưởng kỳ này đã được mở trước đó — không cấp trùng trang bị.',
    };
  }

  if (!eligibility.isEligible || !eligibility.qualifiedReason) {
    return {
      status: 'rejected',
      leaderboardState: latestLeaderboard,
      phase3State: latestPhase3,
      message: 'Bạn chưa đạt điều kiện Top 1 để mở rương thưởng kỳ này.',
    };
  }

  // Guard against stale tab claiming a Friends-board chest after friends were removed in another tab
  if (
    eligibility.qualifiedReason.includes('Nhóm Bạn bè') &&
    latestLeaderboard.friends.length === 0
  ) {
    return {
      status: 'rejected',
      leaderboardState: latestLeaderboard,
      phase3State: latestPhase3,
      message:
        'Danh sách bạn bè hiện không đủ tối thiểu 2 người chơi để nhận rương Top 1 Nhóm Bạn bè.',
    };
  }

  let phase3RawBefore: string | null = null;
  if (storage) {
    try {
      phase3RawBefore = storage.getItem(PHASE3_STORAGE_KEY);
    } catch {
      return {
        status: 'rejected',
        leaderboardState: latestLeaderboard,
        phase3State: latestPhase3,
        message: STORAGE_WRITE_ERROR_MESSAGE,
      };
    }
  }
  const itemIds = pickChestRewardItemIds(kind, chestKey, activeRngSeed);
  const chestLabel =
    kind === 'weekly'
      ? `Rương Quán Quân · ${eligibility.periodInfo.label}`
      : `Rương Huyền Thoại · ${eligibility.periodInfo.label}`;

  const grantOutcome = grantChestRewardsInStorage(chestKey, chestLabel, itemIds, storage, nowIso);
  if (grantOutcome.status === 'already_claimed') {
    return {
      status: 'already_claimed',
      leaderboardState: latestLeaderboard,
      phase3State: grantOutcome.state,
      message: grantOutcome.message,
    };
  }
  if (grantOutcome.status !== 'granted') {
    return {
      status: 'rejected',
      leaderboardState: latestLeaderboard,
      phase3State: latestPhase3,
      message: grantOutcome.message,
    };
  }

  const claimedRecord: ClaimedChestRecord = {
    chestKey,
    kind,
    periodKey: eligibility.periodInfo.periodKey,
    periodLabel: eligibility.periodInfo.label,
    claimedAt: nowIso,
    qualifiedReason: eligibility.qualifiedReason,
    grantedItemIds: grantOutcome.grantedItems.map((inst) => inst.itemId),
    grantedItemNames: grantOutcome.grantedItems.map(
      (inst) => EQUIPMENT_CATALOG_MAP[inst.itemId]?.name ?? inst.itemId,
    ),
    badgeTitle: buildChestBadgeTitle(kind, eligibility.periodInfo),
  };

  const nextLeaderboardState = reconcileLeaderboardState({
    ...latestLeaderboard,
    claimedChests: [claimedRecord, ...latestLeaderboard.claimedChests],
  });

  const savedLeaderboard = saveLeaderboardState(nextLeaderboardState, storage);
  if (!savedLeaderboard.ok) {
    // Roll back Phase 3 so zero ghost items remain when Leaderboard write fails
    if (storage) {
      try {
        if (phase3RawBefore === null) {
          storage.removeItem(PHASE3_STORAGE_KEY);
        } else {
          storage.setItem(PHASE3_STORAGE_KEY, phase3RawBefore);
        }
      } catch {
        savePhase3State(latestPhase3, storage);
      }
    }

    return {
      status: 'rejected',
      leaderboardState: latestLeaderboard,
      phase3State: loadPhase3State(storage),
      message: savedLeaderboard.error ?? STORAGE_WRITE_ERROR_MESSAGE,
    };
  }

  return {
    status: 'claimed',
    leaderboardState: nextLeaderboardState,
    phase3State: grantOutcome.state,
    claimedRecord,
    grantedItems: grantOutcome.grantedItems,
    message: `Đã mở ${chestLabel}! Nhận ${claimedRecord.grantedItemNames.join(' và ')}.`,
  };
}
