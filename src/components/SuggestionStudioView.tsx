import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  BookOpen,
  Bot,
  CalendarDays,
  CheckCircle2,
  ExternalLink,
  Globe,
  Loader2,
  PenLine,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Swords,
  Trash2,
  X,
} from 'lucide-react';
import { EQUIPMENT_OPTIONS, MUSCLE_GROUPS, TRAINING_GOALS } from '../domain/constants';
import { addDaysToDateKey, formatDisplayDate, formatShortDate } from '../domain/dateUtils';
import { createEmptyExerciseDraft, EXERCISE_UNITS } from '../domain/phase2Constants';
import type { ExerciseUnitId, SessionValidationErrors } from '../domain/phase2Types';
import {
  ALLOWED_DURATION_OPTIONS,
  ALLOWED_SESSIONS_PER_WEEK,
  buildSanitizedSuggestionContext,
} from '../domain/phase4Engine';
import type {
  AiProxyStatus,
  ImportDraftOutcome,
  SuggestionDraft,
  SuggestionOrigin,
  SuggestionRequestContext,
  SuggestionServiceError,
  SuggestionSessionDraft,
} from '../domain/phase4Types';
import type { EquipmentId, HunterProfile, MuscleGroupId, TrainingGoalId } from '../domain/types';
import { generateEntityId } from '../domain/workoutEngine';
import { fetchAiProxyStatus, fetchAiSuggestions } from '../services/aiSuggestionService';
import { fetchWebReferenceSuggestions } from '../services/webSuggestionService';

interface SuggestionStudioViewProps {
  profile: HunterProfile | null;
  todayKey: string;
  context: SuggestionRequestContext;
  onChangeContext: (next: SuggestionRequestContext) => void;
  activeDraft: SuggestionDraft | null;
  onChangeActiveDraft: (next: SuggestionDraft | null) => void;
  importedDraftIds: Set<string>;
  onImportDraft: (
    draftId: string,
    origin: SuggestionOrigin,
    sessions: SuggestionSessionDraft[],
  ) => ImportDraftOutcome;
  onOpenSchedule: () => void;
  onOpenQuests: () => void;
}

