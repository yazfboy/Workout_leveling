import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ChevronDown,
  Dumbbell,
  Edit3,
  Flame,
  Info,
  Package,
  RotateCcw,
  Shield,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  EQUIPMENT_OPTIONS,
  MUSCLE_GROUPS,
  RANK_TIERS,
  TRAINING_GOALS,
} from '../domain/constants';
import type { EffectiveStatsBreakdown } from '../domain/phase3Types';
import type { SavedHunterRecord } from '../domain/types';
import {
  AnimatedNumber,
  CollapsiblePanel,
  EASE_OUT_EXPO,
  PageSection,
  SPRING_SMOOTH,
  StaggerItem,
  StaggerList,
  StatRadarChart,
} from './MotionPrimitives';

interface CharacterStatusSheetProps {
  record: SavedHunterRecord;
  effectiveBreakdown?: EffectiveStatsBreakdown;
  onOpenInventory?: () => void;
  onEdit: () => void;
  onReset: () => void;
}

const STAT_META = [
  {
    key: 'str' as const,
    code: 'STR',
    name: 'Sức mạnh',
    icon: Dumbbell,
    barClass: 'from-sky-400 to-blue-500',
    iconClass: 'text-sky-300 bg-sky-500/12 border-sky-400/25',
    source: 'Hít đất & Squat',
  },
  {
    key: 'vit' as const,
    code: 'VIT',
    name: 'Thể lực & Core',
    icon: Shield,
    barClass: 'from-emerald-400 to-teal-500',
    iconClass: 'text-emerald-300 bg-emerald-500/12 border-emerald-400/25',
    source: 'Plank & Squat',
  },
  {
    key: 'end' as const,
    code: 'END',
    name: 'Sức bền',
    icon: Flame,
    barClass: 'from-amber-400 to-orange-500',
    iconClass: 'text-amber-300 bg-amber-500/12 border-amber-400/25',
    source: 'Quãng đường chạy',
  },
  {
    key: 'agi' as const,
    code: 'AGI',
    name: 'Tốc độ & Linh hoạt',
    icon: Zap,
    barClass: 'from-violet-400 to-indigo-500',
    iconClass: 'text-violet-300 bg-violet-500/12 border-violet-400/25',
    source: 'Vận tốc chạy (km/h)',
  },
];

