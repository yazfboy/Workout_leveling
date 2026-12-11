import { classifySessionDate, isValidDateKey } from './dateUtils';
import { EXERCISE_UNIT_MAP, XP_RULES } from './phase2Constants';
import type {
  CompleteQuestOutcome,
  ExerciseActualResult,
  ExerciseUnitId,
  LevelProgress,
  Phase2State,
  QuestCompletionRecord,
  QuestInputDraft,
  QuestValidationResult,
  SessionExerciseDraftError,
  SessionMutationOutcome,
  SessionValidationErrors,
  SessionValidationResult,
  WorkoutExercise,
  WorkoutSession,
  WorkoutSessionDraft,
  XpCalculationResult,
  XpLedgerEntry,
} from './phase2Types';

export function createEmptyPhase2State(): Phase2State {
  return {
    version: 1,
    sessions: [],
    xpLedger: [],
    totalXp: 0,
  };
}

let fallbackCounter = 0;

export function generateEntityId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  fallbackCounter += 1;
  return `${prefix}_${Date.now()}_${fallbackCounter}`;
}

export function isValidUnitId(unit: unknown): unit is ExerciseUnitId {
  return typeof unit === 'string' && Object.prototype.hasOwnProperty.call(EXERCISE_UNIT_MAP, unit);
}

export function parsePositiveNumber(
  raw: string,
  unit: ExerciseUnitId,
  fieldLabel: string,
): { value?: number; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { error: `Vui lòng nhập ${fieldLabel}.` };
  }

  const normalized = trimmed.replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return { error: `${fieldLabel} phải là một số hợp lệ.` };
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) {
    return { error: `${fieldLabel} không hợp lệ.` };
  }

  if (parsed <= 0) {
    return { error: `${fieldLabel} phải lớn hơn 0.` };
  }

  const unitMeta = EXERCISE_UNIT_MAP[unit];
  if (unitMeta.integerOnly && !Number.isInteger(parsed)) {
    return { error: `${fieldLabel} với đơn vị "${unitMeta.shortLabel}" phải là số nguyên dương.` };
  }

  if (parsed > unitMeta.max) {
    return { error: `${fieldLabel} tối đa là ${unitMeta.max} ${unitMeta.shortLabel}.` };
  }

  const rounded = Math.round(parsed * 100) / 100;
  if (rounded <= 0) {
    return {
      error: `${fieldLabel} với đơn vị "${unitMeta.shortLabel}" phải tối thiểu là 0.01.`,
    };
  }

  return { value: rounded };
}

export function validateSessionDraft(draft: WorkoutSessionDraft): SessionValidationResult {
  const errors: SessionValidationErrors = {};
  const trimmedTitle = draft.title.trim();

  if (!trimmedTitle) {
    errors.title = 'Vui lòng nhập tên buổi tập.';
  } else if (trimmedTitle.length < 2 || trimmedTitle.length > 60) {
    errors.title = 'Tên buổi tập cần từ 2 đến 60 ký tự.';
  }

  const trimmedDate = draft.scheduledDate.trim();
  if (!trimmedDate) {
    errors.scheduledDate = 'Vui lòng chọn ngày tập.';
  } else if (!isValidDateKey(trimmedDate)) {
    errors.scheduledDate = 'Ngày tập không hợp lệ (định dạng YYYY-MM-DD).';
  }

  if (!Array.isArray(draft.exercises) || draft.exercises.length === 0) {
    errors.exercises = 'Buổi tập cần ít nhất 1 bài tập với chỉ tiêu và đơn vị.';
  }

  const parsedExercises: WorkoutExercise[] = [];
  const rowErrors: Record<string, SessionExerciseDraftError> = {};

  for (const row of draft.exercises ?? []) {
    const rowErr: SessionExerciseDraftError = {};
    const trimmedName = row.name.trim();

    if (!trimmedName) {
      rowErr.name = 'Vui lòng nhập tên bài tập.';
    } else if (trimmedName.length < 2 || trimmedName.length > 60) {
      rowErr.name = 'Tên bài tập cần từ 2 đến 60 ký tự.';
    }

    if (!isValidUnitId(row.unit)) {
      rowErr.unit = 'Đơn vị bài tập không hợp lệ.';
    } else {
      const targetParsed = parsePositiveNumber(row.targetValue, row.unit, 'Chỉ tiêu');
      if (targetParsed.error) {
        rowErr.targetValue = targetParsed.error;
      } else if (!rowErr.name && targetParsed.value !== undefined) {
        parsedExercises.push({
          id: row.id || generateEntityId('ex'),
          name: trimmedName,
          targetValue: targetParsed.value,
          unit: row.unit,
        });
      }
    }

    if (rowErr.name || rowErr.targetValue || rowErr.unit) {
      rowErrors[row.id] = rowErr;
    }
  }

  if (Object.keys(rowErrors).length > 0) {
    errors.exerciseRows = rowErrors;
  }

  const hasErrors =
    Boolean(errors.title) ||
    Boolean(errors.scheduledDate) ||
    Boolean(errors.exercises) ||
    Boolean(errors.exerciseRows && Object.keys(errors.exerciseRows).length > 0);

  if (hasErrors) {
    return { isValid: false, errors };
  }

  return {
    isValid: true,
    errors: {},
    parsed: {
      title: trimmedTitle,
      scheduledDate: trimmedDate,
      exercises: parsedExercises,
    },
  };
}

