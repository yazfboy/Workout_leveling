import { isValidDateKey } from '../domain/dateUtils';
import type {
  CompleteQuestOutcome,
  ExerciseActualResult,
  Phase2State,
  QuestCompletionRecord,
  QuestInputDraft,
  SessionMutationOutcome,
  WorkoutExercise,
  WorkoutSession,
  WorkoutSessionDraft,
  XpLedgerEntry,
} from '../domain/phase2Types';
import {
  completeQuestInState,
  createEmptyPhase2State,
  createSessionInState,
  isValidUnitId,
  reconcilePhase2State,
  rescheduleSessionInState,
  updateSessionInState,
} from '../domain/workoutEngine';
import type { StorageLike } from './profileStorage';

/**
 * Isolated storage key for Phase 2 (Schedule, Quests, XP Ledger).
 * Completely separate from Phase 1 key `workout_leveling_phase1_v1` so Phase 1 profile/stats
 * are never overwritten when completing quests or modifying schedule (AC-Reg).
 */
export const PHASE2_STORAGE_KEY = 'workout_leveling_phase2_v1';

function getDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null;
  }
  return window.localStorage;
}

function sanitizeExercises(raw: unknown): WorkoutExercise[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const result: WorkoutExercise[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<WorkoutExercise>;
    if (
      typeof candidate.id === 'string' &&
      candidate.id.trim().length > 0 &&
      typeof candidate.name === 'string' &&
      candidate.name.trim().length >= 2 &&
      typeof candidate.targetValue === 'number' &&
      Number.isFinite(candidate.targetValue) &&
      candidate.targetValue > 0 &&
      isValidUnitId(candidate.unit)
    ) {
      result.push({
        id: candidate.id,
        name: candidate.name.trim(),
        targetValue: candidate.targetValue,
        unit: candidate.unit,
      });
    }
  }
  return result;
}

function sanitizeCompletion(raw: unknown, sessionId: string): QuestCompletionRecord | undefined {
  if (!raw || typeof raw !== 'object') {
    return undefined;
  }
  const candidate = raw as Partial<QuestCompletionRecord>;
  if (
    typeof candidate.completedDate !== 'string' ||
    !isValidDateKey(candidate.completedDate) ||
    typeof candidate.completedAt !== 'string' ||
    !Array.isArray(candidate.results) ||
    !candidate.xpBreakdown ||
    typeof candidate.xpBreakdown !== 'object'
  ) {
    return undefined;
  }

  const results: ExerciseActualResult[] = [];
  for (const r of candidate.results) {
    if (!r || typeof r !== 'object') continue;
    const item = r as Partial<ExerciseActualResult>;
    if (
      typeof item.exerciseId === 'string' &&
      typeof item.exerciseName === 'string' &&
      typeof item.targetValue === 'number' &&
      typeof item.actualValue === 'number' &&
      isValidUnitId(item.unit) &&
      typeof item.ratio === 'number' &&
      typeof item.xpEarned === 'number'
    ) {
      results.push({
        exerciseId: item.exerciseId,
        exerciseName: item.exerciseName,
        targetValue: item.targetValue,
        actualValue: item.actualValue,
        unit: item.unit,
        ratio: item.ratio,
        xpEarned: item.xpEarned,
      });
    }
  }

  const xp = candidate.xpBreakdown;
  if (
    typeof xp.baseXp !== 'number' ||
    typeof xp.exerciseXp !== 'number' ||
    typeof xp.fullCompletionBonus !== 'number' ||
    typeof xp.allTargetsMet !== 'boolean' ||
    typeof xp.totalXp !== 'number'
  ) {
    return undefined;
  }

  return {
    sessionId,
    completedDate: candidate.completedDate,
    completedAt: candidate.completedAt,
    results,
    xpBreakdown: {
      baseXp: xp.baseXp,
      exerciseXp: xp.exerciseXp,
      fullCompletionBonus: xp.fullCompletionBonus,
      allTargetsMet: xp.allTargetsMet,
      totalXp: xp.totalXp,
    },
    ...(candidate.lootEligible === true ? { lootEligible: true } : {}),
  };
}

function sanitizeSessions(raw: unknown): WorkoutSession[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const sessions: WorkoutSession[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<WorkoutSession>;
    const exercises = sanitizeExercises(candidate.exercises);
    if (
      typeof candidate.id !== 'string' ||
      candidate.id.trim().length === 0 ||
      typeof candidate.title !== 'string' ||
      candidate.title.trim().length < 2 ||
      typeof candidate.scheduledDate !== 'string' ||
      !isValidDateKey(candidate.scheduledDate) ||
      exercises.length === 0
    ) {
      continue;
    }

    const status = candidate.status === 'completed' ? 'completed' : 'planned';
    const completion =
      status === 'completed' ? sanitizeCompletion(candidate.completion, candidate.id) : undefined;

    sessions.push({
      id: candidate.id,
      title: candidate.title.trim(),
      scheduledDate: candidate.scheduledDate,
      exercises,
      status: completion ? 'completed' : 'planned',
      createdAt:
        typeof candidate.createdAt === 'string' ? candidate.createdAt : new Date().toISOString(),
      updatedAt:
        typeof candidate.updatedAt === 'string' ? candidate.updatedAt : new Date().toISOString(),
      ...(completion ? { completion } : {}),
    });
  }
  return sessions;
}

