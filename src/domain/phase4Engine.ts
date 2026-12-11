import { EQUIPMENT_OPTIONS, MUSCLE_GROUPS, TRAINING_GOALS } from './constants';
import { addDaysToDateKey, formatLocalDateKey, isValidDateKey } from './dateUtils';
import type { ExerciseUnitId, SessionValidationErrors, WorkoutExerciseDraft } from './phase2Types';
import type {
  Phase4State,
  SuggestionDraft,
  SuggestionDraftValidationResult,
  SuggestionOrigin,
  SuggestionRequestContext,
  SuggestionSessionDraft,
  WebReferenceCitation,
} from './phase4Types';
import type { EquipmentId, HunterProfile, MuscleGroupId, TrainingGoalId } from './types';
import { generateEntityId, isValidUnitId, validateSessionDraft } from './workoutEngine';

const VALID_GOALS = new Set<TrainingGoalId>(TRAINING_GOALS.map((g) => g.id));
const VALID_MUSCLES = new Set<MuscleGroupId>(MUSCLE_GROUPS.map((m) => m.id));
const VALID_EQUIPMENT = new Set<EquipmentId>(EQUIPMENT_OPTIONS.map((e) => e.id));

export const ALLOWED_DURATION_OPTIONS = [25, 35, 45, 60, 75] as const;
export const ALLOWED_SESSIONS_PER_WEEK = [1, 2, 3, 4, 5, 6, 7] as const;

const WEEKLY_DAY_OFFSETS: Record<number, readonly number[]> = {
  1: [0],
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 5],
  5: [0, 1, 2, 4, 5],
  6: [0, 1, 2, 3, 4, 5],
  7: [0, 1, 2, 3, 4, 5, 6],
};

/**
 * Returns N strictly distinct day offsets within [0..6] (a 7-day window starting from startDate).
 * Prevents 5–7 sessions/week from overflowing past the 7-day week while keeping spacing balanced.
 */
export function buildWeeklyDayOffsets(sessionsPerWeek: number): number[] {
  const clamped = Math.min(7, Math.max(1, Math.round(sessionsPerWeek)));
  return [...(WEEKLY_DAY_OFFSETS[clamped] ?? WEEKLY_DAY_OFFSETS[3])];
}

export function createEmptyPhase4State(): Phase4State {
  return {
    version: 1,
    importedDrafts: [],
  };
}

/**
 * Strictly validates that a URL uses the https:// scheme and has a real hostname.
 * Blocks http://, javascript:, data:, file:, relative paths, or malformed strings.
 */
export function isSafeHttpsUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') {
    return false;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return false;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Extracts clean hostname from a validated HTTPS URL.
 */
export function extractDomainFromHttpsUrl(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

/**
 * Strips HTML tags and normalizes whitespace from search snippets.
 */
export function sanitizeSnippetText(raw: unknown): string {
  if (typeof raw !== 'string') {
    return '';
  }
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 260);
}

/**
 * Sanitizes an array of candidate references, keeping only real https:// links with titles.
 * Never invents URLs.
 */
export function sanitizeWebReferences(
  rawList: unknown,
  fetchedAt: string = new Date().toISOString(),
): WebReferenceCitation[] {
  if (!Array.isArray(rawList)) {
    return [];
  }
  const seenUrls = new Set<string>();
  const result: WebReferenceCitation[] = [];

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<WebReferenceCitation>;
    if (!isSafeHttpsUrl(candidate.url)) continue;
    const normalizedUrl = candidate.url.trim();
    if (seenUrls.has(normalizedUrl)) continue;
    const title = typeof candidate.title === 'string' ? candidate.title.trim().slice(0, 120) : '';
    if (!title) continue;

    seenUrls.add(normalizedUrl);
    result.push({
      id:
        typeof candidate.id === 'string' && candidate.id.trim().length > 0
          ? candidate.id.trim()
          : generateEntityId('ref'),
      title,
      url: normalizedUrl,
      snippet: sanitizeSnippetText(candidate.snippet ?? ''),
      sourceDomain:
        typeof candidate.sourceDomain === 'string' && candidate.sourceDomain.trim().length > 0
          ? candidate.sourceDomain.trim().toLowerCase()
          : extractDomainFromHttpsUrl(normalizedUrl),
      fetchedAt: typeof candidate.fetchedAt === 'string' ? candidate.fetchedAt : fetchedAt,
    });
  }
  return result;
}

