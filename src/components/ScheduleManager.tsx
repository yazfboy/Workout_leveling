import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Clock,
  Edit3,
  Lock,
  Plus,
  Swords,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  addDaysToDateKey,
  classifySessionDate,
  formatDisplayDate,
  formatShortDate,
} from '../domain/dateUtils';
import {
  createEmptyExerciseDraft,
  EXERCISE_UNITS,
  getUnitShortLabel,
} from '../domain/phase2Constants';
import type {
  ExerciseUnitId,
  SessionMutationOutcome,
  SessionValidationErrors,
  WorkoutSession,
  WorkoutSessionDraft,
} from '../domain/phase2Types';
import { generateEntityId, sessionToDraft } from '../domain/workoutEngine';

type ScheduleFilter = 'all' | 'today' | 'overdue' | 'upcoming' | 'completed';

interface ScheduleManagerProps {
  sessions: WorkoutSession[];
  todayKey: string;
  onCreateSession: (draft: WorkoutSessionDraft) => SessionMutationOutcome;
  onUpdateSession: (sessionId: string, draft: WorkoutSessionDraft) => SessionMutationOutcome;
  onRescheduleToToday: (sessionId: string) => SessionMutationOutcome;
  onOpenQuests: () => void;
  onOpenSuggestions?: () => void;
}

function createInitialDraft(todayKey: string): WorkoutSessionDraft {
  return {
    title: '',
    scheduledDate: todayKey,
    exercises: [createEmptyExerciseDraft(generateEntityId('ex'))],
  };
}

