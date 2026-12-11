import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
  RefreshCw,
  Sparkles,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import {
  classifySessionDate,
  formatDisplayDate,
  formatShortDate,
} from '../domain/dateUtils';
import { EXERCISE_UNIT_MAP, getUnitShortLabel, XP_RULES } from '../domain/phase2Constants';
import type {
  CompleteQuestOutcome,
  LevelProgress,
  QuestInputDraft,
  SessionMutationOutcome,
  WorkoutSession,
  XpLedgerEntry,
} from '../domain/phase2Types';
import { QUEST_LOOT_RULES } from '../domain/phase3Constants';
import type {
  FlushPendingQuestLootsResult,
  PendingQuestLootItem,
  QuestLootOutcome,
} from '../domain/phase3Types';
import { getTodayActiveQuests } from '../domain/workoutEngine';

export interface CompleteQuestWithLootResult {
  questOutcome: CompleteQuestOutcome;
  lootOutcome?: QuestLootOutcome;
}

interface TodayQuestsViewProps {
  sessions: WorkoutSession[];
  xpLedger: XpLedgerEntry[];
  levelProgress: LevelProgress;
  todayKey: string;
  pendingQuestLoots: PendingQuestLootItem[];
  onCompleteQuest: (sessionId: string, inputs: QuestInputDraft) => CompleteQuestWithLootResult;
  onRetryPendingLoot: () => FlushPendingQuestLootsResult;
  onRescheduleToToday: (sessionId: string) => SessionMutationOutcome;
  onOpenSchedule: () => void;
}

