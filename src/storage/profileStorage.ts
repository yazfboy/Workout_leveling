import { calculateCharacterStats } from '../domain/statsEngine';
import type {
  AssessmentInput,
  HunterProfile,
  ProfileDraft,
  SavedHunterRecord,
} from '../domain/types';
import { validateProfileDraft } from '../domain/validation';

export const STORAGE_KEY = 'workout_leveling_phase1_v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null;
  }
  return window.localStorage;
}

export function recordToDraft(record: SavedHunterRecord): ProfileDraft {
  return {
    displayName: record.profile.displayName,
    goal: record.profile.goal,
    muscleGroups: [...record.profile.muscleGroups],
    equipment: [...record.profile.equipment],
    assessment: {
      pushupsReps: String(record.assessment.pushupsReps),
      squatsReps: String(record.assessment.squatsReps),
      plankSeconds: String(record.assessment.plankSeconds),
      runDistanceKm: String(record.assessment.runDistanceKm),
      runDurationMinutes: String(record.assessment.runDurationMinutes),
    },
  };
}

export function createHunterRecord(
  profile: HunterProfile,
  assessment: AssessmentInput,
  savedAt: string = new Date().toISOString(),
): SavedHunterRecord {
  const stats = calculateCharacterStats(assessment);
  return {
    version: 1,
    savedAt,
    profile,
    assessment,
    stats,
  };
}

export function saveHunterRecord(
  record: SavedHunterRecord,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  if (!storage) {
    return false;
  }
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function loadHunterRecord(
  storage: StorageLike | null = getDefaultStorage(),
): SavedHunterRecord | null {
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }
    const candidate = parsed as Partial<SavedHunterRecord>;
    if (candidate.version !== 1 || !candidate.profile || !candidate.assessment) {
      return null;
    }

    const draft: ProfileDraft = {
      displayName: String(candidate.profile.displayName ?? ''),
      goal: candidate.profile.goal ?? '',
      muscleGroups: Array.isArray(candidate.profile.muscleGroups)
        ? candidate.profile.muscleGroups
        : [],
      equipment: Array.isArray(candidate.profile.equipment)
        ? candidate.profile.equipment
        : [],
      assessment: {
        pushupsReps: String(candidate.assessment.pushupsReps ?? ''),
        squatsReps: String(candidate.assessment.squatsReps ?? ''),
        plankSeconds: String(candidate.assessment.plankSeconds ?? ''),
        runDistanceKm: String(candidate.assessment.runDistanceKm ?? ''),
        runDurationMinutes: String(candidate.assessment.runDurationMinutes ?? ''),
      },
    };

    const validation = validateProfileDraft(draft);
    if (!validation.isValid || !validation.parsed) {
      return null;
    }

    // Recompute stats deterministically so Web & Android always stay consistent
    const stats = calculateCharacterStats(validation.parsed.assessment);
    return {
      version: 1,
      savedAt: typeof candidate.savedAt === 'string' ? candidate.savedAt : new Date().toISOString(),
      profile: validation.parsed.profile,
      assessment: validation.parsed.assessment,
      stats,
    };
  } catch {
    return null;
  }
}

export function clearHunterRecord(
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage removal errors in restricted environments
  }
}
