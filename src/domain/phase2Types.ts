export type ExerciseUnitId =
  | 'reps'
  | 'seconds'
  | 'minutes'
  | 'km'
  | 'meters'
  | 'sets';

export interface ExerciseUnitMeta {
  id: ExerciseUnitId;
  label: string;
  shortLabel: string;
  integerOnly: boolean;
  max: number;
  step: number;
  placeholder: string;
}

export interface WorkoutExercise {
  id: string;
  name: string;
  targetValue: number;
  unit: ExerciseUnitId;
}

export interface WorkoutExerciseDraft {
  id: string;
  name: string;
  targetValue: string;
  unit: ExerciseUnitId;
}

export interface WorkoutSessionDraft {
  title: string;
  scheduledDate: string;
  exercises: WorkoutExerciseDraft[];
}

export interface ExerciseActualResult {
  exerciseId: string;
  exerciseName: string;
  targetValue: number;
  actualValue: number;
  unit: ExerciseUnitId;
  ratio: number;
  xpEarned: number;
}

export interface XpCalculationResult {
  baseXp: number;
  exerciseXp: number;
  fullCompletionBonus: number;
  allTargetsMet: boolean;
  totalXp: number;
}

export interface QuestCompletionRecord {
  sessionId: string;
  completedDate: string;
  completedAt: string;
  results: ExerciseActualResult[];
  xpBreakdown: XpCalculationResult;
  /** Optional Phase 3+ marker persisted atomically with Quest XP; absent on legacy Phase 2 records. */
  lootEligible?: boolean;
}

export type WorkoutSessionStatus = 'planned' | 'completed';

export interface WorkoutSession {
  id: string;
  title: string;
  scheduledDate: string;
  exercises: WorkoutExercise[];
  status: WorkoutSessionStatus;
  createdAt: string;
  updatedAt: string;
  completion?: QuestCompletionRecord;
}

export interface XpLedgerEntry {
  sessionId: string;
  sessionTitle: string;
  completedDate: string;
  completedAt: string;
  xpAwarded: number;
}

export interface Phase2State {
  version: 1;
  sessions: WorkoutSession[];
  xpLedger: XpLedgerEntry[];
  totalXp: number;
}

export interface SessionExerciseDraftError {
  name?: string;
  targetValue?: string;
  unit?: string;
}

export interface SessionValidationErrors {
  title?: string;
  scheduledDate?: string;
  exercises?: string;
  exerciseRows?: Record<string, SessionExerciseDraftError>;
}

export interface SessionValidationResult {
  isValid: boolean;
  errors: SessionValidationErrors;
  parsed?: {
    title: string;
    scheduledDate: string;
    exercises: WorkoutExercise[];
  };
}

export type QuestInputDraft = Record<string, string>;

export interface QuestValidationResult {
  isValid: boolean;
  formError?: string;
  fieldErrors: Record<string, string>;
  parsedResults?: ExerciseActualResult[];
  xpBreakdown?: XpCalculationResult;
}

export interface LevelProgress {
  level: number;
  totalXp: number;
  xpInLevel: number;
  xpPerLevel: number;
  progressPercent: number;
}

export type CompleteQuestOutcome =
  | {
      status: 'completed';
      state: Phase2State;
      session: WorkoutSession;
      awardedXp: number;
    }
  | {
      status: 'already_completed';
      state: Phase2State;
      session: WorkoutSession;
      awardedXp: 0;
      message: string;
    }
  | {
      status: 'rejected';
      state: Phase2State;
      awardedXp: 0;
      message: string;
      fieldErrors?: Record<string, string>;
    };

export type SessionMutationOutcome =
  | {
      status: 'ok';
      state: Phase2State;
      session: WorkoutSession;
    }
  | {
      status: 'rejected';
      state: Phase2State;
      message: string;
      errors?: SessionValidationErrors;
    };
