import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertCircle,
  ArrowDownToLine,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Gift,
  Info,
  Medal,
  Package,
  RefreshCw,
  Share2,
  Sparkles,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { RANK_TIERS } from '../domain/constants';
import {
  LEADERBOARD_METRIC_MAP,
  LEADERBOARD_METRICS,
} from '../domain/leaderboardConstants';
import {
  computeLeaderboardSummary,
  encodeHunterCardCode,
  evaluateTop1ChestEligibility,
  formatCountdown,
  getCycleBenchmarkHunters,
  getLeaderboardMetricValue,
  getPendingPowerUpdate,
  rankLeaderboardEntries,
} from '../domain/leaderboardEngine';
import type {
  ChestEligibilityStatus,
  ChestPeriodKind,
  ClaimedChestRecord,
  ClaimLeaderboardChestResult,
  CyclePeriodInfo,
  LeaderboardEntry,
  LeaderboardMetricId,
  LeaderboardMutationOutcome,
  LeaderboardScope,
  LeaderboardState,
  RankedLeaderboardRow,
  SeasonalPeriodInfo,
  SyncLeaderboardSnapshotResult,
} from '../domain/leaderboardTypes';
import { EQUIPMENT_CATALOG_MAP, ITEM_RARITY_META } from '../domain/phase3Constants';
import type { InventoryItemInstance, StatBonus } from '../domain/phase3Types';
import type { HunterRank } from '../domain/types';
import {
  AnimatedNumber,
  CollapsiblePanel,
  EASE_OUT_EXPO,
  PageSection,
  SPRING_SNAPPY,
  StaggerItem,
  StaggerList,
} from './MotionPrimitives';
import { ItemArtworkSvg, RewardChestSvg } from './Phase3Artwork';

interface LeaderboardViewProps {
  selfEntry: LeaderboardEntry;
  hasProfile: boolean;
  leaderboardState: LeaderboardState;
  cycleInfo: CyclePeriodInfo;
  weeklyInfo: SeasonalPeriodInfo;
  monthlyInfo: SeasonalPeriodInfo;
  activeRngSeed: string;
  onSyncPowerNow: () => SyncLeaderboardSnapshotResult;
  onClaimChest: (
    kind: ChestPeriodKind,
    eligibility: ChestEligibilityStatus,
  ) => ClaimLeaderboardChestResult;
  onImportFriendCode: (rawCode: string) => LeaderboardMutationOutcome;
  onRemoveFriend: (friendId: string) => LeaderboardMutationOutcome;
  onOpenProfile: () => void;
  onOpenInventory: () => void;
}

const SCOPE_OPTIONS: { id: LeaderboardScope; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'benchmarks', label: 'Hiệp hội' },
  { id: 'friends', label: 'Bạn bè' },
];

const RANK_FILTER_OPTIONS: { id: HunterRank | 'all'; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'S', label: 'S' },
  { id: 'A', label: 'A' },
  { id: 'B', label: 'B' },
  { id: 'C', label: 'C' },
  { id: 'D', label: 'D' },
  { id: 'E', label: 'E' },
];

const PRIMARY_METRICS = LEADERBOARD_METRICS.filter((m) => m.group === 'primary');
const STAT_METRICS = LEADERBOARD_METRICS.filter((m) => m.group === 'stat');

function getRankMeta(rank: HunterRank) {
  return RANK_TIERS.find((tier) => tier.rank === rank) ?? RANK_TIERS[RANK_TIERS.length - 1];
}

function getSourceBadge(source: LeaderboardEntry['source']): {
  label: string;
  className: string;
} {
  if (source === 'self') {
    return {
      label: 'Bạn',
      className: 'border-sky-400/45 bg-sky-500/18 text-sky-200',
    };
  }
  if (source === 'friend') {
    return {
      label: 'Bạn bè',
      className: 'border-emerald-400/40 bg-emerald-500/16 text-emerald-200',
    };
  }
  return {
    label: 'Mốc chuẩn',
    className: 'border-slate-700/90 bg-slate-800/80 text-slate-300',
  };
}