export function calculateExerciseXp(actualValue: number, targetValue: number): number {
  if (targetValue <= 0 || actualValue <= 0) {
    return 0;
  }
  const ratio = actualValue / targetValue;
  if (ratio >= 1) {
    return XP_RULES.exerciseFullTargetXp;
  }
  if (ratio >= 0.5) {
    return XP_RULES.exerciseHalfTargetXp;
  }
  return XP_RULES.exerciseMinimalXp;
}

export function calculateQuestXp(results: ExerciseActualResult[]): XpCalculationResult {
  const baseXp = XP_RULES.baseQuestXp;
  const exerciseXp = results.reduce((sum, item) => sum + item.xpEarned, 0);
  const allTargetsMet =
    results.length > 0 && results.every((item) => item.actualValue >= item.targetValue);
  const fullCompletionBonus = allTargetsMet ? XP_RULES.fullCompletionBonusXp : 0;
  const totalXp = baseXp + exerciseXp + fullCompletionBonus;

  return {
    baseXp,
    exerciseXp,
    fullCompletionBonus,
    allTargetsMet,
    totalXp,
  };
}

export function calculateLevelProgress(totalXp: number): LevelProgress {
  const safeXp = Math.max(0, Math.floor(totalXp));
  const xpPerLevel = XP_RULES.xpPerLevel;
  const level = 1 + Math.floor(safeXp / xpPerLevel);
  const xpInLevel = safeXp % xpPerLevel;
  const progressPercent = Math.round((xpInLevel / xpPerLevel) * 100);

  return {
    level,
    totalXp: safeXp,
    xpInLevel,
    xpPerLevel,
    progressPercent,
  };
}

export function validateQuestSubmission(
  session: WorkoutSession,
  inputs: QuestInputDraft,
  todayKey: string,
): QuestValidationResult {
  if (session.status === 'completed') {
    return {
      isValid: false,
      formError: 'Quest này đã được hoàn thành trước đó — XP chỉ thưởng một lần.',
      fieldErrors: {},
    };
  }

  const relation = classifySessionDate(session.scheduledDate, todayKey);
  if (relation !== 'today') {
    return {
      isValid: false,
      formError:
        relation === 'past'
          ? 'Buổi tập đã quá hạn. Hãy dời buổi tập về hôm nay để mở quest và nhập kết quả.'
          : 'Buổi tập thuộc ngày tương lai. Chỉ buổi đến ngày hôm nay mới có thể hoàn thành quest.',
      fieldErrors: {},
    };
  }

  const fieldErrors: Record<string, string> = {};
  const parsedResults: ExerciseActualResult[] = [];

  for (const exercise of session.exercises) {
    const raw = inputs[exercise.id] ?? '';
    const parsed = parsePositiveNumber(raw, exercise.unit, 'Kết quả thực tế');
    if (parsed.error || parsed.value === undefined) {
      fieldErrors[exercise.id] = parsed.error ?? 'Vui lòng nhập kết quả hợp lệ.';
    } else {
      const ratio = Math.round((parsed.value / exercise.targetValue) * 100) / 100;
      const xpEarned = calculateExerciseXp(parsed.value, exercise.targetValue);
      parsedResults.push({
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        targetValue: exercise.targetValue,
        actualValue: parsed.value,
        unit: exercise.unit,
        ratio,
        xpEarned,
      });
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      isValid: false,
      formError: 'Vui lòng kiểm tra lại các kết quả bị thiếu hoặc không hợp lệ.',
      fieldErrors,
    };
  }

  const xpBreakdown = calculateQuestXp(parsedResults);
  return {
    isValid: true,
    fieldErrors: {},
    parsedResults,
    xpBreakdown,
  };
}

