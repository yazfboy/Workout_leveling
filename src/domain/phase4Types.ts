import type {
  Phase2State,
  SessionValidationErrors,
  WorkoutExerciseDraft,
  WorkoutSession,
  WorkoutSessionDraft,
} from './phase2Types';
import type { EquipmentId, MuscleGroupId, TrainingGoalId } from './types';

export type SuggestionOrigin = 'web_reference' | 'ai_assistant';

/**
 * Strictly sanitized request context sent to external web lookup or AI proxy.
 * NEVER contains displayName, assessment numbers, character stats, or personal identifiers.
 */
export interface SuggestionRequestContext {
  goal: TrainingGoalId;
  muscleGroups: MuscleGroupId[];
  equipment: EquipmentId[];
  sessionDurationMinutes: number;
  sessionsPerWeek: number;
  startDate: string; // YYYY-MM-DD (local date)
}

export interface WebReferenceCitation {
  id: string;
  title: string;
  url: string;
  snippet: string;
  sourceDomain: string;
  fetchedAt: string;
}

export interface SuggestionSessionDraft extends WorkoutSessionDraft {
  localId: string;
  exercises: WorkoutExerciseDraft[];
}

export interface SuggestionDraft {
  draftId: string;
  origin: SuggestionOrigin;
  providerLabel: string;
  summary: string;
  generatedAt: string;
  references: WebReferenceCitation[];
  sessions: SuggestionSessionDraft[];
}

export interface SuggestionDraftValidationResult {
  isValid: boolean;
  formError?: string;
  sessionErrors: Record<string, SessionValidationErrors>;
  parsedSessions?: {
    localId: string;
    title: string;
    scheduledDate: string;
    exercises: WorkoutSession['exercises'];
  }[];
}

export interface ImportedDraftRecord {
  draftId: string;
  origin: SuggestionOrigin;
  importedAt: string;
  sessionIds: string[];
}

export interface Phase4State {
  version: 1;
  importedDrafts: ImportedDraftRecord[];
}

export type ImportDraftOutcome =
  | {
      status: 'imported';
      phase2State: Phase2State;
      phase4State: Phase4State;
      sessions: WorkoutSession[];
    }
  | {
      status: 'already_imported';
      phase2State: Phase2State;
      phase4State: Phase4State;
      importedSessionIds: string[];
      message: string;
    }
  | {
      status: 'rejected';
      phase2State: Phase2State;
      phase4State: Phase4State;
      message: string;
      sessionErrors?: Record<string, SessionValidationErrors>;
    };

export type SuggestionErrorCode =
  | 'not_configured'
  | 'network_error'
  | 'timeout'
  | 'rate_limited'
  | 'upstream_error'
  | 'empty_response'
  | 'invalid_schema';

export interface SuggestionServiceError {
  code: SuggestionErrorCode;
  message: string;
  retryable: boolean;
  httpStatus?: number;
}

export type SuggestionFetchOutcome =
  | {
      status: 'ok';
      draft: SuggestionDraft;
    }
  | {
      status: 'error';
      error: SuggestionServiceError;
    };

export interface AiProxyStatus {
  reachable: boolean;
  configured: boolean;
  status: 'ready' | 'not_configured' | 'unreachable';
  model?: string;
  webSourceProxy: boolean;
  message: string;
}
