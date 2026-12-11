import {
  createEmptyPhase4State,
  validateSuggestionDraftSessions,
} from '../domain/phase4Engine';
import type {
  ImportDraftOutcome,
  ImportedDraftRecord,
  Phase4State,
  SuggestionOrigin,
  SuggestionSessionDraft,
} from '../domain/phase4Types';
import type { WorkoutSession } from '../domain/phase2Types';
import { reconcilePhase2State } from '../domain/workoutEngine';
import { loadPhase2State, PHASE2_STORAGE_KEY } from './phase2Storage';
import type { StorageLike } from './profileStorage';

/**
 * Isolated storage key for Phase 4 metadata (idempotent imported draft tracking).
 * Completely separate from Phase 1, Phase 2, and Phase 3 storage keys.
 */
export const PHASE4_STORAGE_KEY = 'workout_leveling_phase4_v1';

const STORAGE_WRITE_ERROR_MESSAGE =
  'Không thể lưu bản nháp vào bộ nhớ trình duyệt (bộ nhớ đầy hoặc bị chặn). Không có thay đổi nào được ghi — vui lòng thử lại.';

function getDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null;
  }
  return window.localStorage;
}

function sanitizeImportedDrafts(raw: unknown): ImportedDraftRecord[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const seen = new Set<string>();
  const records: ImportedDraftRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<ImportedDraftRecord>;
    if (
      typeof candidate.draftId !== 'string' ||
      candidate.draftId.trim().length === 0 ||
      seen.has(candidate.draftId)
    ) {
      continue;
    }
    const origin: SuggestionOrigin =
      candidate.origin === 'ai_assistant' ? 'ai_assistant' : 'web_reference';
    const sessionIds = Array.isArray(candidate.sessionIds)
      ? candidate.sessionIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      : [];
    seen.add(candidate.draftId);
    records.push({
      draftId: candidate.draftId.trim(),
      origin,
      importedAt:
        typeof candidate.importedAt === 'string' ? candidate.importedAt : new Date().toISOString(),
      sessionIds,
    });
  }
  return records;
}

export function loadPhase4State(
  storage: StorageLike | null = getDefaultStorage(),
): Phase4State {
  if (!storage) {
    return createEmptyPhase4State();
  }
  try {
    const raw = storage.getItem(PHASE4_STORAGE_KEY);
    if (!raw) {
      return createEmptyPhase4State();
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return createEmptyPhase4State();
    }
    const candidate = parsed as Partial<Phase4State>;
    if (candidate.version !== 1) {
      return createEmptyPhase4State();
    }
    return {
      version: 1,
      importedDrafts: sanitizeImportedDrafts(candidate.importedDrafts),
    };
  } catch {
    return createEmptyPhase4State();
  }
}

export function isDraftAlreadyImported(
  draftId: string,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  const phase4 = loadPhase4State(storage);
  if (phase4.importedDrafts.some((record) => record.draftId === draftId)) {
    return true;
  }
  const phase2 = loadPhase2State(storage);
  const deterministicPrefix = `sess_d_${draftId}_`;
  return phase2.sessions.some((session) => session.id.startsWith(deterministicPrefix));
}

/**
 * Atomically validates and imports ALL sessions from a Phase 4 suggestion draft into
 * `workout_leveling_phase2_v1` exactly once per `draftId` (AC4.3).
 *
 * Guarantees:
 * - Read-before-write on both Phase 2 & Phase 4 storage (prevents stale tab double-imports).
 * - All-or-nothing validation: if ANY session is invalid, zero sessions are written.
 * - Deterministic session IDs (`sess_d_<draftId>_<index>`) + `workout_leveling_phase4_v1`
 *   registry prevent duplicate imports across double-clicks, reloads, and stale tabs.
 * - Clean rollback if `QuotaExceededError` or any storage write failure occurs on either key.
 */
