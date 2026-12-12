import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Dice5,
  History,
  Info,
  Package,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import { EXERCISE_UNIT_MAP, getUnitShortLabel } from '../domain/phase2Constants';
import {
  BOSS_CHALLENGES,
  EQUIPMENT_CATALOG_MAP,
  QUEST_LOOT_RULES,
} from '../domain/phase3Constants';
import { getNextBossAttemptId } from '../domain/phase3Engine';
import type {
  BossArtworkId,
  BossAttemptOutcome,
  BossAttemptRecord,
  BossChallengeDefinition,
  EquipmentMutationOutcome,
  LootLedgerEntry,
} from '../domain/phase3Types';
import {
  CollapsiblePanel,
  EASE_OUT_EXPO,
  PageSection,
  StaggerItem,
  StaggerList,
} from './MotionPrimitives';
import { BossEmblemSvg } from './Phase3Artwork';

interface BossArenaViewProps {
  bossHistory: BossAttemptRecord[];
  lootLedger: LootLedgerEntry[];
  activeRngSeed: string;
  onSubmitBossAttempt: (
    bossId: string,
    attemptId: string,
    rawActualValue: string,
  ) => BossAttemptOutcome;
  onSetRngSeed: (seed: string) => EquipmentMutationOutcome;
  onOpenInventory: () => void;
}

const BOSS_GLOW_BY_ART: Record<BossArtworkId, string> = {
  iron_warden: 'from-sky-500/20 via-sky-500/5 to-transparent',
  sandstorm_sentinel: 'from-amber-500/20 via-amber-500/5 to-transparent',
  shadow_zephyr: 'from-violet-500/20 via-violet-500/5 to-transparent',
};