/**
 * Builds a strictly whitelisted, zero-PII suggestion context from an optional Phase 1 profile
 * and user overrides. Never copies displayName, assessment, stats, or savedAt.
 */
export function buildSanitizedSuggestionContext(
  profile: HunterProfile | null | undefined,
  overrides?: Partial<SuggestionRequestContext>,
  todayKey: string = formatLocalDateKey(),
): SuggestionRequestContext {
  const rawGoal = overrides?.goal ?? profile?.goal ?? 'hybrid';
  const goal: TrainingGoalId = VALID_GOALS.has(rawGoal) ? rawGoal : 'hybrid';

  const rawMuscles = overrides?.muscleGroups ?? profile?.muscleGroups ?? ['full_body'];
  const muscleGroups = Array.from(
    new Set(rawMuscles.filter((m): m is MuscleGroupId => VALID_MUSCLES.has(m))),
  );
  if (muscleGroups.length === 0) {
    muscleGroups.push('full_body');
  }

  const rawEquipment = overrides?.equipment ?? profile?.equipment ?? ['none'];
  const equipment = Array.from(
    new Set(rawEquipment.filter((e): e is EquipmentId => VALID_EQUIPMENT.has(e))),
  );
  if (equipment.length === 0) {
    equipment.push('none');
  }

  const rawDuration = overrides?.sessionDurationMinutes ?? 45;
  const sessionDurationMinutes =
    typeof rawDuration === 'number' && Number.isFinite(rawDuration)
      ? Math.min(120, Math.max(15, Math.round(rawDuration)))
      : 45;

  const rawCount = overrides?.sessionsPerWeek ?? 3;
  const sessionsPerWeek =
    typeof rawCount === 'number' && Number.isFinite(rawCount)
      ? Math.min(7, Math.max(1, Math.round(rawCount)))
      : 3;

  const rawStartDate = overrides?.startDate ?? todayKey;
  const startDate = isValidDateKey(rawStartDate) ? rawStartDate.trim() : todayKey;

  return {
    goal,
    muscleGroups,
    equipment,
    sessionDurationMinutes,
    sessionsPerWeek,
    startDate,
  };
}

/**
 * Validates every session in a SuggestionDraft using the exact Phase 2 validateSessionDraft schema.
 * All-or-nothing: if even 1 session has an error, isValid is false and saving is blocked.
 */
export function validateSuggestionDraftSessions(
  sessions: SuggestionSessionDraft[],
): SuggestionDraftValidationResult {
  if (!Array.isArray(sessions) || sessions.length === 0) {
    return {
      isValid: false,
      formError: 'Bản nháp cần ít nhất 1 buổi tập hợp lệ trước khi lưu vào lịch.',
      sessionErrors: {},
    };
  }

  const sessionErrors: Record<string, SessionValidationErrors> = {};
  const parsedSessions: NonNullable<SuggestionDraftValidationResult['parsedSessions']> = [];

  for (const session of sessions) {
    const result = validateSessionDraft(session);
    if (!result.isValid || !result.parsed) {
      sessionErrors[session.localId] = result.errors;
    } else {
      parsedSessions.push({
        localId: session.localId,
        title: result.parsed.title,
        scheduledDate: result.parsed.scheduledDate,
        exercises: result.parsed.exercises,
      });
    }
  }

  if (Object.keys(sessionErrors).length > 0) {
    return {
      isValid: false,
      formError:
        'Có buổi tập trong bản nháp chưa hợp lệ. Hãy sửa tất cả lỗi báo đỏ trước khi lưu (lưu nguyên tử toàn bộ bản nháp).',
      sessionErrors,
    };
  }

  return {
    isValid: true,
    sessionErrors: {},
    parsedSessions,
  };
}