export function CharacterStatusSheet({
  record,
  effectiveBreakdown,
  onOpenInventory,
  onEdit,
  onReset,
}: CharacterStatusSheetProps) {
  const shouldReduceMotion = useReducedMotion();
  const [showRules, setShowRules] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const { profile, assessment, stats, savedAt } = record;
  const rankMeta =
    RANK_TIERS.find((tier) => tier.rank === stats.rank) ?? RANK_TIERS[RANK_TIERS.length - 1];

  const goalLabel =
    TRAINING_GOALS.find((g) => g.id === profile.goal)?.label ?? profile.goal;
  const muscleLabels = profile.muscleGroups.map(
    (id) => MUSCLE_GROUPS.find((m) => m.id === id)?.label ?? id,
  );
  const equipmentLabels = profile.equipment.map(
    (id) => EQUIPMENT_OPTIONS.find((e) => e.id === id)?.label ?? id,
  );

  const hasEquippedBonus = Boolean(effectiveBreakdown && effectiveBreakdown.equippedCount > 0);

  const formattedSavedAt = (() => {
    const date = new Date(savedAt);
    if (Number.isNaN(date.getTime())) return savedAt;
    return date.toLocaleString('vi-VN');
  })();

  return (
    <PageSection className="mx-auto w-full max-w-5xl space-y-5">
      <div className="surface-card rounded-2xl p-5 sm:p-7">
        {/* Hero Identity Bar */}
        <div className="flex flex-col gap-5 border-b border-slate-800/80 pb-6 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <motion.div
              initial={shouldReduceMotion ? false : { scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={shouldReduceMotion ? { duration: 0 } : SPRING_SMOOTH}
              className={`flex h-[74px] w-[74px] shrink-0 flex-col items-center justify-center rounded-2xl border ${rankMeta.badgeClass}`}
            >
              <span className="text-[10px] font-semibold tracking-[0.18em] uppercase opacity-75">
                Hạng
              </span>
              <span className="font-display text-4xl leading-none font-bold">{stats.rank}</span>
            </motion.div>

            <div className="min-w-0">
              <h1 className="font-display truncate text-3xl font-bold tracking-wide text-white uppercase sm:text-4xl">
                {profile.displayName}
              </h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-md border border-sky-400/35 bg-sky-500/12 px-2.5 py-0.5 font-semibold text-sky-200 tabular-nums">
                  LV. {stats.level}
                </span>
                <span className={`rounded-md border px-2.5 py-0.5 font-semibold ${rankMeta.badgeClass}`}>
                  {stats.title}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-slate-400">
                Cập nhật lần cuối: {formattedSavedAt}
              </p>
            </div>
          </div>

          <div className="surface-inset flex flex-col items-start rounded-xl px-4 py-3 md:items-end">
            <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Tổng lực chiến gốc
            </span>
            <p className="font-display mt-0.5 text-4xl leading-none font-bold text-sky-300 tabular-nums">
              <AnimatedNumber value={stats.powerScore} />
              <span className="text-base font-medium text-slate-400"> / 400</span>
            </p>
            {hasEquippedBonus && effectiveBreakdown && (
              <p className="mt-1.5 text-xs text-slate-300 tabular-nums">
                Hiệu lực:{' '}
                <strong className="text-violet-300">
                  {effectiveBreakdown.effective.powerScore}
                </strong>{' '}
                (Hạng {effectiveBreakdown.effective.rank})
              </p>
            )}
          </div>
        </div>

        {/* Scientific 2-Column Core Stats: Radar + Stat Bars */}
        <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="surface-inset flex flex-col justify-between rounded-xl p-4 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                Phân bổ 4 trục thể chất
              </h2>
              <span className="text-[11px] text-slate-400 tabular-nums">Thang 0–100</span>
            </div>
            <div className="my-2 flex flex-1 items-center justify-center">
              <StatRadarChart
                base={stats}
                effective={effectiveBreakdown?.effective}
                showEffectiveOverlay={hasEquippedBonus}
              />
            </div>
          </div>

          <StaggerList className="flex flex-col justify-between gap-3 lg:col-span-7">
            {STAT_META.map((stat, idx) => {
              const Icon = stat.icon;
              const value = stats[stat.key];
              const effectiveVal = effectiveBreakdown?.effective[stat.key];
              const bonusDelta =
                hasEquippedBonus && effectiveVal !== undefined ? effectiveVal - value : 0;

              return (
                <StaggerItem
                  key={stat.key}
                  className="surface-inset rounded-xl px-4 py-3.5 transition-colors hover:border-slate-700/80"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${stat.iconClass}`}
                        aria-hidden="true"
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-lg font-bold tracking-wider text-white">
                            {stat.code}
                          </span>
                          <span className="text-xs font-medium text-slate-300">{stat.name}</span>
                        </div>
                        <p className="text-xs text-slate-400">{stat.source}</p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-baseline gap-1.5 tabular-nums">
                      <AnimatedNumber
                        value={value}
                        data-testid={`stat-${stat.key}`}
                        className="font-display text-3xl leading-none font-bold text-white"
                      />
                      {bonusDelta > 0 && (
                        <span className="text-xs font-semibold text-violet-300">+{bonusDelta}</span>
                      )}
                    </div>
                  </div>

                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-800/90">
                    <motion.div
                      initial={shouldReduceMotion ? false : { width: 0 }}
                      animate={{ width: `${Math.min(100, value)}%` }}
                      transition={
                        shouldReduceMotion
                          ? { duration: 0 }
                          : { delay: 0.08 + idx * 0.05, duration: 0.55, ease: EASE_OUT_EXPO }
                      }
                      className={`bar-shimmer h-full rounded-full bg-gradient-to-r ${stat.barClass}`}
                    />
                  </div>
                </StaggerItem>
              );
            })}
          </StaggerList>
        </div>

        {/* Effective Stats & Equipment Bonus Summary */}
        {effectiveBreakdown && (
          <div
            data-testid="profile-effective-summary"
            className="surface-inset mt-5 rounded-xl border-slate-700/70 p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-violet-300" aria-hidden="true" />
                <h2 className="font-display text-lg font-bold tracking-wide text-slate-100 uppercase">
                  Chỉ số hiệu lực
                </h2>
                <span className="text-xs text-slate-400">
                  (Gốc + Trang bị + Nội tại)
                </span>
              </div>
              {onOpenInventory && (
                <button
                  type="button"
                  onClick={onOpenInventory}
                  className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-sky-400/50 hover:text-white"
                >
                  <Package className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                  Kho đồ ({effectiveBreakdown.equippedCount}/3 ô)
                </button>
              )}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {(['str', 'vit', 'end', 'agi'] as const).map((k) => {
                const equipAdd = effectiveBreakdown.equipmentBonus[k];
                const passiveAdd = effectiveBreakdown.passiveBonus[k];
                return (
                  <div
                    key={k}
                    className="rounded-lg border border-slate-800/90 bg-[#070c18]/90 px-3 py-2.5 text-xs tabular-nums"
                  >
                    <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      {k}
                    </p>
                    <p
                      data-testid={`profile-effective-${k}`}
                      className="font-display mt-0.5 text-2xl leading-none font-bold text-white"
                    >
                      {effectiveBreakdown.effective[k]}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      +{equipAdd} đồ · +{passiveAdd} nội tại
                    </p>
                  </div>
                );
              })}
              <div className="col-span-2 rounded-lg border border-sky-500/25 bg-sky-500/[0.06] px-3 py-2.5 text-xs tabular-nums sm:col-span-1">
                <p className="text-[11px] font-semibold tracking-wider text-sky-300 uppercase">
                  Lực chiến HL
                </p>
                <p
                  data-testid="profile-effective-power"
                  className="font-display mt-0.5 text-2xl leading-none font-bold text-sky-200"
                >
                  {effectiveBreakdown.effective.powerScore}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Hạng {effectiveBreakdown.effective.rank}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Saved Profile & Assessment Summary */}
        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="surface-inset rounded-xl p-4">
            <h2 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
              Thông tin tập luyện
            </h2>
            <dl className="mt-3 divide-y divide-slate-800/75 text-sm">
              <div className="flex flex-wrap justify-between gap-2 pb-2.5">
                <dt className="text-slate-400">Mục tiêu</dt>
                <dd className="font-medium text-white">{goalLabel}</dd>
              </div>
              <div className="py-2.5">
                <dt className="mb-1.5 text-slate-400">Nhóm cơ ưu tiên</dt>
                <dd className="flex flex-wrap gap-1.5">
                  {muscleLabels.map((label) => (
                    <span
                      key={label}
                      className="rounded-md border border-slate-700/80 bg-slate-900/80 px-2.5 py-0.5 text-xs font-medium text-slate-200"
                    >
                      {label}
                    </span>
                  ))}
                </dd>
              </div>
              <div className="pt-2.5">
                <dt className="mb-1.5 text-slate-400">Dụng cụ hiện có</dt>
                <dd className="flex flex-wrap gap-1.5">
                  {equipmentLabels.map((label) => (
                    <span
                      key={label}
                      className="rounded-md border border-slate-700/80 bg-slate-900/80 px-2.5 py-0.5 text-xs font-medium text-slate-200"
                    >
                      {label}
                    </span>
                  ))}
                </dd>
              </div>
            </dl>
          </div>

          <div className="surface-inset rounded-xl p-4">
            <h2 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
              Kết quả kiểm tra đầu vào
            </h2>
            <dl className="mt-3 divide-y divide-slate-800/75 text-sm">
              <div className="flex items-center justify-between pb-2.5">
                <dt className="text-slate-400">Hít đất tối đa</dt>
                <dd className="font-semibold text-white tabular-nums">
                  {assessment.pushupsReps} lần
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-400">Squat liên tục tối đa</dt>
                <dd className="font-semibold text-white tabular-nums">
                  {assessment.squatsReps} lần
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-400">Plank giữ tư thế</dt>
                <dd className="font-semibold text-white tabular-nums">
                  {assessment.plankSeconds} giây
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-400">Quãng đường chạy thử</dt>
                <dd className="font-semibold text-white tabular-nums">
                  {assessment.runDistanceKm} km
                </dd>
              </div>
              <div className="flex items-center justify-between pt-2.5">
                <dt className="text-slate-400">Thời gian chạy / Vận tốc</dt>
                <dd className="font-semibold text-white tabular-nums">
                  {assessment.runDurationMinutes} phút ({stats.speedKmh} km/h)
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Formula Transparency Panel */}
        <div className="surface-inset mt-5 rounded-xl">
          <button
            type="button"
            onClick={() => setShowRules((prev) => !prev)}
            aria-expanded={showRules}
            className="flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 px-4 py-3 text-left text-sm font-medium text-slate-200 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <span className="inline-flex items-center gap-2">
              <Info className="h-4 w-4 text-sky-400" aria-hidden="true" />
              Công thức tính chỉ số
            </span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
                showRules ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          <CollapsiblePanel isOpen={showRules}>
            <div className="space-y-2 border-t border-slate-800/80 px-4 py-3.5 text-xs leading-relaxed text-slate-300 tabular-nums">
              <p>
                <strong className="text-sky-300">STR</strong> = round(10 + min(Hít đất, 100) × 0.6
                + min(Squat, 120) × 0.25) [10–100]
              </p>
              <p>
                <strong className="text-emerald-300">VIT</strong> = round(10 + min(Plank giây, 300)
                × 0.2 + min(Squat, 120) × 0.25) [10–100]
              </p>
              <p>
                <strong className="text-amber-300">END</strong> = round(10 + min(Chạy km, 15) × 6)
                [10–100]
              </p>
              <p>
                <strong className="text-violet-300">AGI</strong> = nếu quãng đường &gt; 0: round(10
                + min(Vận tốc km/h, 18) × 5), ngược lại 10 [10–100]
              </p>
              <p>
                <strong className="text-white">Tổng lực chiến</strong> = STR + VIT + END + AGI. Mốc
                hạng: E (&lt;110), D (110–164), C (165–224), B (225–284), A (285–339), S (≥340).
              </p>
            </div>
          </CollapsiblePanel>
        </div>

        {/* Actions */}
        <div className="mt-6 flex flex-col gap-3 border-t border-slate-800/80 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <motion.button
            type="button"
            whileTap={shouldReduceMotion ? undefined : { scale: 0.985 }}
            onClick={onEdit}
            className="btn-sheen inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-sky-400/45 bg-sky-500/15 px-5 py-2.5 text-sm font-semibold text-sky-100 transition-colors hover:bg-sky-500/22 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
          >
            <Edit3 className="h-4 w-4" aria-hidden="true" />
            Cập nhật hồ sơ
          </motion.button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/60 px-4 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:border-rose-500/50 hover:text-rose-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Xóa dữ liệu
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-rose-300">Xác nhận xóa hồ sơ?</span>
              <button
                type="button"
                onClick={() => {
                  setConfirmReset(false);
                  onReset();
                }}
                className="min-h-[38px] cursor-pointer rounded-lg border border-rose-500/70 bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-500 focus-visible:outline-2 focus-visible:outline-rose-300"
              >
                Xóa ngay
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[38px] cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-sky-400"
              >
                Hủy
              </button>
            </div>
          )}
        </div>
      </div>
    </PageSection>
  );
}