function sanitizeLedger(raw: unknown): XpLedgerEntry[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const entries: XpLedgerEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<XpLedgerEntry>;
    if (
      typeof candidate.sessionId === 'string' &&
      candidate.sessionId.trim().length > 0 &&
      typeof candidate.sessionTitle === 'string' &&
      typeof candidate.completedDate === 'string' &&
      isValidDateKey(candidate.completedDate) &&
      typeof candidate.completedAt === 'string' &&
      typeof candidate.xpAwarded === 'number' &&
      Number.isFinite(candidate.xpAwarded) &&
      candidate.xpAwarded >= 0
    ) {
      entries.push({
        sessionId: candidate.sessionId,
        sessionTitle: candidate.sessionTitle,
        completedDate: candidate.completedDate,
        completedAt: candidate.completedAt,
        xpAwarded: candidate.xpAwarded,
      });
    }
  }
  return entries;
}

export function loadPhase2State(
  storage: StorageLike | null = getDefaultStorage(),
): Phase2State {
  if (!storage) {
    return createEmptyPhase2State();
  }
  try {
    const raw = storage.getItem(PHASE2_STORAGE_KEY);
    if (!raw) {
      return createEmptyPhase2State();
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return createEmptyPhase2State();
    }
    const candidate = parsed as Partial<Phase2State>;
    if (candidate.version !== 1) {
      return createEmptyPhase2State();
    }

    const sessions = sanitizeSessions(candidate.sessions);
    const xpLedger = sanitizeLedger(candidate.xpLedger);
    return reconcilePhase2State({
      version: 1,
      sessions,
      xpLedger,
      totalXp: 0,
    });
  } catch {
    return createEmptyPhase2State();
  }
}

export function savePhase2State(
  state: Phase2State,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  if (!storage) {
    return false;
  }
  try {
    const reconciled = reconcilePhase2State(state);
    storage.setItem(PHASE2_STORAGE_KEY, JSON.stringify(reconciled));
    return true;
  } catch {
    return false;
  }
}

const STORAGE_WRITE_ERROR_MESSAGE =
  'Không thể lưu dữ liệu vào bộ nhớ trình duyệt (bộ nhớ đầy hoặc bị chặn). Vui lòng thử lại.';

/**
 * Read-before-write atomic storage helpers.
 * Always reads latest persisted state from storage before mutating, preventing stale tabs
 * from overwriting concurrent changes or double-awarding XP for an already-completed quest.
 * If persistence fails (e.g. QuotaExceededError), returns a rejected outcome with the
 * previous persisted snapshot intact so UI never reports false success or XP.
 */
export function createSessionInStorage(
  draft: WorkoutSessionDraft,
  storage: StorageLike | null = getDefaultStorage(),
  nowIso: string = new Date().toISOString(),
): SessionMutationOutcome {
  const latest = loadPhase2State(storage);
  const outcome = createSessionInState(latest, draft, nowIso);
  if (outcome.status === 'ok') {
    if (!savePhase2State(outcome.state, storage)) {
      return {
        status: 'rejected',
        state: latest,
        message: STORAGE_WRITE_ERROR_MESSAGE,
      };
    }
  }
  return outcome;
}

export function updateSessionInStorage(
  sessionId: string,
  draft: WorkoutSessionDraft,
  storage: StorageLike | null = getDefaultStorage(),
  nowIso: string = new Date().toISOString(),
): SessionMutationOutcome {
  const latest = loadPhase2State(storage);
  const outcome = updateSessionInState(latest, sessionId, draft, nowIso);
  if (outcome.status === 'ok') {
    if (!savePhase2State(outcome.state, storage)) {
      return {
        status: 'rejected',
        state: latest,
        message: STORAGE_WRITE_ERROR_MESSAGE,
      };
    }
  }
  return outcome;
}

export function rescheduleSessionInStorage(
  sessionId: string,
  newDateKey: string,
  storage: StorageLike | null = getDefaultStorage(),
  nowIso: string = new Date().toISOString(),
): SessionMutationOutcome {
  const latest = loadPhase2State(storage);
  const outcome = rescheduleSessionInState(latest, sessionId, newDateKey, nowIso);
  if (outcome.status === 'ok') {
    if (!savePhase2State(outcome.state, storage)) {
      return {
        status: 'rejected',
        state: latest,
        message: STORAGE_WRITE_ERROR_MESSAGE,
      };
    }
  }
  return outcome;
}

export function completeQuestInStorage(
  sessionId: string,
  inputs: QuestInputDraft,
  todayKey: string,
  storage: StorageLike | null = getDefaultStorage(),
  completedAt: string = new Date().toISOString(),
  lootEligible?: boolean,
): CompleteQuestOutcome {
  const latest = loadPhase2State(storage);
  const outcome = completeQuestInState(latest, sessionId, inputs, todayKey, completedAt, lootEligible);
  if (outcome.status === 'completed') {
    if (!savePhase2State(outcome.state, storage)) {
      return {
        status: 'rejected',
        state: latest,
        awardedXp: 0,
        message: STORAGE_WRITE_ERROR_MESSAGE,
      };
    }
  }
  return outcome;
}