export interface ExternalSuggestionContract {
  sessionsPerWeek: number;
  startDate: string;
}

/**
 * Validates and normalizes an untrusted external AI/Web response payload into a safe SuggestionDraft.
 * Rejects empty, malformed, or schema-violating responses and blocks fabricated non-HTTPS links.
 * When `contract` is provided, also enforces exact session count and distinct dates within
 * the 7-day window [startDate, startDate + 6] (AC4.1 / AC4.4).
 */
export function parseExternalSuggestionPayload(
  raw: unknown,
  origin: SuggestionOrigin,
  providerLabel: string,
  fallbackStartDate: string,
  nowIso: string = new Date().toISOString(),
  contract?: ExternalSuggestionContract,
): { ok: true; draft: SuggestionDraft } | { ok: false; reason: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, reason: 'Phản hồi không phải đối tượng JSON hợp lệ.' };
  }

  const candidate = raw as {
    summary?: unknown;
    sessions?: unknown;
    references?: unknown;
  };

  if (!Array.isArray(candidate.sessions) || candidate.sessions.length === 0) {
    return { ok: false, reason: 'Phản hồi không có buổi tập nào.' };
  }

  if (candidate.sessions.length > 7) {
    return { ok: false, reason: 'Phản hồi vượt quá giới hạn tối đa 7 buổi/tuần.' };
  }

  if (contract && candidate.sessions.length !== contract.sessionsPerWeek) {
    return {
      ok: false,
      reason: `Phản hồi trả về ${candidate.sessions.length} buổi nhưng yêu cầu là ${contract.sessionsPerWeek} buổi/tuần.`,
    };
  }

  const defaultOffsets = buildWeeklyDayOffsets(candidate.sessions.length);
  const windowStart = contract?.startDate ?? fallbackStartDate;
  const windowEnd = addDaysToDateKey(windowStart, 6);
  const seenDates = new Set<string>();
  const sessions: SuggestionSessionDraft[] = [];

  for (let sIdx = 0; sIdx < candidate.sessions.length; sIdx += 1) {
    const rawSession = candidate.sessions[sIdx];
    if (!rawSession || typeof rawSession !== 'object') {
      return { ok: false, reason: `Buổi tập #${sIdx + 1} sai cấu trúc dữ liệu.` };
    }
    const s = rawSession as {
      title?: unknown;
      scheduledDate?: unknown;
      exercises?: unknown;
    };

    if (typeof s.title !== 'string' || s.title.trim().length < 2) {
      return { ok: false, reason: `Buổi tập #${sIdx + 1} thiếu tên hợp lệ.` };
    }

    const hasValidDate = typeof s.scheduledDate === 'string' && isValidDateKey(s.scheduledDate);
    if (contract && !hasValidDate) {
      return {
        ok: false,
        reason: `Buổi tập #${sIdx + 1} thiếu ngày tập YYYY-MM-DD hợp lệ.`,
      };
    }

    const scheduledDate = hasValidDate
      ? (s.scheduledDate as string).trim()
      : addDaysToDateKey(fallbackStartDate, defaultOffsets[sIdx] ?? sIdx);

    if (contract) {
      if (scheduledDate < windowStart || scheduledDate > windowEnd) {
        return {
          ok: false,
          reason: `Ngày tập ${scheduledDate} nằm ngoài khung 7 ngày (${windowStart} đến ${windowEnd}).`,
        };
      }
      if (seenDates.has(scheduledDate)) {
        return {
          ok: false,
          reason: `Phản hồi bị trùng ngày tập ${scheduledDate} trong cùng tuần gợi ý.`,
        };
      }
      seenDates.add(scheduledDate);
    }

    if (!Array.isArray(s.exercises) || s.exercises.length === 0) {
      return { ok: false, reason: `Buổi tập "${s.title.trim()}" không có bài tập nào.` };
    }

    const exercises: WorkoutExerciseDraft[] = [];
    for (let eIdx = 0; eIdx < s.exercises.length; eIdx += 1) {
      const rawEx = s.exercises[eIdx];
      if (!rawEx || typeof rawEx !== 'object') {
        return { ok: false, reason: `Bài tập #${eIdx + 1} trong buổi #${sIdx + 1} sai định dạng.` };
      }
      const ex = rawEx as {
        name?: unknown;
        targetValue?: unknown;
        unit?: unknown;
      };
      if (typeof ex.name !== 'string' || !isValidUnitId(ex.unit)) {
        return {
          ok: false,
          reason: `Bài tập #${eIdx + 1} trong buổi "${s.title.trim()}" có tên hoặc đơn vị không hợp lệ.`,
        };
      }
      const targetStr =
        typeof ex.targetValue === 'number' || typeof ex.targetValue === 'string'
          ? String(ex.targetValue)
          : '';
      exercises.push({
        id: generateEntityId('ex'),
        name: ex.name.trim(),
        targetValue: targetStr,
        unit: ex.unit,
      });
    }

    sessions.push({
      localId: generateEntityId('sugg'),
      title: s.title.trim(),
      scheduledDate,
      exercises,
    });
  }

  // Validate all sessions strictly through Phase 2 validateSessionDraft
  const validation = validateSuggestionDraftSessions(sessions);
  if (!validation.isValid) {
    return {
      ok: false,
      reason: 'Dữ liệu buổi tập từ dịch vụ không vượt qua kiểm tra hợp lệ Phase 2.',
    };
  }

  const references = sanitizeWebReferences(candidate.references, nowIso);
  const summary =
    typeof candidate.summary === 'string' && candidate.summary.trim().length > 0
      ? candidate.summary.trim().slice(0, 320)
      : `Bản nháp ${sessions.length} buổi tập được tạo từ ${providerLabel}.`;

  return {
    ok: true,
    draft: {
      draftId: generateEntityId('draft'),
      origin,
      providerLabel,
      summary,
      generatedAt: nowIso,
      references,
      sessions,
    },
  };
}