export function SuggestionStudioView({
  profile,
  todayKey,
  context,
  onChangeContext,
  activeDraft,
  onChangeActiveDraft,
  importedDraftIds,
  onImportDraft,
  onOpenSchedule,
  onOpenQuests,
}: SuggestionStudioViewProps) {
  const [aiStatus, setAiStatus] = useState<AiProxyStatus | null>(null);
  const [loadingOrigin, setLoadingOrigin] = useState<SuggestionOrigin | null>(null);
  const [lastAttemptedOrigin, setLastAttemptedOrigin] = useState<SuggestionOrigin | null>(null);
  const [fetchError, setFetchError] = useState<SuggestionServiceError | null>(null);

  const [sessionErrors, setSessionErrors] = useState<Record<string, SessionValidationErrors>>({});
  const [saveBanner, setSaveBanner] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetchAiProxyStatus().then((status) => {
      if (active) {
        setAiStatus(status);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const isCurrentDraftImported = Boolean(
    activeDraft && importedDraftIds.has(activeDraft.draftId),
  );

  const handleToggleMuscle = (id: MuscleGroupId) => {
    const exists = context.muscleGroups.includes(id);
    if (exists && context.muscleGroups.length === 1) {
      return; // Always keep at least 1 muscle group selected
    }
    const nextMuscles = exists
      ? context.muscleGroups.filter((m) => m !== id)
      : [...context.muscleGroups, id];
    onChangeContext({ ...context, muscleGroups: nextMuscles });
  };

  const handleToggleEquipment = (id: EquipmentId) => {
    const exists = context.equipment.includes(id);
    if (exists && context.equipment.length === 1) {
      return; // Always keep at least 1 equipment option selected
    }
    const nextEquip = exists
      ? context.equipment.filter((e) => e !== id)
      : [...context.equipment, id];
    onChangeContext({ ...context, equipment: nextEquip });
  };

  const handleSyncFromProfile = () => {
    onChangeContext(buildSanitizedSuggestionContext(profile, { startDate: context.startDate }, todayKey));
    setSaveBanner({
      type: 'info',
      text: 'Đã nạp mục tiêu, nhóm cơ và dụng cụ từ hồ sơ Phase 1 (không gửi tên nhân vật hay chỉ số đầu vào).',
    });
  };

  const runSuggestionFetch = async (origin: SuggestionOrigin) => {
    setLoadingOrigin(origin);
    setLastAttemptedOrigin(origin);
    setFetchError(null);
    setSaveBanner(null);

    const sanitizedContext = buildSanitizedSuggestionContext(null, context, todayKey);
    const outcome =
      origin === 'web_reference'
        ? await fetchWebReferenceSuggestions(sanitizedContext, {
            useProxy: Boolean(aiStatus?.webSourceProxy),
          })
        : await fetchAiSuggestions(sanitizedContext);

    setLoadingOrigin(null);

    if (outcome.status === 'error') {
      // Preserve user filters and any existing edited draft on failure (AC4.4)
      setFetchError(outcome.error);
      return;
    }

    onChangeActiveDraft(outcome.draft);
    setSessionErrors({});
  };

  const handleUpdateSessionField = (
    localId: string,
    field: 'title' | 'scheduledDate',
    value: string,
  ) => {
    if (!activeDraft || isCurrentDraftImported) return;
    onChangeActiveDraft({
      ...activeDraft,
      sessions: activeDraft.sessions.map((s) =>
        s.localId === localId ? { ...s, [field]: value } : s,
      ),
    });
    if (sessionErrors[localId]?.[field]) {
      setSessionErrors((prev) => ({
        ...prev,
        [localId]: { ...prev[localId], [field]: undefined },
      }));
    }
  };

  const handleUpdateExercise = (
    localId: string,
    exId: string,
    field: 'name' | 'targetValue' | 'unit',
    value: string,
  ) => {
    if (!activeDraft || isCurrentDraftImported) return;
    onChangeActiveDraft({
      ...activeDraft,
      sessions: activeDraft.sessions.map((s) => {
        if (s.localId !== localId) return s;
        return {
          ...s,
          exercises: s.exercises.map((ex) =>
            ex.id === exId
              ? {
                  ...ex,
                  [field]: field === 'unit' ? (value as ExerciseUnitId) : value,
                }
              : ex,
          ),
        };
      }),
    });
    if (sessionErrors[localId]?.exerciseRows?.[exId]) {
      setSessionErrors((prev) => {
        const current = prev[localId];
        if (!current?.exerciseRows) return prev;
        const nextRows = { ...current.exerciseRows };
        delete nextRows[exId];
        return {
          ...prev,
          [localId]: { ...current, exerciseRows: nextRows },
        };
      });
    }
  };

  const handleAddExercise = (localId: string) => {
    if (!activeDraft || isCurrentDraftImported) return;
    onChangeActiveDraft({
      ...activeDraft,
      sessions: activeDraft.sessions.map((s) =>
        s.localId === localId
          ? {
              ...s,
              exercises: [...s.exercises, createEmptyExerciseDraft(generateEntityId('ex'))],
            }
          : s,
      ),
    });
  };

  const handleRemoveExercise = (localId: string, exId: string) => {
    if (!activeDraft || isCurrentDraftImported) return;
    onChangeActiveDraft({
      ...activeDraft,
      sessions: activeDraft.sessions.map((s) => {
        if (s.localId !== localId || s.exercises.length <= 1) return s;
        return {
          ...s,
          exercises: s.exercises.filter((ex) => ex.id !== exId),
        };
      }),
    });
  };

  const handleAddDraftSession = () => {
    if (!activeDraft || isCurrentDraftImported) return;
    const lastDate = activeDraft.sessions[activeDraft.sessions.length - 1]?.scheduledDate ?? todayKey;
    const nextSession: SuggestionSessionDraft = {
      localId: generateEntityId('sugg'),
      title: `Buổi bổ sung #${activeDraft.sessions.length + 1}`,
      scheduledDate: addDaysToDateKey(lastDate, 2),
      exercises: [
        {
          id: generateEntityId('ex'),
          name: 'Plank giữ thẳng thân',
          targetValue: '60',
          unit: 'seconds',
        },
      ],
    };
    onChangeActiveDraft({
      ...activeDraft,
      sessions: [...activeDraft.sessions, nextSession],
    });
  };

  const handleRemoveDraftSession = (localId: string) => {
    if (!activeDraft || isCurrentDraftImported || activeDraft.sessions.length <= 1) return;
    onChangeActiveDraft({
      ...activeDraft,
      sessions: activeDraft.sessions.filter((s) => s.localId !== localId),
    });
  };

  const handleCancelDraft = () => {
    onChangeActiveDraft(null);
    setSessionErrors({});
    setSaveBanner({
      type: 'info',
      text: 'Đã hủy bản nháp gợi ý. Lịch tập Phase 2 hiện tại không bị thay đổi.',
    });
  };

  const handleSaveDraftAtomic = () => {
    if (!activeDraft) return;
    const outcome = onImportDraft(activeDraft.draftId, activeDraft.origin, activeDraft.sessions);
    if (outcome.status === 'rejected') {
      setSessionErrors(outcome.sessionErrors ?? {});
      setSaveBanner({ type: 'error', text: outcome.message });
      return;
    }
    if (outcome.status === 'already_imported') {
      setSessionErrors({});
      setSaveBanner({ type: 'info', text: outcome.message });
      return;
    }

    setSessionErrors({});
    setSaveBanner({
      type: 'success',
      text: `Đã lưu nguyên tử ${outcome.sessions.length} buổi tập vào Lịch tập (mã bản nháp ${activeDraft.draftId.slice(0, 14)}...). Các buổi đúng ngày hôm nay đã sẵn sàng ở Quest hôm nay!`,
    });
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="mx-auto w-full max-w-5xl space-y-6"
    >
      {/* Top Overview Panel */}
      <div className="hud-panel rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-[0.2em] text-sky-400 uppercase">
              [ Phase 4 // Gợi ý bài tập &amp; Lịch thông minh ]
            </p>
            <h1 className="font-display mt-1 text-2xl font-bold tracking-wide text-white uppercase sm:text-3xl">
              Gợi ý từ Nguồn web &amp; AI
            </h1>
            <p className="mt-1 text-sm text-slate-300">
              Nhận bản nháp buổi tập phù hợp mục tiêu, nhóm cơ và dụng cụ. Kiểm tra nguồn tham
              khảo, chỉnh sửa trực tiếp rồi lưu nguyên tử vào lịch.
            </p>
          </div>

          <button
            type="button"
            data-testid="btn-go-manual-schedule"
            onClick={onOpenSchedule}
            className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-4 py-2 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-500/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          >
            <PenLine className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Lập lịch thủ công</span>
          </button>
        </div>

        {/* Distinct 3-Channel Comparison Badges */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div
            data-testid="channel-badge-web"
            className="rounded-xl border border-sky-400/35 bg-sky-500/10 p-3.5"
          >
            <div className="flex items-center gap-2 text-sky-300">
              <Globe className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="text-xs font-bold tracking-wider uppercase">
                Nguồn web tham khảo
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              Dùng Wikimedia API công khai (<span className="text-sky-200">không cần API key</span>
              ), hiển thị liên kết <code className="text-sky-200">https://</code> thật khớp bài
              tập.
            </p>
          </div>

          <div
            data-testid="channel-badge-ai"
            className="rounded-xl border border-violet-400/35 bg-violet-500/10 p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-violet-300">
                <Bot className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="text-xs font-bold tracking-wider uppercase">Gợi ý AI</span>
              </div>
              <span
                data-testid="ai-proxy-status-pill"
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                  aiStatus?.status === 'ready'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-amber-500/20 text-amber-200'
                }`}
              >
                {aiStatus === null
                  ? 'Đang kiểm tra'
                  : aiStatus.status === 'ready'
                    ? 'Sẵn sàng'
                    : aiStatus.status === 'not_configured'
                      ? 'Chưa cấu hình'
                      : 'Chưa bật proxy'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              {aiStatus?.message ??
                'Gọi qua AI Proxy phía máy chủ (khóa API không nằm trong trình duyệt).'}
            </p>
          </div>

          <div
            data-testid="channel-badge-manual"
            className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-3.5"
          >
            <div className="flex items-center gap-2 text-emerald-300">
              <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="text-xs font-bold tracking-wider uppercase">Lịch thủ công</span>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              Luôn khả dụng kể cả khi ngoại tuyến hoặc dịch vụ ngoài gặp lỗi. Dữ liệu Phase 1–3
              tách biệt an toàn.
            </p>
          </div>
        </div>

        {/* Privacy Notice */}
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-2.5 text-xs text-slate-300">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          <p>
            <strong className="text-slate-100">Bảo vệ quyền riêng tư:</strong> Yêu cầu gợi ý chỉ
            gửi mục tiêu, nhóm cơ, dụng cụ, thời lượng và số buổi —{' '}
            <strong className="text-emerald-300">
              tuyệt đối không gửi tên nhân vật hay chỉ số bài kiểm tra đầu vào
            </strong>{' '}
            ra dịch vụ ngoài.
          </p>
        </div>
      </div>

      {/* Filter / Context Form */}
      <div className="hud-panel rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold tracking-wide text-white uppercase">
              1. Thiết lập bối cảnh gợi ý
            </h2>
            <p className="text-xs text-slate-400">
              Ngày địa phương hiện tại:{' '}
              <span className="text-sky-300">{formatDisplayDate(todayKey)}</span>
            </p>
          </div>
          {profile && (
            <button
              type="button"
              onClick={handleSyncFromProfile}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-1.5 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/20"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Nạp từ hồ sơ Phase 1</span>
            </button>
          )}
        </div>

        <div className="mt-5 space-y-5">
          {/* Goal */}
          <div>
            <label
              htmlFor="suggest-goal-select"
              className="block text-xs font-semibold tracking-wider text-slate-300 uppercase"
            >
              Mục tiêu tập luyện
            </label>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
              {TRAINING_GOALS.map((goal) => {
                const selected = context.goal === goal.id;
                return (
                  <button
                    key={goal.id}
                    type="button"
                    data-testid={`suggest-goal-${goal.id}`}
                    aria-pressed={selected}
                    onClick={() => onChangeContext({ ...context, goal: goal.id as TrainingGoalId })}
                    className={`min-h-[44px] cursor-pointer rounded-xl border px-3 py-2 text-left text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
                      selected
                        ? 'border-sky-400 bg-sky-500/20 text-white shadow-[0_0_12px_rgba(56,189,248,0.2)]'
                        : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {goal.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Muscle Groups */}
          <div>
            <p className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
              Nhóm cơ mục tiêu (chọn ít nhất 1)
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {MUSCLE_GROUPS.map((muscle) => {
                const selected = context.muscleGroups.includes(muscle.id);
                return (
                  <button
                    key={muscle.id}
                    type="button"
                    data-testid={`suggest-muscle-${muscle.id}`}
                    aria-pressed={selected}
                    onClick={() => handleToggleMuscle(muscle.id)}
                    className={`min-h-[40px] cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
                      selected
                        ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                        : 'border-slate-700/80 bg-slate-950/60 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {muscle.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Equipment */}
          <div>
            <p className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
              Dụng cụ khả dụng (chọn ít nhất 1)
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {EQUIPMENT_OPTIONS.map((eq) => {
                const selected = context.equipment.includes(eq.id);
                return (
                  <button
                    key={eq.id}
                    type="button"
                    data-testid={`suggest-equipment-${eq.id}`}
                    aria-pressed={selected}
                    onClick={() => handleToggleEquipment(eq.id)}
                    className={`min-h-[40px] cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400 ${
                      selected
                        ? 'border-violet-400 bg-violet-500/20 text-violet-100'
                        : 'border-slate-700/80 bg-slate-950/60 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {eq.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Duration, Sessions Per Week, Start Date */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="suggest-duration"
                className="block text-xs font-semibold tracking-wider text-slate-300 uppercase"
              >
                Thời lượng mỗi buổi
              </label>
              <select
                id="suggest-duration"
                data-testid="suggest-duration-select"
                value={context.sessionDurationMinutes}
                onChange={(e) =>
                  onChangeContext({
                    ...context,
                    sessionDurationMinutes: Number(e.target.value),
                  })
                }
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-400 focus:outline-none"
              >
                {ALLOWED_DURATION_OPTIONS.map((mins) => (
                  <option key={mins} value={mins}>
                    {mins} phút / buổi
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="suggest-sessions-count"
                className="block text-xs font-semibold tracking-wider text-slate-300 uppercase"
              >
                Số buổi gợi ý
              </label>
              <select
                id="suggest-sessions-count"
                data-testid="suggest-sessions-select"
                value={context.sessionsPerWeek}
                onChange={(e) =>
                  onChangeContext({
                    ...context,
                    sessionsPerWeek: Number(e.target.value),
                  })
                }
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-400 focus:outline-none"
              >
                {ALLOWED_SESSIONS_PER_WEEK.map((count) => (
                  <option key={count} value={count}>
                    {count} buổi / tuần
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="suggest-start-date"
                className="block text-xs font-semibold tracking-wider text-slate-300 uppercase"
              >
                Ngày bắt đầu (địa phương)
              </label>
              <input
                id="suggest-start-date"
                data-testid="suggest-start-date-input"
                type="date"
                value={context.startDate}
                onChange={(e) =>
                  onChangeContext({
                    ...context,
                    startDate: e.target.value,
                  })
                }
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-400 focus:outline-none"
              />
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col gap-3 pt-1 sm:flex-row">
            <button
              type="button"
              data-testid="btn-fetch-web-suggestions"
              disabled={loadingOrigin !== null}
              onClick={() => runSuggestionFetch('web_reference')}
              className="inline-flex min-h-[48px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-sky-400/60 bg-sky-500/20 px-4 py-2.5 text-sm font-bold text-white shadow-[0_0_20px_rgba(56,189,248,0.2)] transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loadingOrigin === 'web_reference' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Globe className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {loadingOrigin === 'web_reference'
                  ? 'Đang tra cứu nguồn web...'
                  : 'Nhận gợi ý từ Nguồn web (không cần key)'}
              </span>
            </button>

            <button
              type="button"
              data-testid="btn-fetch-ai-suggestions"
              disabled={loadingOrigin !== null}
              onClick={() => runSuggestionFetch('ai_assistant')}
              className="inline-flex min-h-[48px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-violet-400/60 bg-violet-500/20 px-4 py-2.5 text-sm font-bold text-violet-100 transition hover:bg-violet-500/30 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loadingOrigin === 'ai_assistant' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {loadingOrigin === 'ai_assistant'
                  ? 'Đang gọi AI Proxy...'
                  : 'Nhận gợi ý từ AI (Server Proxy)'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Fetch Error Banner (Preserves Filters + Existing Draft) */}
      {fetchError && (
        <div
          role="alert"
          data-testid="suggestion-error-banner"
          className="rounded-2xl border border-rose-500/50 bg-rose-950/40 p-4 sm:p-5"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-bold text-rose-200">
                  {fetchError.code === 'not_configured'
                    ? 'AI chưa được cấu hình (not_configured)'
                    : 'Không thể tải gợi ý lúc này'}
                </p>
                <span className="rounded-full border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-200">
                  {fetchError.code}
                </span>
              </div>
              <p className="mt-1 text-sm text-rose-100/90">{fetchError.message}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {fetchError.retryable && lastAttemptedOrigin && (
                  <button
                    type="button"
                    data-testid="btn-retry-suggestion"
                    disabled={loadingOrigin !== null}
                    onClick={() => runSuggestionFetch(lastAttemptedOrigin)}
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-rose-300/50 bg-rose-500/20 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-rose-500/30"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Thử lại</span>
                  </button>
                )}
                {fetchError.code === 'not_configured' && (
                  <button
                    type="button"
                    onClick={() => runSuggestionFetch('web_reference')}
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/50 bg-sky-500/20 px-3.5 py-1.5 text-xs font-bold text-sky-100 transition hover:bg-sky-500/30"
                  >
                    <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Dùng Nguồn web tham khảo</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenSchedule}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/25"
                >
                  <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Chuyển sang Lập lịch thủ công</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Save / Cancel Status Banner */}
      {saveBanner && (
        <div
          role={saveBanner.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          data-testid="suggestion-save-banner"
          className={`rounded-2xl border p-4 ${
            saveBanner.type === 'success'
              ? 'border-emerald-400/50 bg-emerald-950/40 text-emerald-100'
              : saveBanner.type === 'error'
                ? 'border-rose-500/50 bg-rose-950/40 text-rose-100'
                : 'border-sky-400/40 bg-sky-950/40 text-sky-100'
          }`}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              {saveBanner.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
              ) : (
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-sky-300" aria-hidden="true" />
              )}
              <p className="text-sm">{saveBanner.text}</p>
            </div>
            {saveBanner.type === 'success' && (
              <div className="flex shrink-0 flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onOpenSchedule}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/50 bg-sky-500/20 px-3 py-1.5 text-xs font-bold text-white"
                >
                  <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Xem Lịch tập</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenQuests}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-100"
                >
                  <Swords className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Mở Quest hôm nay</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Editable Suggestion Draft Workspace */}
      {activeDraft && (
        <div
          data-testid="suggestion-draft-panel"
          className="hud-panel space-y-5 rounded-2xl p-5 sm:p-6"
        >
          <div className="flex flex-col gap-3 border-b border-slate-800 pb-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  data-testid="draft-origin-badge"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold uppercase ${
                    activeDraft.origin === 'web_reference'
                      ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                      : 'border-violet-400/50 bg-violet-500/20 text-violet-200'
                  }`}
                >
                  {activeDraft.origin === 'web_reference' ? (
                    <>
                      <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Nguồn web tham khảo</span>
                    </>
                  ) : (
                    <>
                      <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Gợi ý AI</span>
                    </>
                  )}
                </span>
                <span className="text-xs text-slate-400">{activeDraft.providerLabel}</span>
                {isCurrentDraftImported && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-500/20 px-2.5 py-0.5 text-xs font-bold text-emerald-200">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Đã lưu vào lịch
                  </span>
                )}
              </div>
              <h2 className="font-display mt-2 text-xl font-bold text-white uppercase">
                2. Chỉnh sửa bản nháp trước khi lưu
              </h2>
              <p className="mt-1 text-sm text-slate-300">{activeDraft.summary}</p>
            </div>
          </div>

          {/* Verified HTTPS Citations */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4">
            <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-sky-300 uppercase">
              <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Nguồn tham khảo đã xác thực ({activeDraft.references.length})</span>
            </div>

            {activeDraft.references.length > 0 ? (
              <ul className="mt-3 space-y-2.5" data-testid="draft-references-list">
                {activeDraft.references.map((ref) => (
                  <li
                    key={ref.id}
                    className="rounded-lg border border-slate-800/90 bg-slate-900/60 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <a
                        href={ref.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="draft-reference-link"
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-300 underline-offset-2 hover:text-sky-200 hover:underline"
                      >
                        <span>{ref.title}</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </a>
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                        {ref.sourceDomain}
                      </span>
                    </div>
                    {ref.snippet && (
                      <p className="mt-1 text-xs leading-relaxed text-slate-400">{ref.snippet}</p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs text-slate-400">
                Bản nháp từ Gợi ý AI không đính kèm liên kết nguồn web (hệ thống chỉ hiển thị liên
                kết <code>https://</code> thật và không tự bịa nguồn).
              </p>
            )}
          </div>

          {/* Editable Sessions */}
          <div className="space-y-4">
            {activeDraft.sessions.map((session, sIdx) => {
              const sErr = sessionErrors[session.localId];
              return (
                <div
                  key={session.localId}
                  data-testid={`draft-session-card-${sIdx}`}
                  className={`rounded-xl border p-4 ${
                    sErr
                      ? 'border-rose-500/60 bg-rose-950/15'
                      : 'border-slate-800 bg-slate-950/60'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold tracking-wider text-sky-300 uppercase">
                      Buổi #{sIdx + 1} · {formatShortDate(session.scheduledDate)}
                    </span>
                    <div className="flex items-center gap-2">
                      {!isCurrentDraftImported && (
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateSessionField(session.localId, 'scheduledDate', todayKey)
                          }
                          className="min-h-[34px] cursor-pointer rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 text-xs font-semibold text-sky-200 hover:bg-sky-500/20"
                        >
                          Đặt hôm nay
                        </button>
                      )}
                      {!isCurrentDraftImported && activeDraft.sessions.length > 1 && (
                        <button
                          type="button"
                          aria-label={`Xóa buổi ${sIdx + 1}`}
                          onClick={() => handleRemoveDraftSession(session.localId)}
                          className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Xóa buổi</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor={`draft-title-${session.localId}`}
                        className="block text-xs font-medium text-slate-300"
                      >
                        Tên buổi tập
                      </label>
                      <input
                        id={`draft-title-${session.localId}`}
                        data-testid={`draft-session-title-${sIdx}`}
                        type="text"
                        disabled={isCurrentDraftImported}
                        value={session.title}
                        onChange={(e) =>
                          handleUpdateSessionField(session.localId, 'title', e.target.value)
                        }
                        className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-sky-400 focus:outline-none disabled:opacity-60"
                      />
                      {sErr?.title && (
                        <p className="mt-1 text-xs text-rose-300">{sErr.title}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor={`draft-date-${session.localId}`}
                        className="block text-xs font-medium text-slate-300"
                      >
                        Ngày tập (YYYY-MM-DD)
                      </label>
                      <input
                        id={`draft-date-${session.localId}`}
                        data-testid={`draft-session-date-${sIdx}`}
                        type="date"
                        disabled={isCurrentDraftImported}
                        value={session.scheduledDate}
                        onChange={(e) =>
                          handleUpdateSessionField(session.localId, 'scheduledDate', e.target.value)
                        }
                        className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-sky-400 focus:outline-none disabled:opacity-60"
                      />
                      {sErr?.scheduledDate && (
                        <p className="mt-1 text-xs text-rose-300">{sErr.scheduledDate}</p>
                      )}
                    </div>
                  </div>

                  {/* Exercises */}
                  <div className="mt-3 space-y-2">
                    <p className="text-xs font-semibold text-slate-400 uppercase">
                      Danh sách bài tập
                    </p>
                    {sErr?.exercises && (
                      <p className="text-xs text-rose-300">{sErr.exercises}</p>
                    )}

                    {session.exercises.map((ex, eIdx) => {
                      const rowErr = sErr?.exerciseRows?.[ex.id];
                      return (
                        <div
                          key={ex.id}
                          className="grid grid-cols-1 gap-2 rounded-lg border border-slate-800/80 bg-slate-900/60 p-2.5 sm:grid-cols-12"
                        >
                          <div className="sm:col-span-5">
                            <label
                              htmlFor={`ex-name-${ex.id}`}
                              className="sr-only"
                            >
                              Tên bài tập #{eIdx + 1}
                            </label>
                            <input
                              id={`ex-name-${ex.id}`}
                              data-testid={`draft-ex-name-${sIdx}-${eIdx}`}
                              type="text"
                              disabled={isCurrentDraftImported}
                              placeholder="Tên bài tập"
                              value={ex.name}
                              onChange={(e) =>
                                handleUpdateExercise(session.localId, ex.id, 'name', e.target.value)
                              }
                              className="min-h-[40px] w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-white focus:border-sky-400 focus:outline-none disabled:opacity-60"
                            />
                            {rowErr?.name && (
                              <p className="mt-1 text-xs text-rose-300">{rowErr.name}</p>
                            )}
                          </div>

                          <div className="sm:col-span-3">
                            <label
                              htmlFor={`ex-target-${ex.id}`}
                              className="sr-only"
                            >
                              Chỉ tiêu #{eIdx + 1}
                            </label>
                            <input
                              id={`ex-target-${ex.id}`}
                              data-testid={`draft-ex-target-${sIdx}-${eIdx}`}
                              type="text"
                              inputMode="decimal"
                              disabled={isCurrentDraftImported}
                              placeholder="Chỉ tiêu"
                              value={ex.targetValue}
                              onChange={(e) =>
                                handleUpdateExercise(
                                  session.localId,
                                  ex.id,
                                  'targetValue',
                                  e.target.value,
                                )
                              }
                              className="min-h-[40px] w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-white tabular-nums focus:border-sky-400 focus:outline-none disabled:opacity-60"
                            />
                            {rowErr?.targetValue && (
                              <p className="mt-1 text-xs text-rose-300">{rowErr.targetValue}</p>
                            )}
                          </div>

                          <div className="sm:col-span-3">
                            <label
                              htmlFor={`ex-unit-${ex.id}`}
                              className="sr-only"
                            >
                              Đơn vị #{eIdx + 1}
                            </label>
                            <select
                              id={`ex-unit-${ex.id}`}
                              data-testid={`draft-ex-unit-${sIdx}-${eIdx}`}
                              disabled={isCurrentDraftImported}
                              value={ex.unit}
                              onChange={(e) =>
                                handleUpdateExercise(session.localId, ex.id, 'unit', e.target.value)
                              }
                              className="min-h-[40px] w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-white focus:border-sky-400 focus:outline-none disabled:opacity-60"
                            >
                              {EXERCISE_UNITS.map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.label}
                                </option>
                              ))}
                            </select>
                            {rowErr?.unit && (
                              <p className="mt-1 text-xs text-rose-300">{rowErr.unit}</p>
                            )}
                          </div>

                          <div className="flex items-center justify-end sm:col-span-1">
                            {!isCurrentDraftImported && session.exercises.length > 1 && (
                              <button
                                type="button"
                                aria-label={`Xóa bài tập ${ex.name || eIdx + 1}`}
                                onClick={() => handleRemoveExercise(session.localId, ex.id)}
                                className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {!isCurrentDraftImported && (
                      <button
                        type="button"
                        onClick={() => handleAddExercise(session.localId)}
                        className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-400/50 hover:text-sky-200"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Thêm bài tập</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {!isCurrentDraftImported && (
              <button
                type="button"
                onClick={handleAddDraftSession}
                className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl border border-dashed border-slate-700 bg-slate-950/50 px-4 py-2 text-xs font-semibold text-slate-300 hover:border-sky-400/50 hover:text-sky-200"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Thêm buổi vào bản nháp</span>
              </button>
            )}
          </div>

          {/* Save Atomic / Cancel Footer */}
          <div className="flex flex-col gap-3 border-t border-slate-800 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              data-testid="btn-cancel-draft"
              onClick={handleCancelDraft}
              className="inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-slate-500"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span>{isCurrentDraftImported ? 'Đóng bản nháp' : 'Hủy bản nháp'}</span>
            </button>

            <button
              type="button"
              data-testid="btn-save-draft-atomic"
              disabled={isCurrentDraftImported}
              onClick={handleSaveDraftAtomic}
              className="inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-emerald-400/60 bg-emerald-500/20 px-6 py-2.5 text-sm font-bold text-white shadow-[0_0_20px_rgba(16,185,129,0.2)] transition hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>
                {isCurrentDraftImported
                  ? 'Bản nháp đã lưu vào Lịch'
                  : `Lưu nguyên tử ${activeDraft.sessions.length} buổi vào Lịch tập`}
              </span>
            </button>
          </div>
        </div>
      )}
    </motion.section>
  );
}
