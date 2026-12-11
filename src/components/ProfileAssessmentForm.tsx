import { type FormEvent, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  Check,
  Dumbbell,
  Save,
  Target,
  Trash2,
  User,
} from 'lucide-react';
import {
  ASSESSMENT_FIELDS,
  EMPTY_PROFILE_DRAFT,
  EQUIPMENT_OPTIONS,
  MUSCLE_GROUPS,
  SAMPLE_PROFILE_A,
  SAMPLE_PROFILE_B,
  TRAINING_GOALS,
} from '../domain/constants';
import type {
  EquipmentId,
  MuscleGroupId,
  ProfileDraft,
  TrainingGoalId,
  ValidationErrors,
  ValidationFieldKey,
} from '../domain/types';
import { toggleEquipmentSelection } from '../domain/validation';
import { PageSection } from './MotionPrimitives';

interface ProfileAssessmentFormProps {
  draft: ProfileDraft;
  errors: ValidationErrors;
  isEditingExisting: boolean;
  onChangeDraft: (next: ProfileDraft) => void;
  onClearFieldError: (field: ValidationFieldKey) => void;
  onSubmit: () => void;
  onCancelEdit?: () => void;
}

export function ProfileAssessmentForm({
  draft,
  errors,
  isEditingExisting,
  onChangeDraft,
  onClearFieldError,
  onSubmit,
  onCancelEdit,
}: ProfileAssessmentFormProps) {
  const shouldReduceMotion = useReducedMotion();
  const formRef = useRef<HTMLFormElement>(null);

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit();
  };

  const handleGoalSelect = (goal: TrainingGoalId) => {
    onChangeDraft({ ...draft, goal });
    onClearFieldError('goal');
  };

  const handleMuscleToggle = (muscleId: MuscleGroupId) => {
    const exists = draft.muscleGroups.includes(muscleId);
    const nextMuscles = exists
      ? draft.muscleGroups.filter((id) => id !== muscleId)
      : [...draft.muscleGroups, muscleId];
    onChangeDraft({ ...draft, muscleGroups: nextMuscles });
    onClearFieldError('muscleGroups');
  };

  const handleEquipmentToggle = (equipmentId: EquipmentId) => {
    const nextEquipment = toggleEquipmentSelection(draft.equipment, equipmentId);
    onChangeDraft({ ...draft, equipment: nextEquipment });
    onClearFieldError('equipment');
  };

  const handleAssessmentChange = (
    key: keyof ProfileDraft['assessment'],
    value: string,
  ) => {
    onChangeDraft({
      ...draft,
      assessment: {
        ...draft.assessment,
        [key]: value,
      },
    });
    onClearFieldError(key);
  };

  const errorCount = Object.keys(errors).length;

  return (
    <PageSection className="mx-auto w-full max-w-4xl">
      <div className="surface-card rounded-2xl p-5 sm:p-7">
        {/* Clean Header */}
        <div className="mb-5 flex flex-col gap-3 border-b border-slate-800/80 pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-3xl font-bold tracking-wide text-white uppercase sm:text-4xl">
              {isEditingExisting ? 'Cập nhật hồ sơ' : 'Tạo hồ sơ tập luyện'}
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Nhập mục tiêu, dụng cụ và kết quả thể lực ban đầu để tính chỉ số.
            </p>
          </div>

          {isEditingExisting && onCancelEdit && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-2 self-start rounded-lg border border-slate-700 bg-slate-900/75 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 sm:self-auto"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Quay lại bảng chỉ số
            </button>
          )}
        </div>

        {/* Subtle Quick-fill Chips */}
        <div className="mb-6 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-400">Điền nhanh:</span>
          <button
            type="button"
            onClick={() => onChangeDraft(SAMPLE_PROFILE_A)}
            className="min-h-[32px] cursor-pointer rounded-full border border-slate-700/80 bg-slate-900/70 px-3 py-1 font-medium text-slate-200 transition-colors hover:border-sky-400/50 hover:text-sky-200 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            Mẫu A (Không dụng cụ)
          </button>
          <button
            type="button"
            onClick={() => onChangeDraft(SAMPLE_PROFILE_B)}
            className="min-h-[32px] cursor-pointer rounded-full border border-slate-700/80 bg-slate-900/70 px-3 py-1 font-medium text-slate-200 transition-colors hover:border-violet-400/50 hover:text-violet-200 focus-visible:outline-2 focus-visible:outline-violet-400"
          >
            Mẫu B (Nâng cấp)
          </button>
          <button
            type="button"
            onClick={() => onChangeDraft(EMPTY_PROFILE_DRAFT)}
            className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-full border border-slate-800 bg-transparent px-3 py-1 font-medium text-slate-400 transition-colors hover:border-slate-600 hover:text-slate-200 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
            Xóa trắng
          </button>
        </div>

        {errorCount > 0 && (
          <div
            role="alert"
            className="mb-6 flex items-start gap-3 rounded-xl border border-rose-500/45 bg-rose-950/40 px-4 py-3 text-sm text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" aria-hidden="true" />
            <p className="font-medium text-rose-100">
              Còn {errorCount} mục chưa hợp lệ. Hãy kiểm tra phần báo lỗi màu đỏ bên dưới.
            </p>
          </div>
        )}

        <form ref={formRef} onSubmit={handleFormSubmit} noValidate className="space-y-8">
          {/* Section 1: Training Profile */}
          <div className="space-y-6">
            <div className="flex items-center gap-2 text-slate-200">
              <User className="h-4 w-4 text-sky-400" aria-hidden="true" />
              <h2 className="font-display text-xl font-bold tracking-wide uppercase">
                1. Thông tin tập luyện
              </h2>
            </div>

            {/* Display Name */}
            <div>
              <label
                htmlFor="displayName"
                className="mb-1.5 block text-sm font-medium text-slate-200"
              >
                Tên hiển thị <span className="text-rose-400">*</span>
              </label>
              <input
                id="displayName"
                name="displayName"
                type="text"
                autoComplete="name"
                maxLength={40}
                value={draft.displayName}
                onChange={(e) => {
                  onChangeDraft({ ...draft, displayName: e.target.value });
                  onClearFieldError('displayName');
                }}
                placeholder="VD: Minh Khôi"
                aria-invalid={Boolean(errors.displayName)}
                aria-describedby={errors.displayName ? 'displayName-error' : undefined}
                className={`min-h-[44px] w-full rounded-xl border bg-[#060a14] px-4 py-2.5 text-sm text-white placeholder-slate-500 transition-colors focus:outline-none focus:ring-2 ${
                  errors.displayName
                    ? 'border-rose-500/80 focus:ring-rose-500/35'
                    : 'border-slate-800 focus:border-sky-400/70 focus:ring-sky-500/25'
                }`}
              />
              {errors.displayName && (
                <p id="displayName-error" role="alert" className="mt-1.5 text-xs font-medium text-rose-400">
                  {errors.displayName}
                </p>
              )}
            </div>

            {/* Training Goal */}
            <fieldset>
              <legend className="mb-2 flex items-center gap-1.5 text-sm font-medium text-slate-200">
                <Target className="h-4 w-4 text-sky-400" aria-hidden="true" />
                Mục tiêu tập luyện <span className="text-rose-400">*</span>
              </legend>
              <div
                role="radiogroup"
                aria-label="Mục tiêu tập luyện"
                aria-invalid={Boolean(errors.goal)}
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3"
              >
                {TRAINING_GOALS.map((item) => {
                  const selected = draft.goal === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => handleGoalSelect(item.id)}
                      className={`flex cursor-pointer flex-col items-start rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
                        selected
                          ? 'border-sky-400/70 bg-sky-500/12'
                          : 'border-slate-800 bg-[#070c18]/80 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-white">{item.label}</span>
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                            selected
                              ? 'border-sky-400 bg-sky-400 text-slate-950'
                              : 'border-slate-700 bg-transparent'
                          }`}
                          aria-hidden="true"
                        >
                          {selected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                        </span>
                      </div>
                      {item.description && (
                        <span className="mt-1 text-xs leading-relaxed text-slate-400">
                          {item.description}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              {errors.goal && (
                <p id="goal-error" role="alert" className="mt-1.5 text-xs font-medium text-rose-400">
                  {errors.goal}
                </p>
              )}
            </fieldset>

            {/* Muscle Groups */}
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-slate-200">
                Nhóm cơ ưu tiên <span className="text-rose-400">*</span>{' '}
                <span className="text-xs font-normal text-slate-400">(chọn ít nhất 1)</span>
              </legend>
              <div className="flex flex-wrap gap-2">
                {MUSCLE_GROUPS.map((muscle) => {
                  const selected = draft.muscleGroups.includes(muscle.id);
                  return (
                    <button
                      key={muscle.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => handleMuscleToggle(muscle.id)}
                      className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
                        selected
                          ? 'border-sky-400/70 bg-sky-500/15 text-sky-100'
                          : 'border-slate-800 bg-[#070c18]/80 text-slate-300 hover:border-slate-600 hover:text-white'
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />}
                      <span>{muscle.label}</span>
                    </button>
                  );
                })}
              </div>
              {errors.muscleGroups && (
                <p role="alert" className="mt-1.5 text-xs font-medium text-rose-400">
                  {errors.muscleGroups}
                </p>
              )}
            </fieldset>

            {/* Equipment */}
            <fieldset>
              <legend className="mb-2 flex items-center gap-1.5 text-sm font-medium text-slate-200">
                <Dumbbell className="h-4 w-4 text-sky-400" aria-hidden="true" />
                Dụng cụ hiện có <span className="text-rose-400">*</span>
              </legend>
              <div className="flex flex-wrap gap-2">
                {EQUIPMENT_OPTIONS.map((item) => {
                  const selected = draft.equipment.includes(item.id);
                  const isBodyweight = item.id === 'none';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => handleEquipmentToggle(item.id)}
                      className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
                        selected
                          ? isBodyweight
                            ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-100'
                            : 'border-violet-400/70 bg-violet-500/15 text-violet-100'
                          : 'border-slate-800 bg-[#070c18]/80 text-slate-300 hover:border-slate-600 hover:text-white'
                      }`}
                    >
                      {selected && (
                        <Check
                          className={`h-3.5 w-3.5 ${isBodyweight ? 'text-emerald-300' : 'text-violet-300'}`}
                          aria-hidden="true"
                        />
                      )}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-xs text-slate-400">
                Chọn &ldquo;Không có dụng cụ (Bodyweight)&rdquo; nếu chỉ tập với trọng lượng cơ thể.
              </p>
              {errors.equipment && (
                <p role="alert" className="mt-1.5 text-xs font-medium text-rose-400">
                  {errors.equipment}
                </p>
              )}
            </fieldset>
          </div>

          {/* Section 2: Initial Fitness Assessment */}
          <div className="space-y-4 border-t border-slate-800/80 pt-6">
            <div className="flex items-center gap-2 text-slate-200">
              <Activity className="h-4 w-4 text-sky-400" aria-hidden="true" />
              <h2 className="font-display text-xl font-bold tracking-wide uppercase">
                2. Kiểm tra thể lực đầu vào
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {ASSESSMENT_FIELDS.map((field) => {
                const fieldError = errors[field.key];
                const inputId = `assessment-${field.key}`;
                return (
                  <div
                    key={field.key}
                    className={`rounded-xl border p-4 transition-colors ${
                      fieldError
                        ? 'border-rose-500/60 bg-rose-950/15'
                        : 'border-slate-800/90 bg-[#070c18]/75'
                    }`}
                  >
                    <label
                      htmlFor={inputId}
                      className="block text-sm font-semibold text-slate-100"
                    >
                      {field.label} <span className="text-rose-400">*</span>
                    </label>
                    <p className="mt-0.5 text-xs text-slate-400">{field.hint}</p>

                    <div className="relative mt-2.5">
                      <input
                        id={inputId}
                        name={field.key}
                        type="number"
                        inputMode={field.integerOnly ? 'numeric' : 'decimal'}
                        step={field.step}
                        value={draft.assessment[field.key]}
                        onChange={(e) => handleAssessmentChange(field.key, e.target.value)}
                        placeholder={field.placeholder}
                        aria-invalid={Boolean(fieldError)}
                        aria-describedby={fieldError ? `${inputId}-error` : undefined}
                        className={`min-h-[44px] w-full rounded-lg border bg-[#050811] py-2 pr-14 pl-3.5 text-base font-medium text-white tabular-nums placeholder-slate-500 focus:outline-none focus:ring-2 ${
                          fieldError
                            ? 'border-rose-500/80 focus:ring-rose-500/35'
                            : 'border-slate-700/80 focus:border-sky-400/70 focus:ring-sky-500/25'
                        }`}
                      />
                      <span
                        className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-semibold text-slate-400"
                        aria-hidden="true"
                      >
                        {field.unit}
                      </span>
                    </div>

                    {fieldError && (
                      <p
                        id={`${inputId}-error`}
                        role="alert"
                        className="mt-1.5 text-xs font-medium text-rose-400"
                      >
                        {fieldError}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Submit CTA */}
          <div className="flex flex-col gap-3 border-t border-slate-800/80 pt-5 sm:flex-row sm:items-center sm:justify-end">
            <motion.button
              type="submit"
              whileTap={shouldReduceMotion ? undefined : { scale: 0.985 }}
              className="btn-sheen inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-sky-400/40 bg-gradient-to-r from-sky-600 to-blue-700 px-6 py-3 font-display text-lg font-bold tracking-wider text-white uppercase transition-colors hover:from-sky-500 hover:to-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              Lưu hồ sơ &amp; tính chỉ số
            </motion.button>
          </div>
        </form>
      </div>
    </PageSection>
  );
}