interface ExerciseTemplate {
  name: string;
  muscles: MuscleGroupId[];
  equipment: EquipmentId[];
  goals: TrainingGoalId[];
  baseTarget: number;
  unit: ExerciseUnitId;
  wikiQueryVi: string;
  wikiQueryEn: string;
}

const EXERCISE_CATALOG: ExerciseTemplate[] = [
  {
    name: 'Hít đất chuẩn (Push-up)',
    muscles: ['chest', 'shoulders', 'arms', 'full_body'],
    equipment: ['none', 'resistance_bands'],
    goals: ['strength', 'hypertrophy', 'endurance', 'fat_loss', 'hybrid'],
    baseTarget: 25,
    unit: 'reps',
    wikiQueryVi: 'Hít đất',
    wikiQueryEn: 'Push-up',
  },
  {
    name: 'Đẩy ngực với tạ đơn (Dumbbell Bench Press)',
    muscles: ['chest', 'shoulders', 'arms'],
    equipment: ['dumbbells', 'gym_machine'],
    goals: ['strength', 'hypertrophy', 'hybrid'],
    baseTarget: 36,
    unit: 'reps',
    wikiQueryVi: 'Đẩy tạ nằm',
    wikiQueryEn: 'Bench press',
  },
  {
    name: 'Đẩy tạ đòn nằm (Barbell Bench Press)',
    muscles: ['chest', 'shoulders', 'arms'],
    equipment: ['barbell'],
    goals: ['strength', 'hypertrophy'],
    baseTarget: 24,
    unit: 'reps',
    wikiQueryVi: 'Đẩy tạ nằm',
    wikiQueryEn: 'Bench press',
  },
  {
    name: 'Kéo xà đơn (Pull-up)',
    muscles: ['back', 'arms', 'full_body'],
    equipment: ['pullup_bar'],
    goals: ['strength', 'hypertrophy', 'hybrid'],
    baseTarget: 20,
    unit: 'reps',
    wikiQueryVi: 'Hít xà đơn',
    wikiQueryEn: 'Pull-up (exercise)',
  },
  {
    name: 'Chèo tạ đơn một tay (Dumbbell Row)',
    muscles: ['back', 'arms'],
    equipment: ['dumbbells', 'kettlebell'],
    goals: ['strength', 'hypertrophy', 'hybrid'],
    baseTarget: 32,
    unit: 'reps',
    wikiQueryVi: 'Tập tạ',
    wikiQueryEn: 'Bent-over row',
  },
  {
    name: 'Kéo dây kháng lực lưng (Band Row)',
    muscles: ['back', 'shoulders'],
    equipment: ['resistance_bands', 'none'],
    goals: ['endurance', 'fat_loss', 'hypertrophy', 'hybrid'],
    baseTarget: 40,
    unit: 'reps',
    wikiQueryVi: 'Tập luyện sức mạnh',
    wikiQueryEn: 'Resistance band',
  },
  {
    name: 'Squat trọng lượng cơ thể (Bodyweight Squat)',
    muscles: ['legs', 'full_body'],
    equipment: ['none', 'resistance_bands'],
    goals: ['endurance', 'fat_loss', 'hybrid', 'strength'],
    baseTarget: 40,
    unit: 'reps',
    wikiQueryVi: 'Squat',
    wikiQueryEn: 'Squat (exercise)',
  },
  {
    name: 'Goblet Squat với tạ đơn',
    muscles: ['legs', 'core', 'full_body'],
    equipment: ['dumbbells', 'kettlebell'],
    goals: ['strength', 'hypertrophy', 'fat_loss', 'hybrid'],
    baseTarget: 32,
    unit: 'reps',
    wikiQueryVi: 'Squat',
    wikiQueryEn: 'Squat (exercise)',
  },
  {
    name: 'Barbell Squat',
    muscles: ['legs', 'core'],
    equipment: ['barbell', 'gym_machine'],
    goals: ['strength', 'hypertrophy'],
    baseTarget: 24,
    unit: 'reps',
    wikiQueryVi: 'Squat',
    wikiQueryEn: 'Squat (exercise)',
  },
  {
    name: 'Lunge bước chân xen kẽ (Alternating Lunge)',
    muscles: ['legs', 'core', 'full_body'],
    equipment: ['none', 'dumbbells', 'kettlebell'],
    goals: ['hypertrophy', 'endurance', 'fat_loss', 'hybrid'],
    baseTarget: 30,
    unit: 'reps',
    wikiQueryVi: 'Tập thể dục',
    wikiQueryEn: 'Lunge (exercise)',
  },
  {
    name: 'Đẩy vai với tạ đơn (Overhead Press)',
    muscles: ['shoulders', 'arms'],
    equipment: ['dumbbells', 'barbell', 'kettlebell'],
    goals: ['strength', 'hypertrophy', 'hybrid'],
    baseTarget: 30,
    unit: 'reps',
    wikiQueryVi: 'Tập tạ',
    wikiQueryEn: 'Overhead press',
  },
  {
    name: 'Pike Push-up tập vai',
    muscles: ['shoulders', 'arms', 'chest'],
    equipment: ['none', 'resistance_bands'],
    goals: ['strength', 'hypertrophy', 'hybrid'],
    baseTarget: 20,
    unit: 'reps',
    wikiQueryVi: 'Hít đất',
    wikiQueryEn: 'Push-up',
  },
  {
    name: 'Plank giữ thẳng thân',
    muscles: ['core', 'full_body'],
    equipment: ['none', 'dumbbells', 'barbell', 'pullup_bar', 'resistance_bands', 'kettlebell', 'gym_machine'],
    goals: ['strength', 'hypertrophy', 'endurance', 'fat_loss', 'hybrid'],
    baseTarget: 60,
    unit: 'seconds',
    wikiQueryVi: 'Plank',
    wikiQueryEn: 'Plank (exercise)',
  },
  {
    name: 'Gập bụng đạp xe (Bicycle Crunch)',
    muscles: ['core'],
    equipment: ['none', 'resistance_bands', 'dumbbells'],
    goals: ['endurance', 'fat_loss', 'hypertrophy', 'hybrid'],
    baseTarget: 36,
    unit: 'reps',
    wikiQueryVi: 'Tập cơ bụng',
    wikiQueryEn: 'Crunch (exercise)',
  },
  {
    name: 'Chạy bộ nhịp độ ổn định (Steady Run)',
    muscles: ['legs', 'full_body'],
    equipment: ['none', 'gym_machine', 'dumbbells', 'pullup_bar', 'resistance_bands', 'kettlebell', 'barbell'],
    goals: ['endurance', 'fat_loss', 'hybrid'],
    baseTarget: 3,
    unit: 'km',
    wikiQueryVi: 'Chạy bộ',
    wikiQueryEn: 'Running',
  },
  {
    name: 'Burpee đốt mỡ toàn thân',
    muscles: ['full_body', 'chest', 'legs', 'core'],
    equipment: ['none', 'resistance_bands', 'kettlebell'],
    goals: ['fat_loss', 'endurance', 'hybrid'],
    baseTarget: 24,
    unit: 'reps',
    wikiQueryVi: 'Burpee',
    wikiQueryEn: 'Burpee (exercise)',
  },
  {
    name: 'Vung tạ ấm (Kettlebell Swing)',
    muscles: ['back', 'legs', 'core', 'full_body'],
    equipment: ['kettlebell', 'dumbbells'],
    goals: ['fat_loss', 'endurance', 'strength', 'hybrid'],
    baseTarget: 40,
    unit: 'reps',
    wikiQueryVi: 'Tập luyện sức mạnh',
    wikiQueryEn: 'Kettlebell swing',
  },
  {
    name: 'Nhảy dây nhịp cao (Jump Rope / Cardio)',
    muscles: ['full_body', 'legs'],
    equipment: ['none', 'resistance_bands', 'dumbbells', 'pullup_bar', 'gym_machine'],
    goals: ['endurance', 'fat_loss'],
    baseTarget: 15,
    unit: 'minutes',
    wikiQueryVi: 'Thể dục nhịp điệu',
    wikiQueryEn: 'Aerobic exercise',
  },
];

