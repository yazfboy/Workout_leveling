import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ChevronDown,
  ChevronUp,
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
    iconClass: 'text-sky-300 bg-sky-500/15 border-sky-400/30',
    source: 'Hít đất & Squat',
  },
  {
    key: 'vit' as const,
    code: 'VIT',
    name: 'Thể lực & Core',
    icon: Shield,
    barClass: 'from-emerald-400 to-teal-500',
    iconClass: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/30',
    source: 'Plank & Squat',
  },
  {
    key: 'end' as const,
    code: 'END',
    name: 'Sức bền',
    icon: Flame,
    barClass: 'from-amber-400 to-orange-500',
    iconClass: 'text-amber-300 bg-amber-500/15 border-amber-400/30',
    source: 'Quãng đường chạy',
  },
  {
    key: 'agi' as const,
    code: 'AGI',
    name: 'Tốc độ & Linh hoạt',
    icon: Zap,
    barClass: 'from-violet-400 to-purple-500',
    iconClass: 'text-violet-300 bg-violet-500/15 border-violet-400/30',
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

  const formattedSavedAt = (() => {
    const date = new Date(savedAt);
    if (Number.isNaN(date.getTime())) return savedAt;
    return date.toLocaleString('vi-VN');
  })();

  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      className="mx-auto w-full max-w-5xl space-y-6"
    >
      {/* Main System Status Window */}
      <div className="hud-panel hud-panel-glow rounded-2xl p-5 sm:p-8">
        {/* Top identity & rank banner */}
        <div className="flex flex-col gap-5 border-b border-sky-500/20 pb-6 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <motion.div
              initial={{ scale: 0.88, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 20 }}
              className={`flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-2xl border-2 ${rankMeta.badgeClass} shadow-[0_0_26px_rgba(56,189,248,0.2)]`}
            >
              <span className="text-[10px] font-semibold tracking-[0.2em] uppercase opacity-80">
                Hạng
              </span>
              <span className="font-display text-4xl leading-none font-bold">{stats.rank}</span>
            </motion.div>

            <div className="min-w-0">
              <p className="text-xs font-semibold tracking-[0.2em] text-sky-400 uppercase">
                [ Bảng trạng thái nhân vật ]
              </p>
              <h1 className="font-display mt-0.5 truncate text-3xl font-bold tracking-wide text-white uppercase sm:text-4xl">
                {profile.displayName}
              </h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-md border border-sky-400/40 bg-sky-500/15 px-2.5 py-0.5 font-semibold text-sky-200 tabular-nums">
                  LV. {stats.level}
                </span>
                <span className={`rounded-md border px-2.5 py-0.5 font-semibold ${rankMeta.badgeClass}`}>
                  {stats.title}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-start rounded-xl border border-sky-500/25 bg-slate-950/65 px-5 py-3.5 md:items-end">
            <span className="text-xs font-medium tracking-wider text-slate-400 uppercase">
              Tổng lực chiến
            </span>
            <p className="font-display mt-0.5 text-4xl leading-none font-bold text-sky-300 tabular-nums">
              {stats.powerScore}
              <span className="text-lg font-medium text-slate-500"> / 400</span>
            </p>
            <span className="mt-1 text-[11px] text-slate-400">
              Lưu lúc: {formattedSavedAt}
            </span>
          </div>
        </div>

        {/* 4 Core Stats */}
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {STAT_META.map((stat, idx) => {
            const Icon = stat.icon;
            const value = stats[stat.key];
            return (
              <motion.div
                key={stat.key}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.06, duration: 0.26 }}
                className="rounded-xl border border-slate-700/80 bg-slate-900/65 p-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${stat.iconClass}`}
                      aria-hidden="true"
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-display text-lg font-bold tracking-wider text-white">
                          {stat.code}
                        </span>
                        <span className="text-xs font-medium text-slate-300">{stat.name}</span>
                      </div>
                      <p className="text-xs text-slate-400">Nguồn: {stat.source}</p>
                    </div>
                  </div>
                  <span
                    data-testid={`stat-${stat.key}`}
                    className="font-display text-3xl font-bold text-white tabular-nums"
                  >
                    {value}
                  </span>
                </div>

                <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${value}%` }}
                    transition={{ delay: 0.1 + idx * 0.06, duration: 0.5, ease: 'easeOut' }}
                    className={`h-full rounded-full bg-gradient-to-r ${stat.barClass}`}
                  />
                </div>
              </motion.div>
            );
          })}
        </div>

        {/* Phase 3 Effective Stats & Equipment Bonus Summary (Phase 1 base stats above stay unchanged) */}
        {effectiveBreakdown && (
          <div
            data-testid="profile-effective-summary"
            className="mt-6 rounded-xl border border-violet-500/35 bg-violet-950/20 p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-violet-300" aria-hidden="true" />
                <h2 className="font-display text-lg font-bold tracking-wide text-violet-200 uppercase">
                  Chỉ số hiệu lực (Gốc + Trang bị + Nội tại)
                </h2>
              </div>
              {onOpenInventory && (
                <button
                  type="button"
                  onClick={onOpenInventory}
                  className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-violet-400/45 bg-violet-500/15 px-3 py-1.5 text-xs font-semibold text-violet-100 hover:bg-violet-500/25"
                >
                  <Package className="h-3.5 w-3.5" aria-hidden="true" />
                  Mở Kho &amp; Trang bị ({effectiveBreakdown.equippedCount}/3)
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
                    className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs tabular-nums"
                  >
                    <p className="font-semibold text-slate-400 uppercase">{k}</p>
                    <p
                      data-testid={`profile-effective-${k}`}
                      className="font-display text-xl font-bold text-white"
                    >
                      {effectiveBreakdown.effective[k]}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      +{equipAdd} đồ · +{passiveAdd} nội tại
                    </p>
                  </div>
                );
              })}
              <div className="col-span-2 rounded-lg border border-sky-500/30 bg-slate-950/80 px-3 py-2 text-xs tabular-nums sm:col-span-1">
                <p className="font-semibold text-sky-300 uppercase">Lực chiến HL</p>
                <p
                  data-testid="profile-effective-power"
                  className="font-display text-xl font-bold text-sky-200"
                >
                  {effectiveBreakdown.effective.powerScore}
                </p>
                <p className="text-[10px] text-slate-400">
                  Hạng {effectiveBreakdown.effective.rank}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Saved Profile & Assessment Summary */}
        <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-700/80 bg-slate-950/55 p-4">
            <h2 className="font-display text-lg font-semibold tracking-wide text-sky-300 uppercase">
              Hồ sơ tập luyện đã lưu
            </h2>
            <dl className="mt-3 space-y-2.5 text-sm">
              <div className="flex flex-wrap justify-between gap-2 border-b border-slate-800/80 pb-2">
                <dt className="text-slate-400">Mục tiêu:</dt>
                <dd className="font-medium text-white">{goalLabel}</dd>
              </div>
              <div className="border-b border-slate-800/80 pb-2">
                <dt className="mb-1.5 text-slate-400">Nhóm cơ ưu tiên:</dt>
                <dd className="flex flex-wrap gap-1.5">
                  {muscleLabels.map((label) => (
                    <span
                      key={label}
                      className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-xs font-medium text-sky-200"
                    >
                      {label}
                    </span>
                  ))}
                </dd>
              </div>
              <div>
                <dt className="mb-1.5 text-slate-400">Dụng cụ hiện có:</dt>
                <dd className="flex flex-wrap gap-1.5">
                  {equipmentLabels.map((label) => (
                    <span
                      key={label}
                      className="rounded-md border border-violet-500/30 bg-violet-500/10 px-2.5 py-0.5 text-xs font-medium text-violet-200"
                    >
                      {label}
                    </span>
                  ))}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-xl border border-slate-700/80 bg-slate-950/55 p-4">
            <h2 className="font-display text-lg font-semibold tracking-wide text-sky-300 uppercase">
              Kết quả bài kiểm tra đầu vào
            </h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <dt className="text-slate-400">Hít đất tối đa:</dt>
                <dd className="font-semibold text-white tabular-nums">
                  {assessment.pushupsReps} lần
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <dt className="text-slate-400">Squat liên tục tối đa:</dt>
                <dd className="font-semibold text-white tabular-nums">
                  {assessment.squatsReps} lần
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <dt className="text-slate-400">Plank giữ tư thế:</dt>
                <dd className="font-semibold text-white tabular-nums">
                  {assessment.plankSeconds} giây
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <dt className="text-slate-400">Quãng đường chạy thử:</dt>
                <dd className="font-semibold text-white tabular-nums">
                  {assessment.runDistanceKm} km
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-400">Thời gian chạy / Vận tốc:</dt>
                <dd className="font-semibold text-white tabular-nums">
                  {assessment.runDurationMinutes} phút ({stats.speedKmh} km/h)
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Formula Transparency Panel */}
        <div className="mt-6 rounded-xl border border-slate-700/70 bg-slate-900/50">
          <button
            type="button"
            onClick={() => setShowRules((prev) => !prev)}
            aria-expanded={showRules}
            className="flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-3 text-left text-sm font-medium text-sky-200 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <span className="inline-flex items-center gap-2">
              <Info className="h-4 w-4 text-sky-400" aria-hidden="true" />
              Quy tắc tính chỉ số (cố định &amp; dùng chung Web / Android)
            </span>
            {showRules ? (
              <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
          </button>

          {showRules && (
            <div className="space-y-2 border-t border-slate-800 px-4 py-3.5 text-xs leading-relaxed text-slate-300">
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
          )}
        </div>

        {/* Actions */}
        <div className="mt-6 flex flex-col gap-3 border-t border-sky-500/20 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-sky-400/60 bg-sky-500/15 px-5 py-3 text-sm font-semibold text-sky-100 transition-colors hover:bg-sky-500/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
          >
            <Edit3 className="h-4 w-4" aria-hidden="true" />
            Chỉnh sửa hồ sơ &amp; kiểm tra lại
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900/70 px-4 py-3 text-sm font-medium text-slate-300 transition-colors hover:border-rose-500/60 hover:text-rose-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Xóa dữ liệu đã lưu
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
                className="cursor-pointer rounded-lg border border-rose-500 bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-500 focus-visible:outline-2 focus-visible:outline-rose-300"
              >
                Xóa ngay
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="cursor-pointer rounded-lg border border-slate-600 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-sky-400"
              >
                Hủy
              </button>
            </div>
          )}
        </div>
      </div>
    </motion.section>
  );
}
