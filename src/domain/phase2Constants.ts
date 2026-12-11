import type { ExerciseUnitId, ExerciseUnitMeta, WorkoutExerciseDraft } from './phase2Types';

export const EXERCISE_UNITS: ExerciseUnitMeta[] = [
  {
    id: 'reps',
    label: 'Lần (reps)',
    shortLabel: 'lần',
    integerOnly: true,
    max: 10000,
    step: 1,
    placeholder: 'VD: 30',
  },
  {
    id: 'seconds',
    label: 'Giây',
    shortLabel: 'giây',
    integerOnly: true,
    max: 86400,
    step: 1,
    placeholder: 'VD: 60',
  },
  {
    id: 'minutes',
    label: 'Phút',
    shortLabel: 'phút',
    integerOnly: false,
    max: 1440,
    step: 0.5,
    placeholder: 'VD: 20',
  },
  {
    id: 'km',
    label: 'Kilômét (km)',
    shortLabel: 'km',
    integerOnly: false,
    max: 500,
    step: 0.1,
    placeholder: 'VD: 3',
  },
  {
    id: 'meters',
    label: 'Mét (m)',
    shortLabel: 'm',
    integerOnly: true,
    max: 100000,
    step: 10,
    placeholder: 'VD: 1000',
  },
  {
    id: 'sets',
    label: 'Hiệp (sets)',
    shortLabel: 'hiệp',
    integerOnly: true,
    max: 100,
    step: 1,
    placeholder: 'VD: 4',
  },
];

export const EXERCISE_UNIT_MAP: Record<ExerciseUnitId, ExerciseUnitMeta> =
  EXERCISE_UNITS.reduce(
    (acc, meta) => {
      acc[meta.id] = meta;
      return acc;
    },
    {} as Record<ExerciseUnitId, ExerciseUnitMeta>,
  );

export const XP_RULES = {
  baseQuestXp: 50,
  exerciseFullTargetXp: 30,
  exerciseHalfTargetXp: 15,
  exerciseMinimalXp: 5,
  fullCompletionBonusXp: 20,
  xpPerLevel: 200,
} as const;

export function createEmptyExerciseDraft(id: string): WorkoutExerciseDraft {
  return {
    id,
    name: '',
    targetValue: '',
    unit: 'reps',
  };
}

export function getUnitShortLabel(unit: ExerciseUnitId): string {
  return EXERCISE_UNIT_MAP[unit]?.shortLabel ?? unit;
}