const GOAL_LABEL_MAP: Record<TrainingGoalId, string> = TRAINING_GOALS.reduce(
  (acc, item) => {
    acc[item.id] = item.label;
    return acc;
  },
  {} as Record<TrainingGoalId, string>,
);

const MUSCLE_LABEL_MAP: Record<MuscleGroupId, string> = MUSCLE_GROUPS.reduce(
  (acc, item) => {
    acc[item.id] = item.label;
    return acc;
  },
  {} as Record<MuscleGroupId, string>,
);

const EQUIPMENT_LABEL_MAP: Record<EquipmentId, string> = EQUIPMENT_OPTIONS.reduce(
  (acc, item) => {
    acc[item.id] = item.label;
    return acc;
  },
  {} as Record<EquipmentId, string>,
);

function scaleTargetValue(
  template: ExerciseTemplate,
  goal: TrainingGoalId,
  durationMinutes: number,
): string {
  const durationFactor = Math.min(1.5, Math.max(0.65, durationMinutes / 45));
  const goalFactor =
    goal === 'endurance' || goal === 'fat_loss'
      ? 1.15
      : goal === 'strength'
        ? 0.9
        : 1.0;

  const raw = template.baseTarget * durationFactor * goalFactor;
  if (template.unit === 'km' || template.unit === 'minutes') {
    const rounded = Math.max(0.5, Math.round(raw * 2) / 2);
    return String(rounded);
  }
  const roundedInt = Math.max(5, Math.round(raw / 5) * 5);
  return String(roundedInt);
}