export function TodayQuestsView({
  sessions,
  xpLedger,
  levelProgress,
  todayKey,
  pendingQuestLoots,
  onCompleteQuest,
  onRetryPendingLoot,
  onRescheduleToToday,
  onOpenSchedule,
}: TodayQuestsViewProps) {
  const [inputsBySession, setInputsBySession] = useState<Record<string, QuestInputDraft>>({});
  const [errorsBySession, setErrorsBySession] = useState<
    Record<string, { formError?: string; fieldErrors: Record<string, string> }>
  >({});
  const [notice, setNotice] = useState<{
    type: 'reward' | 'info' | 'error';
    title: string;
    detail: string;
  } | null>(null);
  const [showXpRules, setShowXpRules] = useState(false);

  // Synchronous in-flight guard against rapid double clicks before React commits re-render
  const submittingRef = useRef<Set<string>>(new Set());
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const activeQuests = useMemo(
    () => getTodayActiveQuests(sessions, todayKey),
    [sessions, todayKey],
  );

  const overdueSessions = useMemo(
    () =>
      sessions.filter(
        (s) => s.status === 'planned' && classifySessionDate(s.scheduledDate, todayKey) === 'past',
      ),
    [sessions, todayKey],
  );

  const completedSessions = useMemo(
    () =>
      sessions
        .filter((s) => s.status === 'completed' && s.completion)
        .sort((a, b) =>
          (b.completion?.completedAt ?? '').localeCompare(a.completion?.completedAt ?? ''),
        ),
    [sessions],
  );

  const handleInputChange = (sessionId: string, exerciseId: string, value: string) => {
    setInputsBySession((prev) => ({
      ...prev,
      [sessionId]: {
        ...(prev[sessionId] ?? {}),
        [exerciseId]: value,
      },
    }));
    setErrorsBySession((prev) => {
      const existing = prev[sessionId];
      if (!existing?.fieldErrors[exerciseId] && !existing?.formError) {
        return prev;
      }
      const nextFieldErrors = { ...(existing?.fieldErrors ?? {}) };
      delete nextFieldErrors[exerciseId];
      return {
        ...prev,
        [sessionId]: {
          formError: undefined,
          fieldErrors: nextFieldErrors,
        },
      };
    });
  };

  const handleSubmitQuest = (session: WorkoutSession, event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current.has(session.id)) {
      return;
    }

    submittingRef.current.add(session.id);
    setSubmittingId(session.id);

    try {
      const draftInputs = inputsBySession[session.id] ?? {};
      const { questOutcome: outcome, lootOutcome } = onCompleteQuest(session.id, draftInputs);

      if (outcome.status === 'completed') {
        setErrorsBySession((prev) => {
          const next = { ...prev };
          delete next[session.id];
          return next;
        });

        let lootDetail = '';
        if (lootOutcome?.status === 'evaluated') {
          const rollPct = `${(lootOutcome.lootEntry.rollValue * 100).toFixed(2)}% / ${(lootOutcome.lootEntry.dropRate * 100).toFixed(0)}%`;
          lootDetail = lootOutcome.droppedItem && lootOutcome.lootEntry.itemName
            ? ` | Rơi trang bị: ${lootOutcome.lootEntry.itemName} (Roll ${rollPct}).`
            : ` | Không rơi trang bị (Roll ${rollPct}).`;
        } else if (lootOutcome?.status === 'rejected') {
          lootDetail = ` | Lưu ý loot: ${lootOutcome.message} Lượt xét rơi đồ đã được đưa vào hàng đợi để tự khôi phục đúng 1 lần khi bộ nhớ sẵn sàng.`;
        }

        setNotice({
          type: 'reward',
          title: `Hoàn thành Quest: +${outcome.awardedXp} XP`,
          detail: `Buổi "${outcome.session.title}" đã được ghi nhận. Tổng XP hiện tại: ${outcome.state.totalXp} XP (LV.${1 + Math.floor(outcome.state.totalXp / XP_RULES.xpPerLevel)}).${lootDetail}`,
        });
      } else if (outcome.status === 'already_completed') {
        setNotice({
          type: 'info',
          title: 'Quest đã nhận thưởng trước đó',
          detail: outcome.message,
        });
      } else {
        setErrorsBySession((prev) => ({
          ...prev,
          [session.id]: {
            formError: outcome.message,
            fieldErrors: outcome.fieldErrors ?? {},
          },
        }));
        setNotice({
          type: 'error',
          title: 'Chưa thể hoàn thành Quest',
          detail: outcome.message,
        });
      }
    } finally {
      submittingRef.current.delete(session.id);
      setSubmittingId(null);
    }
  };

  const handleMoveOverdueToToday = (session: WorkoutSession) => {
    const outcome = onRescheduleToToday(session.id);
    if (outcome.status === 'ok') {
      setNotice({
        type: 'info',
        title: 'Đã dời buổi quá hạn về hôm nay',
        detail: `Buổi "${outcome.session.title}" đã mở khóa trong danh sách Quest hôm nay (${formatShortDate(outcome.session.scheduledDate)}).`,
      });
    } else {
      setNotice({
        type: 'error',
        title: 'Không thể dời buổi tập',
        detail: outcome.message,
      });
    }
  };

  const handleRetryPendingLoot = () => {
    const result = onRetryPendingLoot();
    if (result.hadStorageError) {
      setNotice({
        type: 'error',
        title: 'Bộ nhớ vẫn chưa ghi được loot',
        detail: `Còn ${result.remainingPending.length} lượt quest đang chờ xét rơi đồ. Hãy giải phóng bộ nhớ trình duyệt rồi thử lại.`,
      });
      return;
    }

    const evaluated = result.evaluatedOutcomes.filter((o) => o.status === 'evaluated');
    if (evaluated.length === 0) {
      setNotice({
        type: 'info',
        title: 'Đã đồng bộ hàng đợi loot',
        detail: 'Các lượt quest đang chờ đã được đối chiếu trước đó (không xét trùng).',
      });
      return;
    }

    const droppedNames = evaluated
      .map((o) => (o.status === 'evaluated' && o.droppedItem ? o.lootEntry.itemName : null))
      .filter(Boolean) as string[];

    setNotice({
      type: 'reward',
      title: `Đã khôi phục xét rơi đồ cho ${evaluated.length} quest`,
      detail:
        droppedNames.length > 0
          ? `Rơi trang bị: ${droppedNames.join(', ')}. Đã lưu vào Kho đồ.`
          : 'Đã xét rơi đồ thành công (lượt này không rơi trang bị).',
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
      {/* XP Progression HUD */}
      <div className="hud-panel hud-panel-glow rounded-2xl p-5 sm:p-7">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-[0.2em] text-sky-400 uppercase">
              [ Bảng nhiệm vụ hằng ngày ]
            </p>
            <h1 className="font-display mt-1 text-2xl font-bold tracking-wide text-white uppercase sm:text-3xl">
              Quest hôm nay
            </h1>
            <p className="mt-1 text-sm text-slate-300">
              Lịch địa phương:{' '}
              <strong className="text-sky-300" data-testid="quests-today-label">
                {formatDisplayDate(todayKey)}
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-violet-500/35 bg-slate-950/70 px-4 py-3">
            <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl border border-violet-400/50 bg-violet-500/15 text-violet-200">
              <span className="text-[10px] font-semibold tracking-widest uppercase opacity-80">
                LV
              </span>
              <span
                data-testid="quest-level-value"
                className="font-display text-2xl leading-none font-bold tabular-nums"
              >
                {levelProgress.level}
              </span>
            </div>
            <div className="min-w-[160px]">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-xs font-medium text-slate-400 uppercase">Tổng XP</span>
                <span
                  data-testid="quest-total-xp"
                  className="font-display text-2xl font-bold text-violet-300 tabular-nums"
                >
                  {levelProgress.totalXp} XP
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <motion.div
                  initial={false}
                  animate={{ width: `${levelProgress.progressPercent}%` }}
                  transition={{ duration: 0.45, ease: 'easeOut' }}
                  className="h-full rounded-full bg-gradient-to-r from-sky-400 via-violet-400 to-fuchsia-400"
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
                Tiến độ cấp tiếp theo: {levelProgress.xpInLevel} / {levelProgress.xpPerLevel} XP ·{' '}
                {xpLedger.length} quest đã nhận thưởng
              </p>
            </div>
          </div>
        </div>

        {/* XP Rules Collapsible */}
        <div className="mt-5 rounded-xl border border-slate-700/70 bg-slate-900/50">
          <button
            type="button"
            onClick={() => setShowXpRules((prev) => !prev)}
            aria-expanded={showXpRules}
            className="flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-2.5 text-left text-xs font-medium text-sky-200 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-sky-400 sm:text-sm"
          >
            <span className="inline-flex items-center gap-2">
              <Info className="h-4 w-4 text-sky-400" aria-hidden="true" />
              Quy tắc tính XP cố định (chỉ thưởng 1 lần theo mã buổi tập)
            </span>
            {showXpRules ? (
              <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
          </button>

          {showXpRules && (
            <div className="space-y-1.5 border-t border-slate-800 px-4 py-3 text-xs leading-relaxed text-slate-300">
              <p>
                • <strong className="text-sky-300">XP nền hoàn thành Quest:</strong> +
                {XP_RULES.baseQuestXp} XP / buổi.
              </p>
              <p>
                • <strong className="text-emerald-300">XP từng bài tập:</strong> đạt ≥ 100% chỉ
                tiêu = +{XP_RULES.exerciseFullTargetXp} XP; đạt 50%–99% = +
                {XP_RULES.exerciseHalfTargetXp} XP; dưới 50% (nhưng &gt; 0) = +
                {XP_RULES.exerciseMinimalXp} XP.
              </p>
              <p>
                • <strong className="text-amber-300">Thưởng hoàn hảo:</strong> +
                {XP_RULES.fullCompletionBonusXp} XP khi mọi bài tập trong buổi đều đạt ≥ 100% chỉ
                tiêu.
              </p>
              <p>
                • <strong className="text-violet-300">Cấp độ:</strong> mỗi {XP_RULES.xpPerLevel}{' '}
                XP tăng 1 cấp (LV = 1 + floor(Tổng XP / {XP_RULES.xpPerLevel})). Mỗi mã buổi chỉ
                được cộng XP tối đa một lần.
              </p>
              <p>
                • <strong className="text-rose-300">Rơi vật phẩm (Phase 3):</strong> Quest mới hoàn
                thành xét rơi đồ 1 lần duy nhất ({Math.round(QUEST_LOOT_RULES.standardDropRate * 100)}%
                thường · {Math.round(QUEST_LOOT_RULES.perfectDropRate * 100)}% khi đạt đủ mọi chỉ tiêu).
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Reward / Info / Error Banner */}
      <AnimatePresence>
        {notice && (
          <motion.div
            key={`${notice.type}-${notice.title}-${notice.detail}`}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            role={notice.type === 'error' ? 'alert' : 'status'}
            data-testid="quest-notice-banner"
            className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3.5 text-sm ${
              notice.type === 'reward'
                ? 'border-emerald-400/50 bg-emerald-950/55 text-emerald-100'
                : notice.type === 'error'
                  ? 'border-rose-500/50 bg-rose-950/60 text-rose-100'
                  : 'border-sky-400/50 bg-sky-950/55 text-sky-100'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {notice.type === 'reward' ? (
                <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" aria-hidden="true" />
              ) : notice.type === 'error' ? (
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-sky-300" aria-hidden="true" />
              )}
              <div>
                <p className="font-semibold">{notice.title}</p>
                <p className="mt-0.5 text-xs opacity-90">{notice.detail}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Đóng thông báo"
              className="cursor-pointer rounded-md p-1 text-slate-300 hover:bg-slate-800/70 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Pending Quest Loot Recovery Banner (selective Phase 3 storage-write failure) */}
      {pendingQuestLoots.length > 0 && (
        <div
          role="status"
          data-testid="pending-loot-recovery-panel"
          className="hud-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl border-amber-400/50 bg-amber-950/35 px-4 py-3.5 text-xs text-amber-100"
        >
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-amber-200">
              Có {pendingQuestLoots.length} quest đã lưu XP nhưng chưa lưu được kết quả xét rơi đồ
            </p>
            <p className="mt-0.5 text-amber-100/85">
              Tiến độ và XP Phase 2 đã an toàn. Bấm thử lại hoặc tải lại trang khi bộ nhớ trình duyệt
              sẵn sàng để xét rơi đồ đúng 1 lần.
            </p>
          </div>
          <button
            type="button"
            data-testid="retry-pending-loot-btn"
            onClick={handleRetryPendingLoot}
            className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-amber-400/65 bg-amber-500/20 px-3.5 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-500/30"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Thử xét lại rơi đồ
          </button>
        </div>
      )}

      {/* Active Quests Due Today */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-bold tracking-wide text-white uppercase">
            Quest đang mở hôm nay ({activeQuests.length})
          </h2>
          <button
            type="button"
            onClick={onOpenSchedule}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-500/10 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/20"
          >
            <CalendarPlus className="h-4 w-4" aria-hidden="true" />
            Quản lý lịch tập
          </button>
        </div>

        {activeQuests.length === 0 ? (
          <div className="hud-panel rounded-2xl p-7 text-center">
            <Swords className="mx-auto h-9 w-9 text-sky-400/70" aria-hidden="true" />
            <p className="mt-2.5 text-base font-semibold text-white">
              Không có quest nào đang chờ cho hôm nay
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
              Chỉ các buổi tập chưa hoàn thành có ngày tập trùng với hôm nay ({formatShortDate(todayKey)})
              mới xuất hiện tại đây để nhập kết quả thực tế.
            </p>
            <button
              type="button"
              onClick={onOpenSchedule}
              className="mt-4 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-sky-400/60 bg-sky-500/20 px-4 py-2 text-sm font-semibold text-sky-100 hover:bg-sky-500/30"
            >
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              Lập lịch buổi tập mới
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {activeQuests.map((quest) => {
              const questDraft = inputsBySession[quest.id] ?? {};
              const questErrors = errorsBySession[quest.id];
              const isSubmitting = submittingId === quest.id;

              return (
                <form
                  key={quest.id}
                  onSubmit={(e) => handleSubmitQuest(quest, e)}
                  noValidate
                  data-testid={`active-quest-${quest.id}`}
                  className="hud-panel hud-panel-glow rounded-2xl p-5 sm:p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-sky-500/20 pb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-md border border-sky-400/50 bg-sky-500/15 px-2.5 py-0.5 text-xs font-semibold text-sky-200">
                          <Swords className="h-3.5 w-3.5" aria-hidden="true" />
                          Quest hôm nay
                        </span>
                        <span className="text-xs text-slate-300 tabular-nums">
                          {formatDisplayDate(quest.scheduledDate)}
                        </span>
                      </div>
                      <h3 className="font-display mt-1.5 text-2xl font-bold tracking-wide text-white">
                        {quest.title}
                      </h3>
                    </div>
                  </div>

                  {questErrors?.formError && (
                    <div
                      role="alert"
                      className="mt-4 flex items-center gap-2 rounded-lg border border-rose-500/50 bg-rose-950/50 px-3.5 py-2.5 text-xs font-medium text-rose-200"
                    >
                      <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                      <span>{questErrors.formError}</span>
                    </div>
                  )}

                  <div className="mt-4 space-y-3">
                    {quest.exercises.map((ex) => {
                      const unitMeta = EXERCISE_UNIT_MAP[ex.unit];
                      const fieldError = questErrors?.fieldErrors[ex.id];
                      const val = questDraft[ex.id] ?? '';

                      return (
                        <div
                          key={ex.id}
                          className="rounded-xl border border-slate-700/80 bg-slate-900/60 p-3.5"
                        >
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0">
                              <label
                                htmlFor={`quest-input-${quest.id}-${ex.id}`}
                                className="block text-sm font-semibold text-white"
                              >
                                {ex.name}
                              </label>
                              <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                                Chỉ tiêu:{' '}
                                <strong className="text-sky-300">
                                  {ex.targetValue} {unitMeta.shortLabel}
                                </strong>
                              </p>
                            </div>

                            <div className="w-full sm:w-52">
                              <div className="relative flex items-center">
                                <input
                                  id={`quest-input-${quest.id}-${ex.id}`}
                                  data-testid={`quest-input-${quest.id}-${ex.id}`}
                                  type="number"
                                  inputMode="decimal"
                                  step={unitMeta.step}
                                  min={0}
                                  value={val}
                                  onChange={(e) =>
                                    handleInputChange(quest.id, ex.id, e.target.value)
                                  }
                                  placeholder={`Nhập thực tế (${unitMeta.shortLabel})`}
                                  aria-invalid={Boolean(fieldError)}
                                  className={`min-h-[44px] w-full rounded-lg border bg-slate-950/85 py-2 pr-14 pl-3 text-sm font-semibold text-white tabular-nums placeholder:font-normal placeholder:text-slate-500 focus:outline-2 focus:outline-sky-400 ${
                                    fieldError ? 'border-rose-500/80' : 'border-slate-700'
                                  }`}
                                />
                                <span className="pointer-events-none absolute right-3 text-xs font-medium text-slate-400">
                                  {unitMeta.shortLabel}
                                </span>
                              </div>
                            </div>
                          </div>

                          {fieldError && (
                            <p className="mt-1.5 text-xs font-medium text-rose-400">
                              {fieldError}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
                    <p className="text-xs text-slate-400">
                      Tự nhập kết quả thực tế để xác nhận hoàn thành và nhận XP.
                    </p>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      data-testid={`complete-quest-btn-${quest.id}`}
                      className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-emerald-400/70 bg-gradient-to-r from-emerald-500 to-teal-600 px-5 py-2.5 text-sm font-semibold text-white shadow-[0_0_20px_rgba(16,185,129,0.28)] transition-opacity hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      {isSubmitting ? 'Đang ghi nhận...' : 'Hoàn thành Quest & Nhận XP'}
                    </button>
                  </div>
                </form>
              );
            })}
          </div>
        )}
      </div>

      {/* Overdue Sessions Quick Reschedule Helper */}
      {overdueSessions.length > 0 && (
        <div className="hud-panel rounded-2xl border-amber-500/35 p-5">
          <div className="flex items-center gap-2 text-amber-300">
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold tracking-wide uppercase">
              Buổi quá hạn chưa hoàn thành ({overdueSessions.length})
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-300">
            Buổi đã qua ngày không thể nộp kết quả trực tiếp. Bạn có thể dời về hôm nay để mở quest.
          </p>
          <div className="mt-3 space-y-2">
            {overdueSessions.map((session) => (
              <div
                key={session.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-slate-950/65 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">{session.title}</p>
                  <p className="text-xs text-amber-200/90 tabular-nums">
                    Lịch cũ: {formatDisplayDate(session.scheduledDate)} · {session.exercises.length}{' '}
                    bài tập
                  </p>
                </div>
                <button
                  type="button"
                  data-testid={`quest-move-overdue-${session.id}`}
                  onClick={() => handleMoveOverdueToToday(session)}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-amber-400/60 bg-amber-500/20 px-3.5 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-500/30"
                >
                  <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                  Dời về hôm nay
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Completed Quests History */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-emerald-400" aria-hidden="true" />
          <h2 className="font-display text-xl font-bold tracking-wide text-white uppercase">
            Lịch sử Quest đã hoàn thành ({completedSessions.length})
          </h2>
        </div>

        {completedSessions.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-5 text-center text-xs text-slate-400">
            Chưa có quest nào hoàn thành. Hoàn thành quest hôm nay để ghi nhận XP đầu tiên!
          </div>
        ) : (
          <div className="space-y-3">
            {completedSessions.map((session) => {
              const comp = session.completion!;
              return (
                <article
                  key={session.id}
                  data-testid={`completed-quest-${session.id}`}
                  className="hud-panel rounded-2xl border-emerald-500/30 p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-emerald-300 tabular-nums">
                        Hoàn thành ngày {formatShortDate(comp.completedDate)}
                      </p>
                      <h3 className="font-display text-xl font-bold text-white">
                        {session.title}
                      </h3>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-3 py-1 text-sm font-bold text-emerald-200 tabular-nums">
                      <Sparkles className="h-4 w-4" aria-hidden="true" />+
                      {comp.xpBreakdown.totalXp} XP
                    </span>
                  </div>

                  <p className="mt-2 text-xs text-slate-400 tabular-nums">
                    Chi tiết XP: Nền {comp.xpBreakdown.baseXp} + Bài tập{' '}
                    {comp.xpBreakdown.exerciseXp} + Thưởng hoàn hảo{' '}
                    {comp.xpBreakdown.fullCompletionBonus} ={' '}
                    <strong className="text-emerald-300">{comp.xpBreakdown.totalXp} XP</strong>
                  </p>

                  <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {comp.results.map((r) => (
                      <li
                        key={r.exerciseId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/65 px-3 py-2 text-xs"
                      >
                        <span className="font-medium text-slate-200">{r.exerciseName}</span>
                        <span className="tabular-nums">
                          <strong className="text-emerald-300">{r.actualValue}</strong> /{' '}
                          <span className="text-slate-400">
                            {r.targetValue} {getUnitShortLabel(r.unit)}
                          </span>{' '}
                          <span className="text-sky-300">(+{r.xpEarned} XP)</span>
                        </span>
                      </li>
                    ))}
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