function getPodiumTheme(position: number) {
  if (position === 1) {
    return {
      borderClass: 'border-amber-400/45 bg-gradient-to-b from-amber-500/[0.11] to-[#0b1120]/88',
      posBadgeClass: 'border-amber-400/50 bg-amber-500/18 text-amber-200',
      scoreClass: 'text-amber-200',
      Icon: Crown,
      iconClass: 'text-amber-300',
    };
  }
  if (position === 2) {
    return {
      borderClass: 'border-slate-400/35 bg-gradient-to-b from-slate-300/[0.08] to-[#0b1120]/88',
      posBadgeClass: 'border-slate-400/45 bg-slate-400/15 text-slate-100',
      scoreClass: 'text-slate-100',
      Icon: Medal,
      iconClass: 'text-slate-200',
    };
  }
  return {
    borderClass: 'border-orange-400/35 bg-gradient-to-b from-orange-500/[0.09] to-[#0b1120]/88',
    posBadgeClass: 'border-orange-400/45 bg-orange-500/16 text-orange-200',
    scoreClass: 'text-orange-200',
    Icon: Award,
    iconClass: 'text-orange-300',
  };
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below when clipboard API is blocked
    }
  }

  if (typeof document === 'undefined') {
    return false;
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function formatBonusSummary(bonus: StatBonus): string[] {
  const parts: string[] = [];
  if (bonus.str > 0) parts.push(`+${bonus.str} STR`);
  if (bonus.vit > 0) parts.push(`+${bonus.vit} VIT`);
  if (bonus.end > 0) parts.push(`+${bonus.end} END`);
  if (bonus.agi > 0) parts.push(`+${bonus.agi} AGI`);
  return parts;
}

export function LeaderboardView({
  selfEntry,
  hasProfile,
  leaderboardState,
  cycleInfo,
  weeklyInfo,
  monthlyInfo,
  activeRngSeed,
  onSyncPowerNow,
  onClaimChest,
  onImportFriendCode,
  onRemoveFriend,
  onOpenProfile,
  onOpenInventory,
}: LeaderboardViewProps) {
  const shouldReduceMotion = useReducedMotion();
  const [scope, setScope] = useState<LeaderboardScope>('all');
  const [metric, setMetric] = useState<LeaderboardMetricId>('effective_power');
  const [rankFilter, setRankFilter] = useState<HunterRank | 'all'>('all');
  const [showSharePanel, setShowSharePanel] = useState(false);
  const [friendCodeInput, setFriendCodeInput] = useState('');
  const [friendCodeError, setFriendCodeError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [revealedChest, setRevealedChest] = useState<{
    record: ClaimedChestRecord;
    items: InventoryItemInstance[];
  } | null>(null);
  const [notice, setNotice] = useState<{
    type: 'ok' | 'error';
    message: string;
  } | null>(null);

  const selfRowRef = useRef<HTMLLIElement | null>(null);
  const copyResetTimerRef = useRef<number | null>(null);
  const claimingRef = useRef<Set<ChestPeriodKind>>(new Set());
  const claimedChestKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    return () => {
      if (copyResetTimerRef.current !== null) {
        window.clearTimeout(copyResetTimerRef.current);
      }
    };
  }, []);

  const cycleBenchmarks = useMemo(
    () => getCycleBenchmarkHunters(cycleInfo.cycleKey),
    [cycleInfo.cycleKey],
  );

  const currentSnapshot = leaderboardState.currentSnapshot;
  const previousSnapshot = leaderboardState.previousSnapshot;
  const hasCurrentCycleSnapshot =
    currentSnapshot !== null && currentSnapshot.cycleKey === cycleInfo.cycleKey;

  const powerDelta12h =
    hasCurrentCycleSnapshot && previousSnapshot
      ? currentSnapshot.selfEntry.effectivePower - previousSnapshot.selfEntry.effectivePower
      : null;

  const rankDelta12h =
    hasCurrentCycleSnapshot && previousSnapshot
      ? previousSnapshot.rankEffectiveAll - currentSnapshot.rankEffectiveAll
      : null;

  const publishedSelf: LeaderboardEntry = useMemo(() => {
    const base = hasCurrentCycleSnapshot ? currentSnapshot.selfEntry : selfEntry;
    return {
      ...base,
      cyclePowerDelta: powerDelta12h ?? 0,
    };
  }, [hasCurrentCycleSnapshot, currentSnapshot, selfEntry, powerDelta12h]);

  const pendingUpdate = useMemo(
    () => getPendingPowerUpdate(selfEntry, currentSnapshot, cycleInfo.cycleKey),
    [selfEntry, currentSnapshot, cycleInfo.cycleKey],
  );

  const allEntries = useMemo(
    () => [publishedSelf, ...cycleBenchmarks, ...leaderboardState.friends],
    [publishedSelf, cycleBenchmarks, leaderboardState.friends],
  );

  const rankedRows = useMemo(
    () => rankLeaderboardEntries(allEntries, metric, { scope, rankFilter }),
    [allEntries, metric, scope, rankFilter],
  );

  const summary = useMemo(() => computeLeaderboardSummary(rankedRows), [rankedRows]);

  const weeklyEligibility = useMemo(
    () =>
      evaluateTop1ChestEligibility({
        kind: 'weekly',
        periodInfo: weeklyInfo,
        publishedSelf,
        cycleBenchmarks,
        friends: leaderboardState.friends,
        hasProfile,
        claimedChests: leaderboardState.claimedChests,
      }),
    [
      weeklyInfo,
      publishedSelf,
      cycleBenchmarks,
      leaderboardState.friends,
      hasProfile,
      leaderboardState.claimedChests,
    ],
  );

  const monthlyEligibility = useMemo(
    () =>
      evaluateTop1ChestEligibility({
        kind: 'monthly',
        periodInfo: monthlyInfo,
        publishedSelf,
        cycleBenchmarks,
        friends: leaderboardState.friends,
        hasProfile,
        claimedChests: leaderboardState.claimedChests,
      }),
    [
      monthlyInfo,
      publishedSelf,
      cycleBenchmarks,
      leaderboardState.friends,
      hasProfile,
      leaderboardState.claimedChests,
    ],
  );

  const selfCode = useMemo(() => encodeHunterCardCode(selfEntry), [selfEntry]);
  const activeMetricMeta = LEADERBOARD_METRIC_MAP[metric];
  const selfRankMeta = getRankMeta(publishedSelf.rank);
  const selfMetricValue = getLeaderboardMetricValue(publishedSelf, metric);

  const podiumRows: RankedLeaderboardRow[] = rankedRows.length >= 3 ? rankedRows.slice(0, 3) : [];
  const personalBest = leaderboardState.personalBest;
  const trimmedSeed = activeRngSeed.trim();

  const handleSyncNow = () => {
    const result = onSyncPowerNow();
    if (result.synced && result.saved) {
      setNotice({
        type: 'ok',
        message:
          result.message ??
          `Đã cập nhật sức mạnh mới (${selfEntry.effectivePower} lực chiến) lên Bảng xếp hạng.`,
      });
    } else if (!result.saved) {
      setNotice({
        type: 'error',
        message: result.message ?? 'Không thể lưu mốc cập nhật sức mạnh.',
      });
    }
  };

  const handleClaimChest = (eligibility: ChestEligibilityStatus) => {
    if (
      claimingRef.current.has(eligibility.kind) ||
      claimedChestKeysRef.current.has(eligibility.chestKey)
    ) {
      return;
    }
    claimingRef.current.add(eligibility.kind);
    try {
      const result = onClaimChest(eligibility.kind, eligibility);
      if (result.status === 'claimed' && result.claimedRecord && result.grantedItems) {
        claimedChestKeysRef.current.add(eligibility.chestKey);
        setRevealedChest({
          record: result.claimedRecord,
          items: result.grantedItems,
        });
        setNotice({
          type: 'ok',
          message: result.message,
        });
      } else {
        if (result.status === 'already_claimed') {
          claimedChestKeysRef.current.add(eligibility.chestKey);
        }
        setNotice({
          type: result.status === 'already_claimed' ? 'ok' : 'error',
          message: result.message,
        });
      }
    } finally {
      claimingRef.current.delete(eligibility.kind);
    }
  };

  const handleCopySelfCode = async () => {
    const copied = await copyTextWithFallback(selfCode);
    if (copied) {
      setCopiedCode(true);
      setNotice({
        type: 'ok',
        message: 'Đã sao chép mã chiến lực của bạn. Gửi mã WL1 này để bạn bè thêm vào bảng.',
      });
      if (copyResetTimerRef.current !== null) {
        window.clearTimeout(copyResetTimerRef.current);
      }
      copyResetTimerRef.current = window.setTimeout(() => {
        setCopiedCode(false);
      }, 2200);
    } else {
      setNotice({
        type: 'error',
        message: 'Trình duyệt chặn tự động sao chép. Hãy bôi đen mã WL1 ở khung trên để sao chép thủ công.',
      });
    }
  };

  const handleImportSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const outcome = onImportFriendCode(friendCodeInput);
    if (outcome.status === 'ok') {
      setFriendCodeInput('');
      setFriendCodeError(null);
      setNotice({
        type: 'ok',
        message: outcome.message,
      });
    } else {
      setFriendCodeError(outcome.message);
      setNotice({
        type: 'error',
        message: outcome.message,
      });
    }
  };

  const handleRemoveFriend = (friendId: string) => {
    const outcome = onRemoveFriend(friendId);
    setNotice({
      type: outcome.status === 'ok' ? 'ok' : 'error',
      message: outcome.message,
    });
  };

  const handleJumpToSelf = () => {
    selfRowRef.current?.scrollIntoView({
      behavior: shouldReduceMotion ? 'auto' : 'smooth',
      block: 'center',
    });
  };

  return (
    <PageSection className="mx-auto w-full max-w-5xl space-y-5">
      {/* Header & Personal Telemetry Card */}
      <div className="surface-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">
            <h1 className="font-display text-3xl font-bold tracking-wide text-white uppercase sm:text-4xl">
              Bảng xếp hạng
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Theo dõi vị trí chiến lực của bạn trước các mốc chuẩn Hiệp hội và danh sách bạn bè.
            </p>
          </div>

          {/* Scope Selector with sliding pill */}
          <div
            role="group"
            aria-label="Phạm vi xếp hạng"
            className="surface-inset inline-flex w-full items-center gap-1 rounded-xl p-1 md:w-auto"
          >
            {SCOPE_OPTIONS.map((item) => {
              const isSelected = scope === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={isSelected}
                  data-testid={`leaderboard-scope-${item.id}`}
                  onClick={() => setScope(item.id)}
                  className={`relative flex min-h-[38px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 md:flex-initial ${
                    isSelected ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="leaderboard-scope-pill"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 rounded-lg border border-sky-400/40 bg-sky-500/18"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                  {item.id === 'friends' && leaderboardState.friends.length > 0 && (
                    <span className="relative z-10 rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200 tabular-nums">
                      {leaderboardState.friends.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* 12-Hour Power Cycle Status Bar */}
        <div
          data-testid="leaderboard-cycle-bar"
          className="surface-inset mt-4 flex flex-wrap items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-xs"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-300 tabular-nums">
            <span className="inline-flex items-center gap-1.5 font-semibold text-white">
              <Clock className="h-3.5 w-3.5 shrink-0 text-sky-400" aria-hidden="true" />
              <span>
                Chu kỳ 12h · Chốt lúc {cycleInfo.slotLabel} ({cycleInfo.dateLabel.slice(0, 5)})
              </span>
            </span>
            {powerDelta12h !== null &&
              rankDelta12h !== null &&
              (powerDelta12h !== 0 || rankDelta12h !== 0) && (
                <span
                  data-testid="leaderboard-cycle-delta"
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                    powerDelta12h > 0 || rankDelta12h > 0
                      ? 'border-emerald-400/40 bg-emerald-500/14 text-emerald-200'
                      : 'border-rose-400/40 bg-rose-500/14 text-rose-200'
                  }`}
                >
                  {powerDelta12h !== 0
                    ? `${powerDelta12h > 0 ? `+${powerDelta12h}` : powerDelta12h} lực chiến`
                    : ''}
                  {powerDelta12h !== 0 && rankDelta12h !== 0 ? ' · ' : ''}
                  {rankDelta12h !== 0
                    ? `${rankDelta12h > 0 ? `+${rankDelta12h}` : rankDelta12h} hạng`
                    : ''}
                </span>
              )}
          </div>

          <span
            data-testid="leaderboard-cycle-countdown"
            className="inline-flex items-center gap-1.5 rounded-md border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-sky-200 tabular-nums"
          >
            Cập nhật tiếp sau {formatCountdown(cycleInfo.msUntilNextRefresh)}
          </span>
        </div>

        {/* Pending Power Update Banner (visible inside same 12h cycle when live stats diverged) */}
        {pendingUpdate.hasPendingPowerUpdate && (
          <div
            data-testid="leaderboard-pending-sync-bar"
            className="mt-3 flex flex-col gap-2.5 rounded-xl border border-sky-400/40 bg-sky-500/[0.11] px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 text-xs">
              <p className="font-semibold text-white">Sức mạnh mới chờ chốt kỳ 12h</p>
              <p className="mt-0.5 text-slate-300 tabular-nums">
                {pendingUpdate.pendingPowerDelta !== 0 ? (
                  <>
                    Sức mạnh hiện tại:{' '}
                    <strong className="text-sky-200">{selfEntry.effectivePower}</strong> (
                    <strong
                      className={
                        pendingUpdate.pendingPowerDelta > 0 ? 'text-emerald-300' : 'text-rose-300'
                      }
                    >
                      {pendingUpdate.pendingPowerDelta > 0
                        ? `+${pendingUpdate.pendingPowerDelta}`
                        : pendingUpdate.pendingPowerDelta}
                    </strong>{' '}
                    so với mốc chốt {publishedSelf.effectivePower}) · Sẽ tự cập nhật kỳ tới
                  </>
                ) : (
                  'Hồ sơ hoặc chỉ số vừa thay đổi so với mốc chốt kỳ 12h · Sẽ tự cập nhật kỳ tới'
                )}
              </p>
            </div>
            <motion.button
              type="button"
              whileTap={shouldReduceMotion ? undefined : { scale: 0.985 }}
              data-testid="leaderboard-sync-now-btn"
              onClick={handleSyncNow}
              className="btn-sheen inline-flex min-h-[38px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-700 to-blue-800 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:from-sky-700 hover:to-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
            >
              <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Cập nhật sức mạnh ngay</span>
            </motion.button>
          </div>
        )}

        {/* Personal Position + Next Rival Progress */}
        <div className="mt-4 grid grid-cols-1 gap-3.5 lg:grid-cols-12">
          {/* Self Position Card */}
          <div
            data-testid="leaderboard-self-summary"
            className="surface-inset flex flex-col justify-between gap-3 rounded-xl p-4 lg:col-span-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className={`flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl border ${selfRankMeta.badgeClass}`}
                >
                  <span className="text-[9px] font-semibold tracking-wider uppercase opacity-80">
                    Hạng
                  </span>
                  <span className="font-display text-2xl leading-none font-bold">
                    {publishedSelf.rank}
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                    Vị trí của bạn · {activeMetricMeta.label}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2">
                    <span
                      data-testid="leaderboard-self-rank"
                      className="font-display text-2xl leading-none font-bold text-white tabular-nums sm:text-3xl"
                    >
                      {summary.selfRow
                        ? `#${summary.selfRow.position} / ${summary.totalCount}`
                        : `Ngoài lọc Hạng ${rankFilter}`}
                    </span>
                    {summary.percentileTop !== null && (
                      <span className="rounded-md border border-amber-400/35 bg-amber-500/14 px-2 py-0.5 text-xs font-semibold text-amber-200 tabular-nums">
                        Top {summary.percentileTop}%
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="text-left sm:text-right">
                <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  {activeMetricMeta.shortLabel}
                </span>
                <p className="font-display mt-0.5 text-3xl leading-none font-bold text-sky-300 tabular-nums sm:text-4xl">
                  <AnimatedNumber
                    value={selfMetricValue}
                    data-testid="leaderboard-self-score"
                  />
                  <span className="ml-1 font-sans text-xs font-medium text-slate-400">
                    {activeMetricMeta.unit}
                  </span>
                </p>
              </div>
            </div>

            <div
              data-testid="leaderboard-personal-best"
              className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5 text-xs text-slate-400 tabular-nums"
            >
              {personalBest ? (
                <>
                  <span>
                    Kỷ lục cá nhân: Lực chiến cao nhất{' '}
                    <strong className="text-slate-100">
                      {personalBest.highestEffectivePower}
                    </strong>{' '}
                    (Thể lực gốc{' '}
                    <strong className="text-slate-200">{personalBest.highestBasePower}</strong>)
                  </span>
                  {personalBest.bestPositionAll !== null && (
                    <span className="text-amber-200">
                      Hạng tốt nhất: <strong>#{personalBest.bestPositionAll}</strong>
                    </span>
                  )}
                </>
              ) : (
                <span>
                  Kỷ lục cá nhân chưa ghi nhận — tạo hồ sơ hoặc nâng chỉ số để hệ thống tự lưu mốc
                  tốt nhất.
                </span>
              )}
            </div>
          </div>

          {/* Next Rival Progress Card */}
          <div
            data-testid="leaderboard-next-rival"
            className="surface-inset flex flex-col justify-between gap-3 rounded-xl p-4 lg:col-span-5"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  Mục tiêu kế tiếp
                </span>
                {summary.selfRow && summary.totalCount > 1 && (
                  <span className="text-xs font-semibold text-sky-300 tabular-nums">
                    {summary.progressToNextRivalPct}%
                  </span>
                )}
              </div>

              {summary.selfRow === null ? (
                <p className="mt-1.5 text-sm text-slate-300">
                  Bạn đang ở Hạng <strong className="text-white">{publishedSelf.rank}</strong>. Chọn
                  lọc &ldquo;Tất cả&rdquo; để xem khoảng cách đến người đứng ngay trên bạn.
                </p>
              ) : summary.totalCount <= 1 ? (
                <p className="mt-1.5 text-sm text-slate-300">
                  Chưa có đối thủ trong phạm vi lọc hiện tại — thêm bạn bè hoặc chuyển sang Hiệp
                  hội để so sánh.
                </p>
              ) : summary.nextRivalRow === null ? (
                <div className="mt-1.5 flex items-center gap-2 text-sm font-semibold text-amber-200">
                  <Crown className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                  <span>Đang dẫn đầu bảng!</span>
                </div>
              ) : summary.gapToNextRival > 0 ? (
                <p className="mt-1.5 text-sm text-slate-200 tabular-nums">
                  Còn{' '}
                  <strong className="text-sky-300">
                    +{summary.gapToNextRival} {activeMetricMeta.unit}
                  </strong>{' '}
                  để vượt{' '}
                  <strong className="text-white">{summary.nextRivalRow.entry.displayName}</strong>{' '}
                  <span className="text-slate-400">(#{summary.nextRivalRow.position})</span>
                </p>
              ) : (
                <p className="mt-1.5 text-sm text-slate-200 tabular-nums">
                  Bằng điểm với{' '}
                  <strong className="text-white">{summary.nextRivalRow.entry.displayName}</strong>{' '}
                  <span className="text-slate-400">(#{summary.nextRivalRow.position})</span> — cần
                  thêm <strong className="text-sky-300">+1 {activeMetricMeta.unit}</strong> để vượt
                  lên
                </p>
              )}

              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-800/90">
                <motion.div
                  initial={shouldReduceMotion ? false : { width: 0 }}
                  animate={{
                    width: `${
                      summary.selfRow && summary.totalCount > 1
                        ? summary.progressToNextRivalPct
                        : 0
                    }%`,
                  }}
                  transition={
                    shouldReduceMotion
                      ? { duration: 0 }
                      : { duration: 0.45, ease: EASE_OUT_EXPO }
                  }
                  className={`bar-shimmer h-full rounded-full ${
                    summary.selfRow && summary.totalCount > 1 && summary.nextRivalRow === null
                      ? 'bg-gradient-to-r from-amber-400 to-yellow-300'
                      : 'bg-gradient-to-r from-sky-400 to-blue-500'
                  }`}
                />
              </div>
            </div>

            {!hasProfile && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5">
                <span className="text-xs text-amber-200">
                  Chưa có hồ sơ tập luyện (đang dùng mức mặc định).
                </span>
                <motion.button
                  type="button"
                  whileTap={shouldReduceMotion ? undefined : { scale: 0.985 }}
                  data-testid="leaderboard-create-profile-btn"
                  onClick={onOpenProfile}
                  className="btn-sheen inline-flex min-h-[36px] cursor-pointer items-center justify-center rounded-lg bg-gradient-to-r from-sky-700 to-blue-800 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:from-sky-700 hover:to-blue-700"
                >
                  Tạo hồ sơ để xếp hạng
                </motion.button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Top 1 Weekly & Monthly Reward Chests */}
      <div
        data-testid="leaderboard-chests-panel"
        className="surface-card space-y-4 rounded-2xl p-4 sm:p-5"
      >
        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Gift className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
            <h2 className="font-display text-xl font-bold tracking-wide text-white uppercase">
              Rương thưởng Top 1 sức mạnh
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>Đạt #1 Lực chiến hoặc #1 STR (Toàn bảng hoặc Bạn bè ≥ 2 người)</span>
            {trimmedSeed && (
              <span className="rounded-md border border-violet-400/35 bg-violet-500/14 px-2 py-0.5 font-mono text-[11px] text-violet-200">
                Seed: {trimmedSeed}
              </span>
            )}
          </div>
        </div>

        {/* Animated Chest Reveal Banner (static key inside AnimatePresence) */}
        <AnimatePresence>
          {revealedChest && (
            <motion.div
              key="chest-reveal"
              initial={shouldReduceMotion ? false : { opacity: 0, y: -10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.98 }}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { duration: 0.28, ease: EASE_OUT_EXPO }
              }
              data-testid="chest-reveal-banner"
              role="status"
              className="rounded-2xl border border-amber-400/50 bg-gradient-to-br from-amber-500/[0.12] via-[#0b1120]/95 to-violet-500/[0.12] p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Sparkles className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                    <span className="font-display text-lg font-bold tracking-wide text-amber-200 uppercase">
                      Mở rương thành công · {revealedChest.record.badgeTitle}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-300">
                    {revealedChest.record.qualifiedReason} · Đã chuyển vào Kho trang bị của bạn.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRevealedChest(null)}
                  aria-label="Đóng khung nhận thưởng rương"
                  className="cursor-pointer rounded-md p-1 text-slate-300 hover:bg-slate-800/70 hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div
                className={`mt-3 grid grid-cols-1 gap-2.5 ${
                  revealedChest.items.length > 1 ? 'sm:grid-cols-2' : ''
                }`}
              >
                {revealedChest.items.map((inst) => {
                  const catalog = EQUIPMENT_CATALOG_MAP[inst.itemId];
                  if (!catalog) return null;
                  const rarityMeta = ITEM_RARITY_META[catalog.rarity];
                  const bonusParts = formatBonusSummary(catalog.statBonus);

                  return (
                    <div
                      key={inst.instanceId}
                      className={`surface-inset flex items-start gap-3 rounded-xl border p-3 ${rarityMeta.borderClass}`}
                    >
                      <ItemArtworkSvg
                        artworkId={catalog.artworkId}
                        className="h-11 w-11 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-white">
                            {catalog.name}
                          </span>
                          <span
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase ${rarityMeta.badgeClass}`}
                          >
                            {rarityMeta.label}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1.5 text-[11px] font-semibold text-sky-200 tabular-nums">
                          {bonusParts.map((part) => (
                            <span
                              key={part}
                              className="rounded border border-sky-400/25 bg-sky-500/10 px-1.5 py-0.5"
                            >
                              {part}
                            </span>
                          ))}
                        </div>
                        {catalog.passive && (
                          <p className="mt-1.5 text-[11px] leading-snug text-violet-200">
                            <strong>{catalog.passive.name}:</strong> {catalog.passive.effectText}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-3.5 flex justify-end">
                <motion.button
                  type="button"
                  whileTap={shouldReduceMotion ? undefined : { scale: 0.985 }}
                  data-testid="chest-reveal-open-inventory-btn"
                  onClick={onOpenInventory}
                  className="btn-sheen inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-700 to-teal-800 px-4 py-2 text-xs font-semibold text-white transition-colors hover:from-emerald-700 hover:to-teal-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
                >
                  <Package className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Mở Kho trang bị</span>
                </motion.button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Weekly & Monthly Chest Cards */}
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {[weeklyEligibility, monthlyEligibility].map((chest) => {
            const isWeekly = chest.kind === 'weekly';
            const title = isWeekly ? 'Rương Quán Quân Tuần' : 'Rương Huyền Thoại Tháng';
            const claimBtnLabel = isWeekly ? 'Mở rương Tuần' : 'Mở rương Tháng';
            const cardBorder = chest.isEligible
              ? isWeekly
                ? 'border-amber-400/55 bg-gradient-to-b from-amber-500/[0.11] to-[#070c18]/90'
                : 'border-violet-400/55 bg-gradient-to-b from-violet-500/[0.12] to-[#070c18]/90'
              : chest.claimedRecord
                ? 'border-emerald-500/40 bg-[#070c18]/85'
                : 'border-slate-800/90 bg-[#070c18]/80';

            return (
              <div
                key={chest.kind}
                data-testid={`chest-card-${chest.kind}`}
                className={`flex flex-col justify-between gap-3.5 rounded-xl border p-4 transition-colors ${cardBorder}`}
              >
                <div className="flex items-start gap-3">
                  <RewardChestSvg
                    kind={chest.kind}
                    isUnlocked={chest.isEligible || Boolean(chest.claimedRecord)}
                    className="h-14 w-14 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <h3 className="font-display text-lg font-bold tracking-wide text-white uppercase">
                        {title}
                      </h3>
                      {chest.claimedRecord ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/45 bg-emerald-500/16 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
                          <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>Đã nhận</span>
                        </span>
                      ) : chest.isEligible ? (
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                            isWeekly
                              ? 'border-amber-400/50 bg-amber-500/18 text-amber-200'
                              : 'border-violet-400/50 bg-violet-500/20 text-violet-200'
                          }`}
                        >
                          <Crown className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>Sẵn sàng mở</span>
                        </span>
                      ) : null}
                    </div>

                    <p className="mt-0.5 text-xs text-slate-300 tabular-nums">
                      {chest.periodInfo.label} · Còn{' '}
                      <strong className="text-slate-100">
                        {formatCountdown(chest.periodInfo.msRemaining)}
                      </strong>
                    </p>
                    <p
                      className={`mt-1 text-xs font-medium ${
                        isWeekly ? 'text-amber-200' : 'text-violet-200'
                      }`}
                    >
                      {chest.rewardSummary}
                    </p>
                  </div>
                </div>

                {/* Chest Status Footer */}
                <div className="border-t border-slate-800/80 pt-3">
                  {chest.claimedRecord ? (
                    <div className="space-y-1 text-xs">
                      <p className="font-semibold text-emerald-200">
                        Danh hiệu: {chest.claimedRecord.badgeTitle}
                      </p>
                      <p className="text-slate-300">
                        Đã nhận:{' '}
                        <strong className="text-white">
                          {chest.claimedRecord.grantedItemNames.join(' + ')}
                        </strong>
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {chest.claimedRecord.qualifiedReason}
                      </p>
                    </div>
                  ) : chest.isEligible ? (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <span className="text-xs font-medium text-slate-200">
                        {chest.qualifiedReason}
                      </span>
                      <motion.button
                        type="button"
                        whileTap={shouldReduceMotion ? undefined : { scale: 0.985 }}
                        data-testid={`claim-chest-${chest.kind}-btn`}
                        onClick={() => handleClaimChest(chest)}
                        className={`btn-sheen inline-flex min-h-[40px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r px-4 py-2 text-xs font-semibold text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                          isWeekly
                            ? 'from-amber-700 to-orange-800 hover:from-amber-800 hover:to-orange-900 focus-visible:outline-amber-400'
                            : 'from-violet-700 to-indigo-800 hover:from-violet-800 hover:to-indigo-900 focus-visible:outline-violet-400'
                        }`}
                      >
                        <Gift className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{claimBtnLabel}</span>
                      </motion.button>
                    </div>
                  ) : !hasProfile ? (
                    <p className="text-xs text-slate-400">
                      Tạo hồ sơ tập luyện để tham gia đua Top 1 và nhận rương thưởng.
                    </p>
                  ) : (
                    <p className="text-xs text-slate-300 tabular-nums">
                      Thiếu{' '}
                      <strong className="text-sky-300">+{chest.gapEffectivePower} lực chiến</strong>{' '}
                      hoặc <strong className="text-amber-200">+{chest.gapStr} STR</strong> để lên
                      Top 1
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Controls: Metric Switcher, Rank Filter & Share / Add Friend Collapsible */}
      <div className="surface-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col gap-3.5">
          {/* Metric Buttons: Primary + 4 Stat Chips */}
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Chỉ tiêu xếp hạng chính">
              {PRIMARY_METRICS.map((item) => {
                const isActive = metric === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={isActive}
                    data-testid={`leaderboard-metric-${item.id}`}
                    onClick={() => setMetric(item.id)}
                    className={`min-h-[38px] cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
                      isActive
                        ? 'border-sky-400/55 bg-sky-500/18 text-white'
                        : 'border-slate-800 bg-[#070c18]/80 text-slate-300 hover:border-slate-700 hover:text-white'
                    }`}
                  >
                    {item.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Xếp hạng theo từng chỉ số">
              <span className="mr-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Chỉ số:
              </span>
              {STAT_METRICS.map((item) => {
                const isActive = metric === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={isActive}
                    data-testid={`leaderboard-metric-${item.id}`}
                    onClick={() => setMetric(item.id)}
                    className={`font-display min-h-[36px] min-w-[46px] cursor-pointer rounded-lg border px-2.5 py-1 text-sm font-bold tracking-wider transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
                      isActive
                        ? 'border-violet-400/55 bg-violet-500/20 text-white'
                        : 'border-slate-800 bg-[#070c18]/80 text-slate-300 hover:border-slate-700 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Rank Tier Filter + Share & Add Friend Toggle */}
          <div className="flex flex-col gap-3 border-t border-slate-800/80 pt-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc theo hạng">
              <span className="mr-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Hạng:
              </span>
              {RANK_FILTER_OPTIONS.map((tier) => {
                const isActive = rankFilter === tier.id;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    aria-pressed={isActive}
                    data-testid={`leaderboard-rank-filter-${tier.id}`}
                    onClick={() => setRankFilter(tier.id)}
                    className={`min-h-[36px] min-w-[36px] cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
                      isActive
                        ? 'border-amber-400/55 bg-amber-500/18 text-amber-100'
                        : 'border-slate-800 bg-[#070c18]/80 text-slate-300 hover:border-slate-700 hover:text-white'
                    }`}
                  >
                    {tier.label}
                  </button>
                );
              })}
            </div>

            <motion.button
              type="button"
              whileTap={shouldReduceMotion ? undefined : { scale: 0.985 }}
              aria-expanded={showSharePanel}
              data-testid="leaderboard-toggle-share-btn"
              onClick={() => setShowSharePanel((prev) => !prev)}
              className="btn-sheen inline-flex min-h-[40px] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-700 to-blue-800 px-4 py-2 text-xs font-semibold text-white transition-colors hover:from-sky-700 hover:to-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
            >
              <Share2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Chia sẻ &amp; Thêm bạn</span>
            </motion.button>
          </div>
        </div>

        {/* Collapsible Share & Import Friend Panel */}
        <CollapsiblePanel isOpen={showSharePanel}>
          <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-800/80 pt-4 lg:grid-cols-2">
            {/* Your Shareable Code */}
            <div className="surface-inset flex flex-col justify-between gap-3 rounded-xl p-4">
              <div>
                <div className="flex items-center gap-2">
                  <Share2 className="h-4 w-4 text-sky-400" aria-hidden="true" />
                  <h2 className="font-display text-lg font-bold tracking-wide text-white uppercase">
                    Mã chiến lực của bạn
                  </h2>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  Mã chứa tên hiển thị, 4 chỉ số, tổng XP và số trận thắng Boss — dùng để bạn bè
                  nhập cục bộ vào bảng xếp hạng.
                </p>
                <div
                  data-testid="leaderboard-self-code"
                  className="mt-2.5 rounded-lg border border-slate-800 bg-[#050811]/90 p-3 font-mono text-xs leading-relaxed break-all text-sky-200 select-all"
                >
                  {selfCode}
                </div>
              </div>

              <motion.button
                type="button"
                whileTap={shouldReduceMotion ? undefined : { scale: 0.985 }}
                data-testid="leaderboard-copy-code-btn"
                onClick={handleCopySelfCode}
                className="btn-sheen inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-700 to-blue-800 px-4 py-2 text-xs font-semibold text-white transition-colors hover:from-sky-700 hover:to-blue-700"
              >
                {copiedCode ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>Đã sao chép mã</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    <span>Sao chép mã</span>
                  </>
                )}
              </motion.button>
            </div>

            {/* Import Friend Code Form */}
            <form
              onSubmit={handleImportSubmit}
              className="surface-inset flex flex-col justify-between gap-3 rounded-xl p-4"
              noValidate
            >
              <div>
                <div className="flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <h2 className="font-display text-lg font-bold tracking-wide text-white uppercase">
                    Thêm bạn bè bằng mã
                  </h2>
                </div>
                <label
                  htmlFor="leaderboard-friend-code-input"
                  className="mt-1 block text-xs text-slate-400"
                >
                  Dán mã bắt đầu bằng <code className="text-slate-200">WL1-</code>. Nếu nhập mã mới
                  của cùng một người bạn, hệ thống tự cập nhật tại chỗ.
                </label>
                <input
                  id="leaderboard-friend-code-input"
                  data-testid="leaderboard-friend-code-input"
                  type="text"
                  value={friendCodeInput}
                  onChange={(e) => {
                    setFriendCodeInput(e.target.value);
                    if (friendCodeError) setFriendCodeError(null);
                  }}
                  placeholder="WL1-..."
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={Boolean(friendCodeError)}
                  aria-describedby={friendCodeError ? 'leaderboard-friend-code-error' : undefined}
                  className={`mt-2.5 w-full rounded-xl border bg-[#050811]/90 px-3.5 py-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus-visible:ring-2 ${
                    friendCodeError
                      ? 'border-rose-500/70 focus:border-rose-400 focus-visible:ring-rose-400/50'
                      : 'border-slate-700/90 focus:border-emerald-400/70 focus-visible:ring-emerald-400/50'
                  }`}
                />
                {friendCodeError && (
                  <p
                    id="leaderboard-friend-code-error"
                    data-testid="leaderboard-friend-code-error"
                    role="alert"
                    className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-300"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{friendCodeError}</span>
                  </p>
                )}
              </div>

              <motion.button
                type="submit"
                whileTap={shouldReduceMotion ? undefined : { scale: 0.985 }}
                data-testid="leaderboard-import-friend-btn"
                className="btn-sheen inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-700 to-teal-800 px-4 py-2 text-xs font-semibold text-white transition-colors hover:from-emerald-700 hover:to-teal-700"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>Thêm vào bảng</span>
              </motion.button>
            </form>
          </div>
        </CollapsiblePanel>
      </div>

      {/* Feedback Banner (static key inside AnimatePresence) */}
      <AnimatePresence>
        {notice && (
          <motion.div
            key="leaderboard-notice"
            initial={shouldReduceMotion ? false : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
            role={notice.type === 'error' ? 'alert' : 'status'}
            data-testid="leaderboard-notice-banner"
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              notice.type === 'ok'
                ? 'border-emerald-500/40 bg-emerald-950/45 text-emerald-100'
                : 'border-rose-500/45 bg-rose-950/50 text-rose-100'
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              )}
              <span>{notice.message}</span>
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

      {/* Top 3 Podium */}
      {podiumRows.length === 3 && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-300" aria-hidden="true" />
            <h2 className="font-display text-xl font-bold tracking-wide text-white uppercase">
              Top 3 dẫn đầu · {activeMetricMeta.label}
            </h2>
          </div>

          <StaggerList
            data-testid="leaderboard-podium"
            className="grid grid-cols-1 gap-3 md:grid-cols-3"
          >
            {podiumRows.map((row) => {
              const theme = getPodiumTheme(row.position);
              const PodiumIcon = theme.Icon;
              const rankMeta = getRankMeta(row.entry.rank);
              const sourceBadge = getSourceBadge(row.entry.source);

              return (
                <StaggerItem key={row.entry.id} className="min-w-0">
                  <article
                    className={`surface-card-interactive flex h-full flex-col justify-between rounded-2xl border p-4 ${
                      row.isSelf
                        ? 'border-sky-400/55 bg-gradient-to-b from-sky-500/[0.14] to-[#0b1120]/90'
                        : theme.borderClass
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold tabular-nums ${theme.posBadgeClass}`}
                        >
                          <PodiumIcon className={`h-3.5 w-3.5 ${theme.iconClass}`} aria-hidden="true" />
                          <span>#{row.position}</span>
                        </span>

                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${sourceBadge.className}`}
                          >
                            {sourceBadge.label}
                          </span>
                          <span
                            className={`font-display rounded-md border px-2 py-0.5 text-xs font-bold ${rankMeta.badgeClass}`}
                          >
                            Hạng {row.entry.rank}
                          </span>
                        </div>
                      </div>

                      <h3 className="font-display mt-3 truncate text-2xl font-bold text-white">
                        {row.entry.displayName}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                        LV.{row.entry.level} · {row.entry.bossVictories} Boss
                        {row.entry.specialty ? ` · ${row.entry.specialty}` : ''}
                      </p>
                    </div>

                    <div className="mt-4 flex items-baseline justify-between gap-2 border-t border-slate-800/75 pt-3 tabular-nums">
                      <div>
                        <span className={`font-display text-3xl leading-none font-bold ${theme.scoreClass}`}>
                          {row.metricValue}
                        </span>
                        <span className="ml-1 text-xs text-slate-400">{activeMetricMeta.unit}</span>
                      </div>
                      <span className="text-xs text-slate-400">
                        Lực chiến <strong className="text-slate-200">{row.entry.effectivePower}</strong>
                      </span>
                    </div>
                  </article>
                </StaggerItem>
              );
            })}
          </StaggerList>
        </div>
      )}

      {/* Full Ranked List */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-sky-400" aria-hidden="true" />
            <h2 className="font-display text-xl font-bold tracking-wide text-white uppercase">
              Danh sách xếp hạng ({rankedRows.length})
            </h2>
          </div>

          {summary.selfRow && summary.selfRow.position > 4 && (
            <button
              type="button"
              data-testid="leaderboard-jump-self-btn"
              onClick={handleJumpToSelf}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-500/14 px-3 py-1.5 text-xs font-semibold text-sky-100 transition-colors hover:bg-sky-500/24"
            >
              <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tới vị trí của bạn (#{summary.selfRow.position})</span>
            </button>
          )}
        </div>

        {/* Helpful prompt in Friends scope when no friends added yet */}
        {scope === 'friends' && leaderboardState.friends.length === 0 && (
          <div className="surface-inset flex flex-col gap-3 rounded-xl p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs text-slate-300">
              <p className="font-semibold text-white">Chưa có bạn bè nào trong bảng</p>
              <p className="mt-0.5 text-slate-400">
                Mở mục &ldquo;Chia sẻ &amp; Thêm bạn&rdquo; để lấy mã WL1 của bạn hoặc dán mã từ bạn
                bè để so sánh trực tiếp.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSharePanel(true)}
              className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-emerald-700 to-teal-800 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:from-emerald-700 hover:to-teal-700"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Thêm bạn ngay</span>
            </button>
          </div>
        )}

        {rankedRows.length === 0 ? (
          <div className="surface-card rounded-2xl p-7 text-center">
            <Trophy className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
            <p className="mt-2.5 text-base font-semibold text-white">
              Không có chiến binh nào khớp bộ lọc hiện tại
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
              Thử chuyển lọc hạng về &ldquo;Tất cả&rdquo; hoặc mở rộng phạm vi sang Hiệp hội.
            </p>
            <button
              type="button"
              onClick={() => {
                setRankFilter('all');
                setScope('all');
              }}
              className="mt-4 inline-flex min-h-[40px] cursor-pointer items-center justify-center rounded-xl border border-sky-400/45 bg-sky-500/16 px-4 py-2 text-xs font-semibold text-sky-100 transition-colors hover:bg-sky-500/24"
            >
              Đặt lại bộ lọc
            </button>
          </div>
        ) : (
          <ol data-testid="leaderboard-list" className="space-y-2.5">
            {rankedRows.map((row) => {
              const rankMeta = getRankMeta(row.entry.rank);
              const sourceBadge = getSourceBadge(row.entry.source);
              const deltaText = row.isSelf
                ? 'Vị trí của bạn'
                : row.deltaFromSelf > 0
                  ? `+${row.deltaFromSelf} so với bạn`
                  : row.deltaFromSelf < 0
                    ? `${row.deltaFromSelf} so với bạn`
                    : 'Bằng điểm bạn';
              const deltaClass = row.isSelf
                ? 'text-sky-300'
                : row.deltaFromSelf > 0
                  ? 'text-amber-300'
                  : row.deltaFromSelf < 0
                    ? 'text-emerald-300'
                    : 'text-slate-300';

              return (
                <li
                  key={row.entry.id}
                  ref={row.isSelf ? selfRowRef : undefined}
                  data-testid={
                    row.isSelf ? 'leaderboard-row-self' : `leaderboard-row-${row.entry.id}`
                  }
                  className={`rounded-xl border px-3.5 py-3 transition-colors sm:px-4 ${
                    row.isSelf
                      ? 'border-sky-400/50 bg-sky-500/[0.08] shadow-[0_0_24px_-12px_rgba(56,189,248,0.45)]'
                      : 'border-slate-800/80 bg-[#0b1120]/78 hover:border-slate-700/90'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2.5 sm:gap-4">
                    {/* Position + Rank + Name */}
                    <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                      <span
                        className={`font-display w-8 shrink-0 text-center text-lg font-bold tabular-nums ${
                          row.position === 1
                            ? 'text-amber-300'
                            : row.position === 2
                              ? 'text-slate-200'
                              : row.position === 3
                                ? 'text-orange-300'
                                : 'text-slate-400'
                        }`}
                      >
                        #{row.position}
                      </span>

                      <span
                        className={`font-display flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-base font-bold ${rankMeta.badgeClass}`}
                        aria-label={`Hạng ${row.entry.rank}`}
                      >
                        {row.entry.rank}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-white sm:text-base">
                            {row.entry.displayName}
                          </span>
                          <span
                            className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${sourceBadge.className}`}
                          >
                            {sourceBadge.label}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-400 tabular-nums">
                          LV.{row.entry.level} · {row.entry.bossVictories} Boss
                          {row.entry.equippedCount > 0 ? ` · ${row.entry.equippedCount}/3 đồ` : ''}
                          {row.entry.specialty ? (
                            <span className="hidden sm:inline"> · {row.entry.specialty}</span>
                          ) : null}
                        </p>
                      </div>
                    </div>

                    {/* Desktop 4 Compact Stats */}
                    <div className="hidden shrink-0 items-center gap-1.5 lg:flex">
                      {(
                        [
                          { key: 'str', label: 'STR', color: 'text-sky-300' },
                          { key: 'vit', label: 'VIT', color: 'text-emerald-300' },
                          { key: 'end', label: 'END', color: 'text-amber-300' },
                          { key: 'agi', label: 'AGI', color: 'text-violet-300' },
                        ] as const
                      ).map((st) => (
                        <span
                          key={st.key}
                          className={`rounded-md border px-2 py-1 text-[11px] tabular-nums ${
                            metric === st.key
                              ? 'border-violet-400/50 bg-violet-500/18 text-white'
                              : 'border-slate-800/90 bg-[#060a14]/80 text-slate-300'
                          }`}
                        >
                          <span className={`font-semibold ${st.color}`}>{st.label}</span>{' '}
                          <strong className="text-white">{row.entry.stats[st.key]}</strong>
                        </span>
                      ))}
                    </div>

                    {/* Metric Score + 12h Delta + Delta vs Self + Optional Remove Friend */}
                    <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                      <div className="text-right tabular-nums">
                        <div className="flex items-baseline justify-end gap-1.5">
                          <p className="font-display text-2xl leading-none font-bold text-white">
                            {row.metricValue}
                            <span className="ml-1 font-sans text-[11px] font-medium text-slate-400">
                              {activeMetricMeta.unit}
                            </span>
                          </p>
                          {(metric === 'effective_power' || metric === 'base_power') &&
                            row.entry.source === 'benchmark' &&
                            typeof row.entry.cyclePowerDelta === 'number' &&
                            row.entry.cyclePowerDelta !== 0 && (
                              <span
                                data-testid={`cycle-delta-${row.entry.id}`}
                                title="Biến động lực chiến kỳ 12h"
                                aria-label={
                                  row.entry.cyclePowerDelta > 0
                                    ? `Tăng ${row.entry.cyclePowerDelta} lực chiến kỳ 12h`
                                    : `Giảm ${Math.abs(row.entry.cyclePowerDelta)} lực chiến kỳ 12h`
                                }
                                className={`rounded border px-1.5 py-0.5 text-[10px] leading-none font-bold tabular-nums ${
                                  row.entry.cyclePowerDelta > 0
                                    ? 'border-emerald-400/35 bg-emerald-500/14 text-emerald-200'
                                    : 'border-rose-400/35 bg-rose-500/14 text-rose-200'
                                }`}
                              >
                                {row.entry.cyclePowerDelta > 0
                                  ? `+${row.entry.cyclePowerDelta}`
                                  : row.entry.cyclePowerDelta}
                              </span>
                            )}
                        </div>
                        <p className={`mt-1 text-[11px] font-medium ${deltaClass}`}>{deltaText}</p>
                      </div>

                      {row.entry.source === 'friend' && (
                        <button
                          type="button"
                          data-testid={`leaderboard-remove-friend-${row.entry.id}`}
                          aria-label={`Xóa ${row.entry.displayName} khỏi bảng xếp hạng`}
                          onClick={() => handleRemoveFriend(row.entry.id)}
                          className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900/75 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-rose-400/55 hover:text-rose-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="hidden sm:inline">Xóa</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Mobile / Tablet 4 Compact Stats Strip */}
                  <div className="mt-2.5 grid grid-cols-4 gap-1.5 border-t border-slate-800/70 pt-2 lg:hidden">
                    {(
                      [
                        { key: 'str', label: 'STR', color: 'text-sky-300' },
                        { key: 'vit', label: 'VIT', color: 'text-emerald-300' },
                        { key: 'end', label: 'END', color: 'text-amber-300' },
                        { key: 'agi', label: 'AGI', color: 'text-violet-300' },
                      ] as const
                    ).map((st) => (
                      <div
                        key={st.key}
                        className={`flex items-center justify-center gap-1 rounded-md border px-1.5 py-1 text-[11px] tabular-nums ${
                          metric === st.key
                            ? 'border-violet-400/50 bg-violet-500/18 text-white'
                            : 'border-slate-800/80 bg-[#060a14]/75 text-slate-300'
                        }`}
                      >
                        <span className={`font-semibold ${st.color}`}>{st.label}</span>
                        <strong className="text-white">{row.entry.stats[st.key]}</strong>
                      </div>
                    ))}
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        {/* Transparent local-data note */}
        <p className="flex items-start gap-2 px-1 text-xs leading-relaxed text-slate-400">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          <span>
            Các tài khoản &ldquo;Mốc chuẩn&rdquo; là chỉ số tham chiếu cục bộ theo từng hạng; bạn
            có thể trao đổi mã WL1 để so sánh trực tiếp với bạn bè.
          </span>
        </p>
      </div>
    </PageSection>
  );
}