export function importSuggestionDraftInStorage(
  draftId: string,
  origin: SuggestionOrigin,
  sessionDrafts: SuggestionSessionDraft[],
  storage: StorageLike | null = getDefaultStorage(),
  nowIso: string = new Date().toISOString(),
): ImportDraftOutcome {
  const trimmedDraftId = draftId.trim();
  const latestPhase2 = loadPhase2State(storage);
  const latestPhase4 = loadPhase4State(storage);

  if (!trimmedDraftId) {
    return {
      status: 'rejected',
      phase2State: latestPhase2,
      phase4State: latestPhase4,
      message: 'Thiếu mã định danh bản nháp (draftId).',
    };
  }

  // 1. Idempotency check against both Phase 4 registry and Phase 2 deterministic session IDs
  const existingRecord = latestPhase4.importedDrafts.find(
    (entry) => entry.draftId === trimmedDraftId,
  );
  const deterministicPrefix = `sess_d_${trimmedDraftId}_`;
  const existingPhase2Matches = latestPhase2.sessions
    .filter((session) => session.id.startsWith(deterministicPrefix))
    .map((session) => session.id);

  if (existingRecord || existingPhase2Matches.length > 0) {
    return {
      status: 'already_imported',
      phase2State: latestPhase2,
      phase4State: latestPhase4,
      importedSessionIds: existingRecord?.sessionIds ?? existingPhase2Matches,
      message: 'Bản nháp này đã được lưu vào lịch trước đó — mỗi bản nháp chỉ lưu đúng một lần.',
    };
  }

  // 2. All-or-nothing validation through Phase 2 validateSessionDraft
  const validation = validateSuggestionDraftSessions(sessionDrafts);
  if (!validation.isValid || !validation.parsedSessions) {
    return {
      status: 'rejected',
      phase2State: latestPhase2,
      phase4State: latestPhase4,
      message:
        validation.formError ??
        'Không thể lưu bản nháp: có buổi tập chưa hợp lệ. Hãy kiểm tra lại tất cả các buổi.',
      sessionErrors: validation.sessionErrors,
    };
  }

  if (!storage) {
    return {
      status: 'rejected',
      phase2State: latestPhase2,
      phase4State: latestPhase4,
      message: STORAGE_WRITE_ERROR_MESSAGE,
    };
  }

  // 3. Build deterministic WorkoutSessions & next states
  const newSessions: WorkoutSession[] = validation.parsedSessions.map((parsed, idx) => ({
    id: `${deterministicPrefix}${idx + 1}`,
    title: parsed.title,
    scheduledDate: parsed.scheduledDate,
    exercises: parsed.exercises,
    status: 'planned',
    createdAt: nowIso,
    updatedAt: nowIso,
  }));

  const nextPhase2 = reconcilePhase2State({
    ...latestPhase2,
    sessions: [...latestPhase2.sessions, ...newSessions],
  });

  const nextPhase4: Phase4State = {
    version: 1,
    importedDrafts: [
      ...latestPhase4.importedDrafts,
      {
        draftId: trimmedDraftId,
        origin,
        importedAt: nowIso,
        sessionIds: newSessions.map((s) => s.id),
      },
    ],
  };

  // 4. Atomic write with rollback on QuotaExceededError or partial failure
  const previousRawPhase4 = safeReadRaw(storage, PHASE4_STORAGE_KEY);

  try {
    storage.setItem(PHASE4_STORAGE_KEY, JSON.stringify(nextPhase4));
  } catch {
    return {
      status: 'rejected',
      phase2State: latestPhase2,
      phase4State: latestPhase4,
      message: STORAGE_WRITE_ERROR_MESSAGE,
    };
  }

  try {
    storage.setItem(PHASE2_STORAGE_KEY, JSON.stringify(nextPhase2));
  } catch {
    // Rollback Phase 4 registry so draftId is NOT falsely marked imported
    try {
      if (previousRawPhase4 === null) {
        storage.removeItem(PHASE4_STORAGE_KEY);
      } else {
        storage.setItem(PHASE4_STORAGE_KEY, previousRawPhase4);
      }
    } catch {
      // Best-effort rollback if storage is completely locked
    }
    return {
      status: 'rejected',
      phase2State: latestPhase2,
      phase4State: latestPhase4,
      message: STORAGE_WRITE_ERROR_MESSAGE,
    };
  }

  return {
    status: 'imported',
    phase2State: nextPhase2,
    phase4State: nextPhase4,
    sessions: newSessions,
  };
}

function safeReadRaw(storage: StorageLike, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}
