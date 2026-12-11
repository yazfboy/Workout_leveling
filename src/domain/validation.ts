import { ASSESSMENT_FIELDS, EQUIPMENT_OPTIONS, MUSCLE_GROUPS, TRAINING_GOALS } from './constants';
import type {
  AssessmentInput,
  EquipmentId,
  MuscleGroupId,
  ProfileDraft,
  TrainingGoalId,
  ValidationErrors,
  ValidationResult,
} from './types';

const VALID_GOAL_IDS = new Set<TrainingGoalId>(TRAINING_GOALS.map((item) => item.id));
const VALID_MUSCLE_IDS = new Set<MuscleGroupId>(MUSCLE_GROUPS.map((item) => item.id));
const VALID_EQUIPMENT_IDS = new Set<EquipmentId>(EQUIPMENT_OPTIONS.map((item) => item.id));

/**
 * Toggles an equipment choice while keeping "none" (Không có dụng cụ)
 * mutually exclusive with physical equipment items.
 */
export function toggleEquipmentSelection(
  current: EquipmentId[],
  target: EquipmentId,
): EquipmentId[] {
  if (target === 'none') {
    return current.includes('none') ? [] : ['none'];
  }

  const withoutNone = current.filter((item) => item !== 'none');
  if (withoutNone.includes(target)) {
    return withoutNone.filter((item) => item !== target);
  }
  return [...withoutNone, target];
}

export function validateProfileDraft(draft: ProfileDraft): ValidationResult {
  const errors: ValidationErrors = {};

  const trimmedName = draft.displayName.trim();
  if (!trimmedName) {
    errors.displayName = 'Vui lòng nhập tên thợ săn (tối thiểu 2 ký tự).';
  } else if (trimmedName.length < 2) {
    errors.displayName = 'Tên thợ săn cần ít nhất 2 ký tự.';
  } else if (trimmedName.length > 40) {
    errors.displayName = 'Tên thợ săn không được vượt quá 40 ký tự.';
  }

  if (!draft.goal || !VALID_GOAL_IDS.has(draft.goal)) {
    errors.goal = 'Vui lòng chọn mục tiêu tập luyện.';
  }

  const validMuscles = Array.from(
    new Set(draft.muscleGroups.filter((id) => VALID_MUSCLE_IDS.has(id))),
  );
  if (validMuscles.length === 0) {
    errors.muscleGroups = 'Vui lòng chọn ít nhất 1 nhóm cơ mục tiêu.';
  }

  const validEquipment = Array.from(
    new Set(draft.equipment.filter((id) => VALID_EQUIPMENT_IDS.has(id))),
  );
  if (validEquipment.length === 0) {
    errors.equipment = 'Vui lòng chọn dụng cụ hiện có hoặc chọn "Không có dụng cụ (Bodyweight)".';
  } else if (validEquipment.includes('none') && validEquipment.length > 1) {
    errors.equipment = 'Không thể chọn đồng thời "Không có dụng cụ" và dụng cụ khác.';
  }

  const parsedNumbers: Partial<AssessmentInput> = {};

  for (const field of ASSESSMENT_FIELDS) {
    const raw = draft.assessment[field.key].trim();
    if (raw === '') {
      errors[field.key] = `Vui lòng nhập ${field.label.toLowerCase()} (${field.unit}).`;
      continue;
    }

    const num = Number(raw);
    if (!Number.isFinite(num)) {
      errors[field.key] = `Giá trị không hợp lệ. Vui lòng nhập số theo đơn vị ${field.unit}.`;
      continue;
    }

    if (num < field.min) {
      errors[field.key] = `Không chấp nhận số âm. Giá trị tối thiểu là ${field.min} ${field.unit}.`;
      continue;
    }

    if (num > field.max) {
      errors[field.key] = `Giá trị vượt giới hạn tối đa (${field.max} ${field.unit}).`;
      continue;
    }

    if (field.integerOnly && !Number.isInteger(num)) {
      errors[field.key] = `Vui lòng nhập số nguyên (đơn vị ${field.unit}).`;
      continue;
    }

    parsedNumbers[field.key] = num;
  }

  if (
    parsedNumbers.runDistanceKm !== undefined &&
    parsedNumbers.runDurationMinutes !== undefined
  ) {
    if (parsedNumbers.runDistanceKm > 0 && parsedNumbers.runDurationMinutes <= 0) {
      errors.runDurationMinutes =
        'Khi quãng đường chạy > 0 km, thời gian chạy phải lớn hơn 0 phút.';
    }
  }

  const isValid = Object.keys(errors).length === 0;
  if (!isValid || !draft.goal) {
    return { isValid: false, errors };
  }

  return {
    isValid: true,
    errors: {},
    parsed: {
      profile: {
        displayName: trimmedName,
        goal: draft.goal,
        muscleGroups: validMuscles,
        equipment: validEquipment,
      },
      assessment: {
        pushupsReps: parsedNumbers.pushupsReps!,
        squatsReps: parsedNumbers.squatsReps!,
        plankSeconds: parsedNumbers.plankSeconds!,
        runDistanceKm: parsedNumbers.runDistanceKm!,
        runDurationMinutes: parsedNumbers.runDurationMinutes!,
      },
    },
  };
}