/**
 * Selects context-specific search keywords (NO PII) to query public Wikipedia APIs
 * so the returned citations match the exercises and training goal.
 */
export function deriveWebReferenceQueries(context: SuggestionRequestContext): {
  viQueries: string[];
  enQueries: string[];
} {
  const matched = selectExercisesForContext(context);
  const viSet = new Set<string>();
  const enSet = new Set<string>();

  for (const ex of matched.slice(0, 3)) {
    viSet.add(ex.wikiQueryVi);
    enSet.add(ex.wikiQueryEn);
  }

  if (context.goal === 'endurance' || context.goal === 'fat_loss') {
    viSet.add('Thể dục nhịp điệu');
    enSet.add('Aerobic exercise');
  } else {
    viSet.add('Tập luyện sức mạnh');
    enSet.add('Strength training');
  }

  return {
    viQueries: Array.from(viSet).slice(0, 3),
    enQueries: Array.from(enSet).slice(0, 3),
  };
}

function selectExercisesForContext(context: SuggestionRequestContext): ExerciseTemplate[] {
  const scored = EXERCISE_CATALOG.map((template) => {
    const equipmentMatch = template.equipment.some((eq) => context.equipment.includes(eq));
    const muscleMatchCount = template.muscles.filter((m) =>
      context.muscleGroups.includes(m),
    ).length;
    const goalMatch = template.goals.includes(context.goal) ? 2 : 0;

    // Prefer exact equipment match (not generic 'none' when user explicitly picked weights)
    const nonBodyweightBonus =
      !context.equipment.includes('none') &&
      template.equipment.some((eq) => eq !== 'none' && context.equipment.includes(eq))
        ? 3
        : 0;

    const score =
      (equipmentMatch ? 5 : 0) + muscleMatchCount * 3 + goalMatch + nonBodyweightBonus;

    return { template, score, equipmentMatch };
  });

  const filtered = scored
    .filter((entry) => entry.equipmentMatch || entry.template.equipment.includes('none'))
    .sort((a, b) => b.score - a.score);

  return filtered.map((entry) => entry.template);
}