export function ScheduleManager({
  sessions,
  todayKey,
  onCreateSession,
  onUpdateSession,
  onRescheduleToToday,
  onOpenQuests,
  onOpenSuggestions,
}: ScheduleManagerProps) {
  const formSectionRef = useRef<HTMLDivElement | null>(null);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [draft, setDraft] = useState<WorkoutSessionDraft>(() => createInitialDraft(todayKey));
  const [errors, setErrors] = useState<SessionValidationErrors>({});
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [filter, setFilter] = useState<ScheduleFilter>('all');

  const counts = useMemo(() => {
    let today = 0;
    let overdue = 0;
    let upcoming = 0;
    let completed = 0;
    for (const s of sessions) {
      if (s.status === 'completed') {
        completed += 1;
      } else {
        const rel = classifySessionDate(s.scheduledDate, todayKey);
        if (rel === 'today') today += 1;
        else if (rel === 'past') overdue += 1;
        else upcoming += 1;
      }
    }
    return { all: sessions.length, today, overdue, upcoming, completed };
  }, [sessions, todayKey]);

  const sortedFilteredSessions = useMemo(() => {
    const filtered = sessions.filter((s) => {
      if (filter === 'all') return true;
      if (filter === 'completed') return s.status === 'completed';
      if (s.status === 'completed') return false;
      const rel = classifySessionDate(s.scheduledDate, todayKey);
      if (filter === 'today') return rel === 'today';
      if (filter === 'overdue') return rel === 'past';
      return rel === 'upcoming';
    });

    const rankWeight = (s: WorkoutSession): number => {
      if (s.status === 'completed') return 3;
      const rel = classifySessionDate(s.scheduledDate, todayKey);
      if (rel === 'today') return 0;
      if (rel === 'past') return 1;
      return 2;
    };

    return [...filtered].sort((a, b) => {
      const weightDiff = rankWeight(a) - rankWeight(b);
      if (weightDiff !== 0) return weightDiff;
      if (a.scheduledDate !== b.scheduledDate) {
        return a.status === 'completed'
          ? b.scheduledDate.localeCompare(a.scheduledDate)
          : a.scheduledDate.localeCompare(b.scheduledDate);
      }
      return a.createdAt.localeCompare(b.createdAt);
    });
  }, [sessions, filter, todayKey]);

  const handleAddExerciseRow = () => {
    setDraft((prev) => ({
      ...prev,
      exercises: [...prev.exercises, createEmptyExerciseDraft(generateEntityId('ex'))],
    }));
    setErrors((prev) => {
      if (!prev.exercises) return prev;
      const next = { ...prev };
      delete next.exercises;
      return next;
    });
  };

  const handleRemoveExerciseRow = (rowId: string) => {
    setDraft((prev) => {
      if (prev.exercises.length <= 1) return prev;
      return {
        ...prev,
        exercises: prev.exercises.filter((ex) => ex.id !== rowId),
      };
    });
    setErrors((prev) => {
      if (!prev.exerciseRows?.[rowId]) return prev;
      const nextRows = { ...prev.exerciseRows };
      delete nextRows[rowId];
      return { ...prev, exerciseRows: nextRows };
    });
  };

  const handleExerciseChange = (
    rowId: string,
    field: 'name' | 'targetValue' | 'unit',
    value: string,
  ) => {
    setDraft((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex) =>
        ex.id === rowId
          ? {
              ...ex,
              [field]: field === 'unit' ? (value as ExerciseUnitId) : value,
            }
          : ex,
      ),
    }));
    setErrors((prev) => {
      const existingRow = prev.exerciseRows?.[rowId];
      if (!existingRow?.[field]) return prev;
      const nextRow = { ...existingRow };
      delete nextRow[field];
      return {
        ...prev,
        exerciseRows: {
          ...prev.exerciseRows,
          [rowId]: nextRow,
        },
      };
    });
  };

  const handleStartEdit = (session: WorkoutSession) => {
    if (session.status === 'completed') return;
    setEditingSessionId(session.id);
    setDraft(sessionToDraft(session));
    setErrors({});
    setBanner(null);
    formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCancelEdit = () => {
    setEditingSessionId(null);
    setDraft(createInitialDraft(todayKey));
    setErrors({});
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const outcome = editingSessionId
      ? onUpdateSession(editingSessionId, draft)
      : onCreateSession(draft);

    if (outcome.status === 'rejected') {
      setErrors(outcome.errors ?? {});
      setBanner({ type: 'error', text: outcome.message });
      return;
    }

    setErrors({});
    setBanner({
      type: 'success',
      text: editingSessionId
        ? `Đã cập nhật buổi "${outcome.session.title}" sang ngày ${formatShortDate(outcome.session.scheduledDate)}.`
        : `Đã tạo buổi "${outcome.session.title}" cho ngày ${formatShortDate(outcome.session.scheduledDate)}.`,
    });
    setEditingSessionId(null);
    setDraft(createInitialDraft(todayKey));
  };

  const handleQuickMoveToToday = (session: WorkoutSession) => {
    const outcome = onRescheduleToToday(session.id);
    if (outcome.status === 'rejected') {
      setBanner({ type: 'error', text: outcome.message });
      return;
    }
    if (editingSessionId === session.id) {
      setEditingSessionId(null);
      setDraft(createInitialDraft(outcome.session.scheduledDate));
    }
    setBanner({
      type: 'success',
      text: `Đã dời buổi "${outcome.session.title}" về hôm nay (${formatShortDate(outcome.session.scheduledDate)}). Buổi đã sẵn sàng trong Quest hôm nay.`,
    });
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      className="mx-auto w-full max-w-5xl space-y-6"
    >
      {/* Top Schedule Context Bar */}
      <div className="hud-panel rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-[0.2em] text-sky-400 uppercase">
              [ Lịch tập thủ công ]
            </p>
            <h1 className="font-display mt-1 text-2xl font-bold tracking-wide text-white uppercase sm:text-3xl">
              Lập lịch &amp; Quản lý buổi tập
            </h1>
            <p className="mt-1 text-sm text-slate-300">
              Ngày địa phương hiện tại:{' '}
              <strong className="text-sky-300" data-testid="schedule-today-label">
                {formatDisplayDate(todayKey)}
              </strong>
            </p>
            {onOpenSuggestions && (
              <button
                type="button"
                data-testid="schedule-open-suggestions-btn"
                onClick={onOpenSuggestions}
                className="mt-3 inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-500/10 px-3 py-1.5 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/20"
              >
                <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Nhận gợi ý từ Nguồn web / AI</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-center">
              <p className="text-[11px] font-medium text-sky-200 uppercase">Hôm nay</p>
              <p className="font-display text-2xl font-bold text-white tabular-nums">
                {counts.today}
              </p>
            </div>
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-center">
              <p className="text-[11px] font-medium text-amber-200 uppercase">Quá hạn</p>
              <p className="font-display text-2xl font-bold text-white tabular-nums">
                {counts.overdue}
              </p>
            </div>
            <div className="rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 py-2 text-center">
              <p className="text-[11px] font-medium text-violet-200 uppercase">Sắp tới</p>
              <p className="font-display text-2xl font-bold text-white tabular-nums">
                {counts.upcoming}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-center">
              <p className="text-[11px] font-medium text-emerald-200 uppercase">Hoàn thành</p>
              <p className="font-display text-2xl font-bold text-white tabular-nums">
                {counts.completed}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      <AnimatePresence>
        {banner && (
          <motion.div
            key={banner.text}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            role={banner.type === 'error' ? 'alert' : 'status'}
            className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              banner.type === 'error'
                ? 'border-rose-500/50 bg-rose-950/60 text-rose-100'
                : 'border-emerald-500/40 bg-emerald-950/50 text-emerald-100'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {banner.type === 'error' ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              ) : (
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                  aria-hidden="true"
                />
              )}
              <span>{banner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setBanner(null)}
              aria-label="Đóng thông báo"
              className="cursor-pointer rounded-md p-1 text-slate-300 hover:bg-slate-800/70 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Create / Edit Workout Session Form */}
      <div
        ref={formSectionRef}
        className={`hud-panel rounded-2xl p-5 sm:p-6 ${
          editingSessionId ? 'ring-1 ring-sky-400/60' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-500/20 pb-4">
          <div>
            <h2 className="font-display text-xl font-bold tracking-wide text-white uppercase">
              {editingSessionId ? 'Chỉnh sửa & Dời ngày buổi tập' : 'Tạo buổi tập mới'}
            </h2>
            <p className="text-xs text-slate-400">
              {editingSessionId
                ? 'Thay đổi sẽ cập nhật trực tiếp lên buổi tập hiện tại (giữ nguyên danh tính buổi).'
                : 'Thêm tên buổi, ngày tập theo lịch địa phương và ít nhất 1 bài tập có chỉ tiêu + đơn vị.'}
            </p>
          </div>
          {editingSessionId && (
            <button
              type="button"
              onClick={handleCancelEdit}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Hủy chỉnh sửa
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Session Title */}
            <div>
              <label
                htmlFor="session-title"
                className="mb-1.5 block text-sm font-medium text-slate-200"
              >
                Tên buổi tập <span className="text-rose-400">*</span>
              </label>
              <input
                id="session-title"
                data-testid="session-title-input"
                type="text"
                value={draft.title}
                onChange={(e) => {
                  setDraft((prev) => ({ ...prev, title: e.target.value }));
                  if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
                }}
                placeholder="VD: Buổi Đẩy Ngực & Core"
                aria-invalid={Boolean(errors.title)}
                aria-describedby={errors.title ? 'session-title-error' : undefined}
                className={`min-h-[44px] w-full rounded-xl border bg-slate-950/80 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-2 focus:outline-sky-400 ${
                  errors.title ? 'border-rose-500/80' : 'border-slate-700'
                }`}
              />
              {errors.title && (
                <p id="session-title-error" className="mt-1 text-xs font-medium text-rose-400">
                  {errors.title}
                </p>
              )}
            </div>

            {/* Scheduled Date */}
            <div>
              <label
                htmlFor="session-date"
                className="mb-1.5 block text-sm font-medium text-slate-200"
              >
                Ngày tập (lịch địa phương) <span className="text-rose-400">*</span>
              </label>
              <input
                id="session-date"
                data-testid="session-date-input"
                type="date"
                value={draft.scheduledDate}
                onChange={(e) => {
                  setDraft((prev) => ({ ...prev, scheduledDate: e.target.value }));
                  if (errors.scheduledDate) {
                    setErrors((prev) => ({ ...prev, scheduledDate: undefined }));
                  }
                }}
                aria-invalid={Boolean(errors.scheduledDate)}
                aria-describedby={errors.scheduledDate ? 'session-date-error' : undefined}
                className={`min-h-[44px] w-full rounded-xl border bg-slate-950/80 px-3.5 py-2.5 text-sm text-white focus:outline-2 focus:outline-sky-400 ${
                  errors.scheduledDate ? 'border-rose-500/80' : 'border-slate-700'
                }`}
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[
                  { label: 'Hôm nay', key: todayKey },
                  { label: 'Ngày mai', key: addDaysToDateKey(todayKey, 1) },
                  { label: '+3 ngày', key: addDaysToDateKey(todayKey, 3) },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setDraft((prev) => ({ ...prev, scheduledDate: preset.key }));
                      if (errors.scheduledDate) {
                        setErrors((prev) => ({ ...prev, scheduledDate: undefined }));
                      }
                    }}
                    className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                      draft.scheduledDate === preset.key
                        ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                        : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              {errors.scheduledDate && (
                <p id="session-date-error" className="mt-1 text-xs font-medium text-rose-400">
                  {errors.scheduledDate}
                </p>
              )}
            </div>
          </div>

          {/* Exercises List */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-sky-200 uppercase">
                Danh sách bài tập ({draft.exercises.length})
              </h3>
              <button
                type="button"
                data-testid="add-exercise-btn"
                onClick={handleAddExerciseRow}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-500/10 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/20"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Thêm bài tập
              </button>
            </div>

            {errors.exercises && (
              <p className="text-xs font-medium text-rose-400" role="alert">
                {errors.exercises}
              </p>
            )}

            <div className="space-y-3">
              {draft.exercises.map((row, idx) => {
                const rowErr = errors.exerciseRows?.[row.id];
                const unitMeta =
                  EXERCISE_UNITS.find((u) => u.id === row.unit) ?? EXERCISE_UNITS[0];
                return (
                  <div
                    key={row.id}
                    className="rounded-xl border border-slate-700/80 bg-slate-900/60 p-3.5"
                  >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                      <div className="sm:col-span-5">
                        <label
                          htmlFor={`ex-name-${row.id}`}
                          className="mb-1 block text-xs font-medium text-slate-300"
                        >
                          Bài tập #{idx + 1} <span className="text-rose-400">*</span>
                        </label>
                        <input
                          id={`ex-name-${row.id}`}
                          data-testid={`exercise-name-${idx}`}
                          type="text"
                          value={row.name}
                          onChange={(e) => handleExerciseChange(row.id, 'name', e.target.value)}
                          placeholder="VD: Hít đất chuẩn"
                          aria-invalid={Boolean(rowErr?.name)}
                          className={`min-h-[44px] w-full rounded-lg border bg-slate-950/80 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-2 focus:outline-sky-400 ${
                            rowErr?.name ? 'border-rose-500/80' : 'border-slate-700'
                          }`}
                        />
                        {rowErr?.name && (
                          <p className="mt-1 text-xs text-rose-400">{rowErr.name}</p>
                        )}
                      </div>

                      <div className="sm:col-span-3">
                        <label
                          htmlFor={`ex-target-${row.id}`}
                          className="mb-1 block text-xs font-medium text-slate-300"
                        >
                          Chỉ tiêu <span className="text-rose-400">*</span>
                        </label>
                        <input
                          id={`ex-target-${row.id}`}
                          data-testid={`exercise-target-${idx}`}
                          type="number"
                          inputMode="decimal"
                          step={unitMeta.step}
                          min={0}
                          value={row.targetValue}
                          onChange={(e) =>
                            handleExerciseChange(row.id, 'targetValue', e.target.value)
                          }
                          placeholder={unitMeta.placeholder}
                          aria-invalid={Boolean(rowErr?.targetValue)}
                          className={`min-h-[44px] w-full rounded-lg border bg-slate-950/80 px-3 py-2 text-sm text-white tabular-nums placeholder:text-slate-500 focus:outline-2 focus:outline-sky-400 ${
                            rowErr?.targetValue ? 'border-rose-500/80' : 'border-slate-700'
                          }`}
                        />
                        {rowErr?.targetValue && (
                          <p className="mt-1 text-xs text-rose-400">{rowErr.targetValue}</p>
                        )}
                      </div>

                      <div className="sm:col-span-3">
                        <label
                          htmlFor={`ex-unit-${row.id}`}
                          className="mb-1 block text-xs font-medium text-slate-300"
                        >
                          Đơn vị
                        </label>
                        <select
                          id={`ex-unit-${row.id}`}
                          data-testid={`exercise-unit-${idx}`}
                          value={row.unit}
                          onChange={(e) => handleExerciseChange(row.id, 'unit', e.target.value)}
                          className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-2 text-sm text-white focus:outline-2 focus:outline-sky-400"
                        >
                          {EXERCISE_UNITS.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-end justify-end sm:col-span-1">
                        <button
                          type="button"
                          onClick={() => handleRemoveExerciseRow(row.id)}
                          disabled={draft.exercises.length <= 1}
                          aria-label={`Xóa bài tập #${idx + 1}`}
                          className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-lg border border-slate-700 bg-slate-950/70 text-slate-400 transition-colors hover:border-rose-500/60 hover:text-rose-300 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-800 pt-4">
            {editingSessionId && (
              <button
                type="button"
                onClick={handleCancelEdit}
                className="min-h-[44px] cursor-pointer rounded-xl border border-slate-600 bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-700"
              >
                Hủy
              </button>
            )}
            <button
              type="submit"
              data-testid="save-session-btn"
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-sky-400/70 bg-gradient-to-r from-sky-500 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-[0_0_20px_rgba(56,189,248,0.28)] transition-opacity hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
            >
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
              {editingSessionId ? 'Lưu cập nhật buổi tập' : 'Lưu vào lịch tập'}
            </button>
          </div>
        </form>
      </div>

      {/* Filter & Sessions List */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl font-bold tracking-wide text-white uppercase">
            Danh sách buổi tập đã lên lịch
          </h2>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc buổi tập">
            {(
              [
                { id: 'all', label: `Tất cả (${counts.all})` },
                { id: 'today', label: `Hôm nay (${counts.today})` },
                { id: 'overdue', label: `Quá hạn (${counts.overdue})` },
                { id: 'upcoming', label: `Sắp tới (${counts.upcoming})` },
                { id: 'completed', label: `Hoàn thành (${counts.completed})` },
              ] as { id: ScheduleFilter; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`min-h-[36px] cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  filter === item.id
                    ? 'border-sky-400/70 bg-sky-500/20 text-white'
                    : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {sortedFilteredSessions.length === 0 ? (
          <div className="hud-panel rounded-2xl p-8 text-center">
            <CalendarDays className="mx-auto h-8 w-8 text-slate-500" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-slate-300">
              Chưa có buổi tập nào trong mục này.
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Hãy tạo buổi tập ở biểu mẫu phía trên để bắt đầu lịch rèn luyện.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {sortedFilteredSessions.map((session) => {
              const isCompleted = session.status === 'completed';
              const relation = classifySessionDate(session.scheduledDate, todayKey);

              const statusBadge = isCompleted
                ? {
                    label: 'Đã hoàn thành · Đã khóa',
                    className: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200',
                    icon: Lock,
                  }
                : relation === 'today'
                  ? {
                      label: 'Hôm nay · Quest sẵn sàng',
                      className: 'border-sky-400/50 bg-sky-500/15 text-sky-200',
                      icon: Swords,
                    }
                  : relation === 'past'
                    ? {
                        label: 'Đã qua · Quá hạn chưa hoàn thành',
                        className: 'border-amber-400/50 bg-amber-500/15 text-amber-200',
                        icon: Clock,
                      }
                    : {
                        label: 'Tương lai · Đã lên lịch',
                        className: 'border-violet-400/50 bg-violet-500/15 text-violet-200',
                        icon: CalendarClock,
                      };

              const StatusIcon = statusBadge.icon;

              return (
                <article
                  key={session.id}
                  data-testid={`session-card-${session.id}`}
                  data-session-status={session.status}
                  data-date-relation={relation}
                  className="hud-panel rounded-2xl p-4 sm:p-5"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-xs font-semibold ${statusBadge.className}`}
                        >
                          <StatusIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          {statusBadge.label}
                        </span>
                        <span className="text-xs font-medium text-slate-300 tabular-nums">
                          {formatDisplayDate(session.scheduledDate)}
                        </span>
                      </div>

                      <h3 className="font-display text-xl font-bold tracking-wide text-white">
                        {session.title}
                      </h3>
                    </div>

                    {isCompleted && session.completion ? (
                      <div className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-200 tabular-nums">
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        +{session.completion.xpBreakdown.totalXp} XP
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        {relation === 'today' && (
                          <button
                            type="button"
                            onClick={onOpenQuests}
                            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/60 bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-100 hover:bg-sky-500/30"
                          >
                            <Swords className="h-3.5 w-3.5" aria-hidden="true" />
                            Mở Quest
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                        {relation === 'past' && (
                          <button
                            type="button"
                            data-testid={`move-today-btn-${session.id}`}
                            onClick={() => handleQuickMoveToToday(session)}
                            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-amber-400/60 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-100 hover:bg-amber-500/30"
                          >
                            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                            Dời về hôm nay
                          </button>
                        )}
                        <button
                          type="button"
                          data-testid={`edit-session-btn-${session.id}`}
                          onClick={() => handleStartEdit(session)}
                          className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-900/80 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-400/60 hover:text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                          Sửa / Dời ngày
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Exercises */}
                  <ul className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {session.exercises.map((ex) => {
                      const recorded = session.completion?.results.find(
                        (r) => r.exerciseId === ex.id,
                      );
                      const unitLabel = getUnitShortLabel(ex.unit);
                      return (
                        <li
                          key={ex.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/65 px-3 py-2 text-xs"
                        >
                          <span className="font-medium text-slate-100">{ex.name}</span>
                          <span className="font-semibold text-sky-300 tabular-nums">
                            {recorded ? (
                              <>
                                Thực tế: <strong className="text-emerald-300">{recorded.actualValue}</strong> /{' '}
                                {ex.targetValue} {unitLabel}
                              </>
                            ) : (
                              <>
                                Chỉ tiêu: {ex.targetValue} {unitLabel}
                              </>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </motion.section>
  );
}