export function reconcilePhase2State(state: Phase2State): Phase2State {
  const sessionMap = new Map<string, WorkoutSession>();
  for (const session of state.sessions) {
    const existing = sessionMap.get(session.id);
    if (!existing) {
      sessionMap.set(session.id, session);
    } else if (existing.status !== 'completed' && session.status === 'completed') {
      sessionMap.set(session.id, session);
    }
  }

  const ledgerMap = new Map<string, XpLedgerEntry>();
  for (const entry of state.xpLedger) {
    if (!ledgerMap.has(entry.sessionId)) {
      ledgerMap.set(entry.sessionId, entry);
    }
  }

  const xpLedger = Array.from(ledgerMap.values());
  const totalXp = xpLedger.reduce((sum, entry) => sum + entry.xpAwarded, 0);

  return {
    version: 1,
    sessions: Array.from(sessionMap.values()),
    xpLedger,
    totalXp,
  };
}

export function createSessionInState(
  state: Phase2State,
  draft: WorkoutSessionDraft,
  nowIso: string = new Date().toISOString(),
  customId?: string,
): SessionMutationOutcome {
  const validation = validateSessionDraft(draft);
  if (!validation.isValid || !validation.parsed) {
    return {
      status: 'rejected',
      state,
      message: 'Không thể tạo buổi tập: vui lòng kiểm tra các trường báo lỗi.',
      errors: validation.errors,
    };
  }

  const session: WorkoutSession = {
    id: customId ?? generateEntityId('sess'),
    title: validation.parsed.title,
    scheduledDate: validation.parsed.scheduledDate,
    exercises: validation.parsed.exercises,
    status: 'planned',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const nextState = reconcilePhase2State({
    ...state,
    sessions: [...state.sessions, session],
  });

  return { status: 'ok', state: nextState, session };
}

export function updateSessionInState(
  state: Phase2State,
  sessionId: string,
  draft: WorkoutSessionDraft,
  nowIso: string = new Date().toISOString(),
): SessionMutationOutcome {
  const existing = state.sessions.find((s) => s.id === sessionId);
  if (!existing) {
    return {
      status: 'rejected',
      state,
      message: 'Không tìm thấy buổi tập cần chỉnh sửa.',
    };
  }

  const alreadyRewarded = state.xpLedger.some((e) => e.sessionId === sessionId);
  if (existing.status === 'completed' || alreadyRewarded) {
    return {
      status: 'rejected',
      state,
      message: 'Buổi tập đã hoàn thành được giữ nguyên bản ghi và không thể sửa hoặc dời ngày.',
    };
  }

  const validation = validateSessionDraft(draft);
  if (!validation.isValid || !validation.parsed) {
    return {
      status: 'rejected',
      state,
      message: 'Không thể lưu thay đổi: vui lòng kiểm tra các trường báo lỗi.',
      errors: validation.errors,
    };
  }

  const updated: WorkoutSession = {
    ...existing,
    id: existing.id, // Explicitly preserve session identity
    title: validation.parsed.title,
    scheduledDate: validation.parsed.scheduledDate,
    exercises: validation.parsed.exercises,
    status: 'planned',
    updatedAt: nowIso,
  };

  const nextState = reconcilePhase2State({
    ...state,
    sessions: state.sessions.map((s) => (s.id === sessionId ? updated : s)),
  });

  return { status: 'ok', state: nextState, session: updated };
}

export function rescheduleSessionInState(
  state: Phase2State,
  sessionId: string,
  newDateKey: string,
  nowIso: string = new Date().toISOString(),
): SessionMutationOutcome {
  const existing = state.sessions.find((s) => s.id === sessionId);
  if (!existing) {
    return {
      status: 'rejected',
      state,
      message: 'Không tìm thấy buổi tập cần dời ngày.',
    };
  }

  const alreadyRewarded = state.xpLedger.some((e) => e.sessionId === sessionId);
  if (existing.status === 'completed' || alreadyRewarded) {
    return {
      status: 'rejected',
      state,
      message: 'Buổi tập đã hoàn thành không thể dời ngày.',
    };
  }

  if (!isValidDateKey(newDateKey)) {
    return {
      status: 'rejected',
      state,
      message: 'Ngày mới không hợp lệ (định dạng YYYY-MM-DD).',
    };
  }

  const updated: WorkoutSession = {
    ...existing,
    id: existing.id, // Preserve session identity
    scheduledDate: newDateKey.trim(),
    updatedAt: nowIso,
  };

  const nextState = reconcilePhase2State({
    ...state,
    sessions: state.sessions.map((s) => (s.id === sessionId ? updated : s)),
  });

  return { status: 'ok', state: nextState, session: updated };
}

export function completeQuestInState(
  state: Phase2State,
  sessionId: string,
  inputs: QuestInputDraft,
  todayKey: string,
  completedAt: string = new Date().toISOString(),
  lootEligible?: boolean,
): CompleteQuestOutcome {
  const existing = state.sessions.find((s) => s.id === sessionId);
  if (!existing) {
    return {
      status: 'rejected',
      state,
      awardedXp: 0,
      message: 'Không tìm thấy quest cần hoàn thành.',
    };
  }

  const ledgerEntry = state.xpLedger.find((e) => e.sessionId === sessionId);
  if (existing.status === 'completed' || ledgerEntry) {
    return {
      status: 'already_completed',
      state,
      session: existing,
      awardedXp: 0,
      message: 'Quest này đã được hoàn thành và nhận thưởng trước đó — XP chỉ cộng một lần.',
    };
  }

  const validation = validateQuestSubmission(existing, inputs, todayKey);
  if (!validation.isValid || !validation.parsedResults || !validation.xpBreakdown) {
    return {
      status: 'rejected',
      state,
      awardedXp: 0,
      message: validation.formError ?? 'Kết quả không hợp lệ.',
      fieldErrors: validation.fieldErrors,
    };
  }

  const completion: QuestCompletionRecord = {
    sessionId: existing.id,
    completedDate: todayKey,
    completedAt,
    results: validation.parsedResults,
    xpBreakdown: validation.xpBreakdown,
    ...(lootEligible ? { lootEligible: true } : {}),
  };

  const completedSession: WorkoutSession = {
    ...existing,
    status: 'completed',
    updatedAt: completedAt,
    completion,
  };

  const newLedgerEntry: XpLedgerEntry = {
    sessionId: existing.id,
    sessionTitle: existing.title,
    completedDate: todayKey,
    completedAt,
    xpAwarded: validation.xpBreakdown.totalXp,
  };

  const nextState = reconcilePhase2State({
    ...state,
    sessions: state.sessions.map((s) => (s.id === sessionId ? completedSession : s)),
    xpLedger: [...state.xpLedger, newLedgerEntry],
  });

  return {
    status: 'completed',
    state: nextState,
    session: completedSession,
    awardedXp: validation.xpBreakdown.totalXp,
  };
}

export function getTodayActiveQuests(
  sessions: WorkoutSession[],
  todayKey: string,
): WorkoutSession[] {
  const seen = new Set<string>();
  const result: WorkoutSession[] = [];
  for (const session of sessions) {
    if (
      session.status === 'planned' &&
      classifySessionDate(session.scheduledDate, todayKey) === 'today' &&
      !seen.has(session.id)
    ) {
      seen.add(session.id);
      result.push(session);
    }
  }
  return result;
}

export function sessionToDraft(session: WorkoutSession): WorkoutSessionDraft {
  return {
    title: session.title,
    scheduledDate: session.scheduledDate,
    exercises: session.exercises.map((ex) => ({
      id: ex.id,
      name: ex.name,
      targetValue: String(ex.targetValue),
      unit: ex.unit,
    })),
  };
}