/**
 * Builds deterministic, profile-tailored workout sessions from sanitized context + verified web citations.
 * Two distinct input profiles (different goal, muscles, equipment, or duration) produce distinct sessions.
 */
export function buildWebReferenceSuggestionDraft(
  context: SuggestionRequestContext,
  references: WebReferenceCitation[],
  providerLabel: string,
  nowIso: string = new Date().toISOString(),
): SuggestionDraft {
  const ranked = selectExercisesForContext(context);
  const exercisesPerSession = context.sessionDurationMinutes >= 55 ? 4 : context.sessionDurationMinutes <= 30 ? 2 : 3;
  const goalLabel = GOAL_LABEL_MAP[context.goal];
  const muscleLabels = context.muscleGroups.map((m) => MUSCLE_LABEL_MAP[m]).join(', ');
  const equipmentLabels = context.equipment.map((e) => EQUIPMENT_LABEL_MAP[e]).join(', ');

  const dayOffsets = buildWeeklyDayOffsets(context.sessionsPerWeek);
  const sessions: SuggestionSessionDraft[] = [];
  for (let i = 0; i < dayOffsets.length; i += 1) {
    const scheduledDate = addDaysToDateKey(context.startDate, dayOffsets[i]);
    const picked: ExerciseTemplate[] = [];
    for (let j = 0; j < exercisesPerSession; j += 1) {
      const idx = (i * 2 + j) % ranked.length;
      const candidate = ranked[idx];
      if (!picked.some((p) => p.name === candidate.name)) {
        picked.push(candidate);
      }
    }

    const focusMuscle =
      MUSCLE_LABEL_MAP[context.muscleGroups[i % context.muscleGroups.length]] ?? 'Toàn thân';

    sessions.push({
      localId: generateEntityId('sugg'),
      title: `Buổi ${i + 1}: ${goalLabel} — ${focusMuscle} (${context.sessionDurationMinutes}p)`,
      scheduledDate,
      exercises: picked.map((ex) => ({
        id: generateEntityId('ex'),
        name: ex.name,
        targetValue: scaleTargetValue(ex, context.goal, context.sessionDurationMinutes),
        unit: ex.unit,
      })),
    });
  }

  return {
    draftId: generateEntityId('draft'),
    origin: 'web_reference',
    providerLabel,
    summary: `Gợi ý ${context.sessionsPerWeek} buổi (${context.sessionDurationMinutes} phút/buổi) cho mục tiêu ${goalLabel}, nhóm cơ ${muscleLabels}, dụng cụ: ${equipmentLabels}. Kèm ${references.length} nguồn web tham khảo đã xác thực.`,
    generatedAt: nowIso,
    references,
    sessions,
  };
}
