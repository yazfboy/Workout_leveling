import {
  computeUpdatedPersonalBest,
  createEmptyLeaderboardState,
  decodeHunterCardCode,
  reconcileLeaderboardState,
  removeFriendInState,
  upsertFriendInState,
} from '../domain/leaderboardEngine';
import type {
  LeaderboardEntry,
  LeaderboardMutationOutcome,
  LeaderboardState,
  PersonalBestRecord,
} from '../domain/leaderboardTypes';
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