export function BossArenaView({
  bossHistory,
  lootLedger,
  activeRngSeed,
  onSubmitBossAttempt,
  onSetRngSeed,
  onOpenInventory,
}: BossArenaViewProps) {
  const shouldReduceMotion = useReducedMotion();

  const [attemptIdsByBoss, setAttemptIdsByBoss] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const boss of BOSS_CHALLENGES) {
      initial[boss.id] = getNextBossAttemptId(bossHistory, boss.id);
    }
    return initial;
  });

  const [inputsByBoss, setInputsByBoss] = useState<Record<string, string>>({});
  const [errorsByBoss, setErrorsByBoss] = useState<Record<string, string>>({});
  const [seedInput, setSeedInput] = useState<string>(activeRngSeed);
  useEffect(() => {
    setSeedInput(activeRngSeed);
  }, [activeRngSeed]);
  const [showLootRules, setShowLootRules] = useState<boolean>(false);
  const [notice, setNotice] = useState<{
    type: 'victory' | 'defeat' | 'info' | 'error';
    title: string;
    detail: string;
    droppedItemName?: string;
  } | null>(null);

  const submittingRef = useRef<Set<string>>(new Set());
  const [submittingBossId, setSubmittingBossId] = useState<string | null>(null);

  const attemptIdSet = useMemo(
    () => new Set(bossHistory.map((a) => a.attemptId)),
    [bossHistory],
  );

  const victoryCount = useMemo(
    () => bossHistory.filter((a) => a.outcome === 'victory').length,
    [bossHistory],
  );

  const handleInputChange = (bossId: string, value: string) => {
    setInputsByBoss((prev) => ({ ...prev, [bossId]: value }));
    setErrorsByBoss((prev) => {
      if (!prev[bossId]) return prev;
      const next = { ...prev };
      delete next[bossId];
      return next;
    });
  };

  const handlePrepareRetry = (bossId: string) => {
    const nextId = getNextBossAttemptId(bossHistory, bossId);
    setAttemptIdsByBoss((prev) => ({ ...prev, [bossId]: nextId }));
    setInputsByBoss((prev) => ({ ...prev, [bossId]: '' }));
    setErrorsByBoss((prev) => {
      const next = { ...prev };
      delete next[bossId];
      return next;
    });
  };

  const handleSubmit = (boss: BossChallengeDefinition, event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current.has(boss.id)) {
      return;
    }

    const activeAttemptId =
      attemptIdsByBoss[boss.id] ?? getNextBossAttemptId(bossHistory, boss.id);
    const rawValue = inputsByBoss[boss.id] ?? '';

    submittingRef.current.add(boss.id);
    setSubmittingBossId(boss.id);

    try {
      const outcome = onSubmitBossAttempt(boss.id, activeAttemptId, rawValue);

      if (outcome.status === 'recorded') {
        setErrorsByBoss((prev) => {
          const next = { ...prev };
          delete next[boss.id];
          return next;
        });

        if (outcome.attempt.outcome === 'victory') {
          const rollPct =
            outcome.lootEntry !== undefined
              ? `${(outcome.lootEntry.rollValue * 100).toFixed(2)}% / ${(outcome.lootEntry.dropRate * 100).toFixed(0)}%`
              : '';
          setNotice({
            type: 'victory',
            title: `Chiến thắng ${boss.name}`,
            detail:
              outcome.droppedItem && outcome.lootEntry?.itemName
                ? `Đạt ${outcome.attempt.actualValue} / ${boss.targetValue} ${getUnitShortLabel(boss.unit)} (${outcome.attempt.attemptId}). Roll ${rollPct}, rơi trang bị: ${outcome.lootEntry.itemName}.`
                : `Đạt ${outcome.attempt.actualValue} / ${boss.targetValue} ${getUnitShortLabel(boss.unit)} (${outcome.attempt.attemptId}). Roll ${rollPct}, lượt này không rơi trang bị.`,
            droppedItemName: outcome.lootEntry?.itemName,
          });
        } else {
          setNotice({
            type: 'defeat',
            title: `Chưa vượt qua ${boss.name}`,
            detail: `Kết quả ${outcome.attempt.actualValue} ${getUnitShortLabel(boss.unit)} chưa đạt mốc ${boss.targetValue} ${getUnitShortLabel(boss.unit)} (${outcome.attempt.attemptId}). Lượt thua không xét rơi đồ; bấm "Thử lại (lượt mới)" khi sẵn sàng.`,
          });
        }
      } else if (outcome.status === 'already_recorded') {
        setNotice({
          type: 'info',
          title: 'Lượt thử đã được ghi nhận trước đó',
          detail: outcome.message,
        });
      } else {
        if (outcome.fieldError) {
          setErrorsByBoss((prev) => ({ ...prev, [boss.id]: outcome.fieldError! }));
        }
        setNotice({
          type: 'error',
          title: 'Chưa thể ghi nhận kết quả Boss',
          detail: outcome.message,
        });
      }
    } finally {
      submittingRef.current.delete(boss.id);
      setSubmittingBossId(null);
    }
  };

  const handleApplySeed = (event: React.FormEvent) => {
    event.preventDefault();
    const outcome = onSetRngSeed(seedInput);
    if (outcome.status === 'ok') {
      setSeedInput(outcome.state.activeRngSeed);
      setNotice({
        type: 'info',
        title: outcome.state.activeRngSeed ? 'Đã bật Seed RNG tái lập' : 'Đã về chế độ ngẫu nhiên',
        detail: outcome.message,
      });
    } else {
      setNotice({
        type: 'error',
        title: 'Không lưu được cấu hình Seed RNG',
        detail: outcome.message,
      });
    }
  };

  return (
    <PageSection className="mx-auto w-full max-w-5xl space-y-5">
      {/* Arena Overview Header */}
      <div className="surface-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="font-display text-3xl font-bold tracking-wide text-white uppercase sm:text-4xl">
              Đấu trường Boss
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Nhập kết quả thực tế cho từng thử thách. Lượt thắng sẽ xét rơi trang bị một lần theo
              mã lượt.
            </p>
          </div>

          <div className="surface-inset flex flex-wrap items-center gap-3 rounded-xl px-4 py-3">
            <div>
              <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Chiến tích
              </span>
              <p
                data-testid="boss-victory-summary"
                className="font-display text-2xl leading-none font-bold text-white tabular-nums"
              >
                {victoryCount} thắng{' '}
                <span className="text-sm font-medium text-slate-400">
                  / {bossHistory.length} lượt
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenInventory}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/85 px-3.5 py-2 text-xs font-semibold text-slate-100 transition-colors hover:border-sky-400/50 hover:text-sky-200"
            >
              <Package className="h-4 w-4 text-sky-400" aria-hidden="true" />
              Kho trang bị
            </button>
          </div>
        </div>

        {/* Loot Rules & Reproducible Seed Panel */}
        <div className="surface-inset mt-5 rounded-xl">
          <button
            type="button"
            data-testid="toggle-loot-rules-btn"
            onClick={() => setShowLootRules((prev) => !prev)}
            aria-expanded={showLootRules}
            className="flex min-h-[42px] w-full cursor-pointer items-center justify-between gap-2 px-4 py-2.5 text-left text-xs font-medium text-slate-200 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-sky-400 sm:text-sm"
          >
            <span className="inline-flex flex-wrap items-center gap-2">
              <Info className="h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
              <span>Tỉ lệ rơi đồ &amp; Seed RNG</span>
              {activeRngSeed ? (
                <span className="rounded-md border border-amber-400/35 bg-amber-500/12 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                  Seed: {activeRngSeed}
                </span>
              ) : (
                <span className="text-xs text-slate-400">(Ngẫu nhiên chuẩn)</span>
              )}
            </span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
                showLootRules ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          <CollapsiblePanel isOpen={showLootRules}>
            <div className="space-y-4 border-t border-slate-800/80 px-4 py-4 text-xs leading-relaxed text-slate-300">
              <div className="space-y-1.5">
                <p>
                  • <strong className="text-emerald-300">Quy tắc xét rơi đồ:</strong> Xét đúng 1 lần
                  theo khóa duy nhất{' '}
                  <code className="rounded bg-slate-800/90 px-1 py-0.5 text-sky-200">
                    quest:&lt;sessionId&gt;
                  </code>{' '}
                  hoặc{' '}
                  <code className="rounded bg-slate-800/90 px-1 py-0.5 text-sky-200">
                    boss:&lt;attemptId&gt;
                  </code>{' '}
                  (chỉ tính khi thắng Boss).
                </p>
                <p>
                  • <strong className="text-sky-300">Tỉ lệ rơi Quest:</strong>{' '}
                  {Math.round(QUEST_LOOT_RULES.standardDropRate * 100)}% (thường) ·{' '}
                  {Math.round(QUEST_LOOT_RULES.perfectDropRate * 100)}% (đạt đủ mọi chỉ tiêu).
                </p>
                <p>
                  • <strong className="text-rose-300">Tỉ lệ rơi Boss:</strong> Kaelen (70%), Voryn
                  (75%), Zephyra (80%).
                </p>
                <p>
                  • <strong className="text-amber-300">Thử lại:</strong> Sau khi nộp một lượt, bấm{' '}
                  <strong>Thử lại (lượt mới)</strong> để cấp mã lượt mới.
                </p>
              </div>

              <form
                onSubmit={handleApplySeed}
                className="flex flex-col gap-2 rounded-lg border border-slate-800 bg-[#050811]/85 p-3 sm:flex-row sm:items-end"
              >
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="phase3-rng-seed-input"
                    className="flex items-center gap-1.5 text-xs font-semibold text-amber-200"
                  >
                    <Dice5 className="h-3.5 w-3.5" aria-hidden="true" />
                    Seed RNG tái lập (tùy chọn)
                  </label>
                  <input
                    id="phase3-rng-seed-input"
                    data-testid="rng-seed-input"
                    type="text"
                    value={seedInput}
                    onChange={(e) => setSeedInput(e.target.value)}
                    placeholder="Để trống nếu dùng ngẫu nhiên, hoặc nhập chuỗi seed cố định"
                    className="mt-1.5 min-h-[40px] w-full rounded-lg border border-slate-700/90 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-2 focus:outline-amber-400"
                  />
                </div>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="submit"
                    data-testid="apply-rng-seed-btn"
                    className="min-h-[40px] cursor-pointer rounded-lg border border-amber-400/45 bg-amber-500/16 px-3.5 py-1.5 text-xs font-semibold text-amber-100 hover:bg-amber-500/26"
                  >
                    Áp dụng Seed
                  </button>
                  {activeRngSeed && (
                    <button
                      type="button"
                      data-testid="clear-rng-seed-btn"
                      onClick={() => {
                        setSeedInput('');
                        onSetRngSeed('');
                      }}
                      className="min-h-[40px] cursor-pointer rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                    >
                      Xóa Seed
                    </button>
                  )}
                </div>
              </form>
            </div>
          </CollapsiblePanel>
        </div>
      </div>

      {/* Feedback Banner */}
      <AnimatePresence>
        {notice && (
          <motion.div
            key="boss-notice"
            initial={shouldReduceMotion ? false : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
            role={notice.type === 'error' ? 'alert' : 'status'}
            data-testid="boss-notice-banner"
            className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3.5 text-sm ${
              notice.type === 'victory'
                ? 'border-emerald-500/45 bg-emerald-950/50 text-emerald-100'
                : notice.type === 'defeat'
                  ? 'border-amber-500/45 bg-amber-950/45 text-amber-100'
                  : notice.type === 'error'
                    ? 'border-rose-500/45 bg-rose-950/50 text-rose-100'
                    : 'border-sky-500/40 bg-sky-950/45 text-sky-100'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {notice.type === 'victory' ? (
                <Trophy className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" aria-hidden="true" />
              ) : notice.type === 'defeat' ? (
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
              ) : notice.type === 'error' ? (
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-sky-300" aria-hidden="true" />
              )}
              <div>
                <p className="font-semibold">{notice.title}</p>
                <p className="mt-0.5 text-xs opacity-90">{notice.detail}</p>
                {notice.droppedItemName && (
                  <button
                    type="button"
                    onClick={onOpenInventory}
                    className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-emerald-400/45 bg-emerald-500/18 px-2.5 py-1 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/28"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Mở kho trang bị {notice.droppedItemName}
                  </button>
                )}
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

      {/* Boss Challenge Cards */}
      <StaggerList className="grid grid-cols-1 gap-4">
        {BOSS_CHALLENGES.map((boss) => {
          const unitMeta = EXERCISE_UNIT_MAP[boss.unit];
          const activeAttemptId =
            attemptIdsByBoss[boss.id] ?? getNextBossAttemptId(bossHistory, boss.id);
          const isCurrentAttemptRecorded = attemptIdSet.has(activeAttemptId);
          const fieldError = errorsByBoss[boss.id];
          const rawValue = inputsByBoss[boss.id] ?? '';
          const isSubmitting = submittingBossId === boss.id;
          const poolItems = boss.dropPool
            .map((id) => EQUIPMENT_CATALOG_MAP[id]?.name)
            .filter(Boolean);

          return (
            <StaggerItem key={boss.id}>
              <form
                onSubmit={(e) => handleSubmit(boss, e)}
                noValidate
                data-testid={`boss-card-${boss.id}`}
                className="surface-card-interactive rounded-2xl p-5 sm:p-6"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-3.5">
                    <div
                      className={`relative shrink-0 overflow-hidden rounded-xl border border-slate-800 bg-gradient-to-br p-2 ${BOSS_GLOW_BY_ART[boss.artworkId]}`}
                    >
                      <BossEmblemSvg artworkId={boss.artworkId} className="relative z-10 h-14 w-14" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md border border-rose-400/35 bg-rose-500/12 px-2 py-0.5 text-[11px] font-bold text-rose-200 uppercase">
                          Hạng {boss.rankTag}
                        </span>
                        <span className="rounded-md border border-slate-700/80 bg-slate-900/80 px-2 py-0.5 text-[11px] font-semibold text-slate-300 tabular-nums">
                          Rơi đồ {Math.round(boss.dropRate * 100)}%
                        </span>
                      </div>
                      <h2 className="font-display mt-1 text-2xl font-bold tracking-wide text-white">
                        {boss.name}
                      </h2>
                      <p className="text-xs font-medium text-sky-300/90">{boss.title}</p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-400">{boss.lore}</p>
                    </div>
                  </div>

                  <div className="surface-inset shrink-0 rounded-xl px-3.5 py-2.5 text-xs">
                    <p className="text-[11px] text-slate-400">Mã lượt</p>
                    <p
                      data-testid={`boss-attempt-id-${boss.id}`}
                      className="mt-0.5 font-mono font-semibold text-sky-300"
                    >
                      {activeAttemptId}
                    </p>
                  </div>
                </div>

                {/* Challenge Target & Drop Pool */}
                <div className="surface-inset mt-4 grid grid-cols-1 gap-4 rounded-xl p-3.5 sm:grid-cols-2">
                  <div>
                    <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      Điều kiện thắng
                    </p>
                    <p className="mt-1 text-sm font-semibold text-white">
                      {boss.exerciseName}:{' '}
                      <span className="text-sky-300 tabular-nums">
                        ≥ {boss.targetValue} {unitMeta.shortLabel}
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400">{boss.winConditionText}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      Trang bị có thể rơi ({Math.round(boss.dropRate * 100)}%)
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {poolItems.map((name) => (
                        <span
                          key={name}
                          className="rounded-md border border-slate-800 bg-slate-900/90 px-2.5 py-0.5 text-[11px] font-medium text-slate-200"
                        >
                          {name}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Actual Result Input & Actions */}
                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div className="w-full sm:max-w-xs">
                    <label
                      htmlFor={`boss-input-${boss.id}`}
                      className="block text-xs font-semibold text-slate-300"
                    >
                      Kết quả thực tế ({unitMeta.label})
                    </label>
                    <div className="relative mt-1.5 flex items-center">
                      <input
                        id={`boss-input-${boss.id}`}
                        data-testid={`boss-input-${boss.id}`}
                        type="number"
                        inputMode="decimal"
                        step={unitMeta.step}
                        min={0}
                        value={rawValue}
                        onChange={(e) => handleInputChange(boss.id, e.target.value)}
                        placeholder={`Nhập số (${unitMeta.shortLabel})`}
                        aria-invalid={Boolean(fieldError)}
                        className={`min-h-[44px] w-full rounded-lg border bg-[#050811] py-2 pr-14 pl-3 text-sm font-semibold text-white tabular-nums placeholder:font-normal placeholder:text-slate-500 focus:outline-2 focus:outline-sky-400 ${
                          fieldError ? 'border-rose-500/80' : 'border-slate-700/90'
                        }`}
                      />
                      <span className="pointer-events-none absolute right-3 text-xs font-medium text-slate-400">
                        {unitMeta.shortLabel}
                      </span>
                    </div>
                    {fieldError && (
                      <p
                        role="alert"
                        data-testid={`boss-error-${boss.id}`}
                        className="mt-1.5 text-xs font-medium text-rose-400"
                      >
                        {fieldError}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <motion.button
                      type="submit"
                      disabled={isSubmitting}
                      whileTap={shouldReduceMotion ? undefined : { scale: 0.985 }}
                      data-testid={`boss-submit-${boss.id}`}
                      className="btn-sheen inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-rose-400/50 bg-gradient-to-r from-rose-600 to-orange-600 px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-300 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Swords className="h-4 w-4" aria-hidden="true" />
                      {isSubmitting ? 'Đang đối chiếu...' : 'Xác nhận kết quả'}
                    </motion.button>

                    {isCurrentAttemptRecorded && (
                      <button
                        type="button"
                        data-testid={`boss-retry-${boss.id}`}
                        onClick={() => handlePrepareRetry(boss.id)}
                        className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/14 px-4 py-2.5 text-sm font-semibold text-sky-100 transition-colors hover:bg-sky-500/24"
                      >
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        Thử lại (lượt mới)
                      </button>
                    )}
                  </div>
                </div>
              </form>
            </StaggerItem>
          );
        })}
      </StaggerList>

      {/* Boss Attempt History */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-sky-400" aria-hidden="true" />
          <h2 className="font-display text-xl font-bold tracking-wide text-white uppercase">
            Lịch sử đấu Boss ({bossHistory.length})
          </h2>
        </div>

        {bossHistory.length === 0 ? (
          <div className="surface-inset rounded-xl p-5 text-center text-xs text-slate-400">
            Chưa có lượt đấu nào. Nhập kết quả ở trên để bắt đầu trận đầu tiên.
          </div>
        ) : (
          <div
            className="surface-card divide-y divide-slate-800/80 overflow-hidden rounded-2xl"
            data-testid="boss-history-list"
          >
            {bossHistory.map((attempt) => (
              <article
                key={attempt.attemptId}
                data-testid={`boss-attempt-row-${attempt.attemptId}`}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase ${
                        attempt.outcome === 'victory'
                          ? 'border-emerald-400/40 bg-emerald-500/12 text-emerald-200'
                          : 'border-amber-400/40 bg-amber-500/12 text-amber-200'
                      }`}
                    >
                      {attempt.outcome === 'victory' ? 'Thắng' : 'Thua'}
                    </span>
                    <h3 className="font-display text-lg font-bold text-white">
                      {attempt.bossName}
                    </h3>
                    <span className="font-mono text-[11px] text-slate-400">
                      {attempt.attemptId}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                    {attempt.exerciseName}:{' '}
                    <strong className="text-slate-100">
                      {attempt.actualValue} {getUnitShortLabel(attempt.unit)}
                    </strong>{' '}
                    / mốc {attempt.targetValue} {getUnitShortLabel(attempt.unit)}
                  </p>
                </div>

                <div className="text-right text-xs">
                  {attempt.outcome === 'victory' ? (
                    attempt.droppedItemName ? (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-violet-400/40 bg-violet-500/12 px-2.5 py-1 font-semibold text-violet-200">
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        Rơi: {attempt.droppedItemName}
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-lg border border-slate-800 bg-slate-900/75 px-2.5 py-1 text-slate-400 tabular-nums">
                        Không rơi đồ
                        {attempt.rollValue !== undefined && attempt.dropRate !== undefined
                          ? ` (${(attempt.rollValue * 100).toFixed(1)}% ≥ ${(attempt.dropRate * 100).toFixed(0)}%)`
                          : ''}
                      </span>
                    )
                  ) : (
                    <span className="inline-flex items-center rounded-lg border border-slate-800 bg-[#050811]/70 px-2.5 py-1 text-slate-400">
                      Không xét rơi đồ
                    </span>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Loot Ledger Summary */}
      {lootLedger.length > 0 && (
        <div className="space-y-3">
          <h2 className="font-display text-lg font-bold tracking-wide text-slate-200 uppercase">
            Sổ cái xét rơi đồ ({lootLedger.length})
          </h2>
          <div
            className="surface-card divide-y divide-slate-800/80 overflow-hidden rounded-2xl"
            data-testid="loot-ledger-list"
          >
            {lootLedger.map((entry) => (
              <div
                key={entry.sourceKey}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-100">{entry.sourceLabel}</p>
                  <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {entry.sourceKey} ·{' '}
                    {entry.sourceKind === 'chest'
                      ? 'Thưởng đảm bảo 100%'
                      : `Roll ${(entry.rollValue * 100).toFixed(2)}% / ${(entry.dropRate * 100).toFixed(0)}%`}
                    {entry.seedUsed ? ` · Seed: ${entry.seedUsed}` : ''}
                  </p>
                </div>
                <span
                  className={`rounded-md border px-2.5 py-0.5 font-semibold ${
                    entry.dropped
                      ? 'border-emerald-400/40 bg-emerald-500/12 text-emerald-200'
                      : 'border-slate-800 bg-slate-900/80 text-slate-400'
                  }`}
                >
                  {entry.dropped ? `Nhận: ${entry.itemName}` : 'Không rơi'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </PageSection>
  );
}
