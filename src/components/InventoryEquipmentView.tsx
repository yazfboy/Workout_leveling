import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  Dumbbell,
  Flame,
  Package,
  Shield,
  Sparkles,
  Swords,
  X,
  Zap,
} from 'lucide-react';
import {
  EQUIPMENT_CATALOG_MAP,
  EQUIPMENT_SLOTS,
  ITEM_RARITY_META,
} from '../domain/phase3Constants';
import type {
  EffectiveStatsBreakdown,
  EquipmentMutationOutcome,
  EquipmentSlotId,
  EquippedSlots,
  InventoryItemInstance,
  StatBonus,
} from '../domain/phase3Types';
import { ItemArtworkSvg } from './Phase3Artwork';

interface InventoryEquipmentViewProps {
  inventory: InventoryItemInstance[];
  equipped: EquippedSlots;
  statsBreakdown: EffectiveStatsBreakdown;
  onEquipItem: (instanceId: string) => EquipmentMutationOutcome;
  onUnequipSlot: (slot: EquipmentSlotId) => EquipmentMutationOutcome;
  onOpenBosses: () => void;
}

const STAT_ROWS = [
  { key: 'str' as const, code: 'STR', label: 'Sức mạnh', icon: Dumbbell, color: 'text-sky-300' },
  { key: 'vit' as const, code: 'VIT', label: 'Thể lực', icon: Shield, color: 'text-emerald-300' },
  { key: 'end' as const, code: 'END', label: 'Sức bền', icon: Flame, color: 'text-amber-300' },
  { key: 'agi' as const, code: 'AGI', label: 'Tốc độ', icon: Zap, color: 'text-violet-300' },
];

function formatBonusSummary(bonus: StatBonus): string[] {
  const parts: string[] = [];
  if (bonus.str > 0) parts.push(`+${bonus.str} STR`);
  if (bonus.vit > 0) parts.push(`+${bonus.vit} VIT`);
  if (bonus.end > 0) parts.push(`+${bonus.end} END`);
  if (bonus.agi > 0) parts.push(`+${bonus.agi} AGI`);
  return parts;
}

export function InventoryEquipmentView({
  inventory,
  equipped,
  statsBreakdown,
  onEquipItem,
  onUnequipSlot,
  onOpenBosses,
}: InventoryEquipmentViewProps) {
  const [notice, setNotice] = useState<{
    type: 'ok' | 'error';
    message: string;
  } | null>(null);

  const handleEquip = (instanceId: string) => {
    const outcome = onEquipItem(instanceId);
    setNotice({
      type: outcome.status === 'ok' ? 'ok' : 'error',
      message: outcome.message,
    });
  };

  const handleUnequip = (slot: EquipmentSlotId) => {
    const outcome = onUnequipSlot(slot);
    setNotice({
      type: outcome.status === 'ok' ? 'ok' : 'error',
      message: outcome.message,
    });
  };

  const equippedIds = new Set(
    [equipped.weapon, equipped.armor, equipped.accessory].filter(Boolean) as string[],
  );

  const totalEquipPower =
    statsBreakdown.equipmentBonus.str +
    statsBreakdown.equipmentBonus.vit +
    statsBreakdown.equipmentBonus.end +
    statsBreakdown.equipmentBonus.agi;

  const totalPassivePower =
    statsBreakdown.passiveBonus.str +
    statsBreakdown.passiveBonus.vit +
    statsBreakdown.passiveBonus.end +
    statsBreakdown.passiveBonus.agi;

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      className="mx-auto w-full max-w-5xl space-y-6"
    >
      {/* Effective Stats Breakdown Panel */}
      <div className="hud-panel hud-panel-glow rounded-2xl p-5 sm:p-7">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-[0.2em] text-sky-400 uppercase">
              [ Kho đồ, Trang bị &amp; Chỉ số hiệu lực ]
            </p>
            <h1 className="font-display mt-1 text-2xl font-bold tracking-wide text-white uppercase sm:text-3xl">
              Trang bị &amp; Nội tại
            </h1>
            <p className="mt-1 text-sm text-slate-300">
              Chỉ số gốc Phase 1 luôn giữ nguyên. Trang bị và nội tại cộng trực tiếp vào chỉ số hiệu lực.
            </p>
            {!statsBreakdown.hasProfile && (
              <p className="mt-1.5 text-xs text-amber-300">
                Chưa có hồ sơ Phase 1 — đang dùng nền mặc định 10 mỗi chỉ số (tạo hồ sơ ở tab Hồ sơ để áp dụng chỉ số gốc của bạn).
              </p>
            )}
          </div>

          <div className="flex flex-col items-start rounded-xl border border-sky-500/30 bg-slate-950/75 px-4 py-3 md:items-end">
            <span className="text-[11px] font-medium tracking-wider text-slate-400 uppercase">
              Tổng lực chiến hiệu lực
            </span>
            <p
              data-testid="effective-power-score"
              className="font-display text-3xl leading-none font-bold text-sky-300 tabular-nums"
            >
              {statsBreakdown.effective.powerScore}
            </p>
            <p className="mt-1 text-[11px] text-slate-300 tabular-nums">
              Gốc{' '}
              <strong data-testid="base-power-score" className="text-white">
                {statsBreakdown.base.powerScore}
              </strong>{' '}
              + Đồ <strong className="text-emerald-300">+{totalEquipPower}</strong> + Nội tại{' '}
              <strong className="text-violet-300">+{totalPassivePower}</strong> · Hạng hiệu lực{' '}
              <strong className="text-sky-200">{statsBreakdown.effective.rank}</strong>
            </p>
          </div>
        </div>

        {/* 4 Stat Breakdown Cards */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {STAT_ROWS.map((stat) => {
            const Icon = stat.icon;
            const baseVal = statsBreakdown.base[stat.key];
            const equipVal = statsBreakdown.equipmentBonus[stat.key];
            const passiveVal = statsBreakdown.passiveBonus[stat.key];
            const effVal = statsBreakdown.effective[stat.key];
            return (
              <div
                key={stat.key}
                className="rounded-xl border border-slate-700/80 bg-slate-900/65 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Icon className={`h-4 w-4 ${stat.color}`} aria-hidden="true" />
                    <span className="font-display text-base font-bold tracking-wider text-white">
                      {stat.code}
                    </span>
                  </div>
                  <span
                    data-testid={`effective-stat-${stat.key}`}
                    className="font-display text-2xl font-bold text-white tabular-nums"
                  >
                    {effVal}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-300 tabular-nums">
                  Gốc <strong className="text-slate-100">{baseVal}</strong>
                  {' · '}Đồ <strong className="text-emerald-300">+{equipVal}</strong>
                  {' · '}Nội tại <strong className="text-violet-300">+{passiveVal}</strong>
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Feedback Banner */}
      {notice && (
        <div
          role={notice.type === 'error' ? 'alert' : 'status'}
          data-testid="inventory-notice-banner"
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            notice.type === 'ok'
              ? 'border-emerald-400/50 bg-emerald-950/55 text-emerald-100'
              : 'border-rose-500/50 bg-rose-950/60 text-rose-100'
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
        </div>
      )}

      {/* Equipped 3 Slots */}
      <div className="space-y-3">
        <h2 className="font-display text-xl font-bold tracking-wide text-white uppercase">
          Ô trang bị đang mặc ({statsBreakdown.equippedCount} / 3)
        </h2>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {EQUIPMENT_SLOTS.map((slotMeta) => {
            const instId = equipped[slotMeta.id];
            const inst = instId ? inventory.find((i) => i.instanceId === instId) : undefined;
            const catalog = inst ? EQUIPMENT_CATALOG_MAP[inst.itemId] : undefined;
            const rarityMeta = catalog ? ITEM_RARITY_META[catalog.rarity] : undefined;

            return (
              <div
                key={slotMeta.id}
                data-testid={`equip-slot-${slotMeta.id}`}
                className={`hud-panel flex flex-col justify-between rounded-2xl p-4 ${
                  rarityMeta ? rarityMeta.borderClass : 'border-slate-800'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold tracking-wider text-sky-300 uppercase">
                      {slotMeta.label}
                    </span>
                    {rarityMeta && (
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${rarityMeta.badgeClass}`}
                      >
                        {rarityMeta.label}
                      </span>
                    )}
                  </div>

                  {catalog && inst ? (
                    <div className="mt-3 space-y-2.5">
                      <div className="flex items-center gap-3">
                        <ItemArtworkSvg artworkId={catalog.artworkId} className="h-11 w-11 shrink-0" />
                        <div className="min-w-0">
                          <h3 className="font-display truncate text-lg font-bold text-white">
                            {catalog.name}
                          </h3>
                          <p className="text-[11px] text-slate-400">
                            {formatBonusSummary(catalog.statBonus).join(' · ')}
                          </p>
                        </div>
                      </div>
                      {catalog.passive && (
                        <div className="rounded-lg border border-violet-500/30 bg-violet-950/35 px-2.5 py-2 text-[11px] text-violet-100">
                          <p className="font-semibold text-violet-200">
                            Nội tại: {catalog.passive.name}
                          </p>
                          <p className="mt-0.5 text-slate-300">{catalog.passive.effectText}</p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="mt-4 rounded-xl border border-dashed border-slate-700/80 bg-slate-950/40 px-3 py-5 text-center text-xs text-slate-400">
                      {slotMeta.emptyHint}
                    </div>
                  )}
                </div>

                {catalog && (
                  <button
                    type="button"
                    data-testid={`unequip-slot-${slotMeta.id}`}
                    onClick={() => handleUnequip(slotMeta.id)}
                    className="mt-4 inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-xl border border-slate-600 bg-slate-800/80 px-3 py-2 text-xs font-semibold text-slate-100 transition-colors hover:border-rose-400/60 hover:text-rose-200"
                  >
                    Tháo về kho
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Active Passives Panel */}
      <div className="hud-panel rounded-2xl p-5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-violet-300" aria-hidden="true" />
          <h2 className="font-display text-xl font-bold tracking-wide text-white uppercase">
            Trạng thái nội tại trang bị ({statsBreakdown.activePassives.length})
          </h2>
        </div>

        {statsBreakdown.activePassives.length === 0 ? (
          <p className="mt-2 text-xs text-slate-400">
            Chưa có trang bị có nội tại nào đang mặc. Hãy trang bị vật phẩm hiếm hoặc sử thi để kích hoạt nội tại.
          </p>
        ) : (
          <div className="mt-3 space-y-2.5" data-testid="passives-status-list">
            {statsBreakdown.activePassives.map((p) => (
              <div
                key={`${p.itemInstanceId}-${p.passiveId}`}
                data-testid={`passive-row-${p.passiveId}`}
                className={`rounded-xl border px-4 py-3 text-xs ${
                  p.isActive
                    ? 'border-emerald-400/45 bg-emerald-950/35'
                    : 'border-slate-700/80 bg-slate-950/60'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-white">{p.passiveName}</span>{' '}
                    <span className="text-slate-400">({p.itemName})</span>
                  </div>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                      p.isActive
                        ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                        : 'border-slate-600 bg-slate-800 text-slate-300'
                    }`}
                  >
                    {p.isActive ? 'Đang kích hoạt' : 'Chưa kích hoạt'}
                  </span>
                </div>
                <p className="mt-1 text-slate-300">Điều kiện: {p.conditionText}</p>
                <p className="mt-0.5 text-sky-200">
                  Hiệu ứng: <strong>{p.effectText}</strong> — {p.statusReason}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Inventory Grid */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Package className="h-5 w-5 text-sky-400" aria-hidden="true" />
            <h2 className="font-display text-xl font-bold tracking-wide text-white uppercase">
              Kho đồ thợ săn ({inventory.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={onOpenBosses}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-rose-400/45 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-100 hover:bg-rose-500/25"
          >
            <Swords className="h-4 w-4" aria-hidden="true" />
            Đấu Boss săn thêm đồ
          </button>
        </div>

        {inventory.length === 0 ? (
          <div className="hud-panel rounded-2xl p-7 text-center">
            <Package className="mx-auto h-9 w-9 text-sky-400/70" aria-hidden="true" />
            <p className="mt-2.5 text-base font-semibold text-white">Kho đồ hiện đang trống</p>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
              Hoàn thành Quest hôm nay hoặc chiến thắng Boss trong Đấu trường để nhận trang bị mới.
            </p>
            <button
              type="button"
              onClick={onOpenBosses}
              className="mt-4 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-rose-400/60 bg-rose-500/20 px-4 py-2 text-sm font-semibold text-rose-100 hover:bg-rose-500/30"
            >
              <Swords className="h-4 w-4" aria-hidden="true" />
              Vào Đấu trường Boss
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2" data-testid="inventory-list">
            {inventory.map((inst) => {
              const catalog = EQUIPMENT_CATALOG_MAP[inst.itemId];
              if (!catalog) return null;
              const rarityMeta = ITEM_RARITY_META[catalog.rarity];
              const slotLabel =
                EQUIPMENT_SLOTS.find((s) => s.id === catalog.slot)?.label ?? catalog.slot;
              const isEquipped = equippedIds.has(inst.instanceId);
              const slotHasDifferentItem =
                Boolean(equipped[catalog.slot]) && equipped[catalog.slot] !== inst.instanceId;

              return (
                <article
                  key={inst.instanceId}
                  data-testid={`inventory-item-${inst.instanceId}`}
                  className={`hud-panel flex flex-col justify-between rounded-2xl p-4 ${rarityMeta.borderClass}`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <ItemArtworkSvg artworkId={catalog.artworkId} className="h-12 w-12 shrink-0" />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${rarityMeta.badgeClass}`}
                            >
                              {rarityMeta.label}
                            </span>
                            <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                              {slotLabel}
                            </span>
                            {isEquipped && (
                              <span className="rounded-md border border-emerald-400/50 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200 uppercase">
                                Đang mặc
                              </span>
                            )}
                          </div>
                          <h3 className="font-display mt-1 text-xl font-bold text-white">
                            {catalog.name}
                          </h3>
                        </div>
                      </div>
                    </div>

                    <p className="mt-2 text-xs text-slate-300">{catalog.description}</p>

                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {formatBonusSummary(catalog.statBonus).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-200 tabular-nums"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>

                    {catalog.passive && (
                      <div className="mt-2.5 rounded-lg border border-violet-500/25 bg-violet-950/30 px-3 py-2 text-[11px]">
                        <p className="font-semibold text-violet-200">
                          Nội tại: {catalog.passive.name} ({catalog.passive.effectText})
                        </p>
                        <p className="mt-0.5 text-slate-300">{catalog.passive.conditionText}</p>
                      </div>
                    )}

                    <p className="mt-2.5 text-[11px] text-slate-400">
                      Nguồn: {inst.sourceLabel} · Mã:{' '}
                      <span className="font-mono">{inst.instanceId}</span>
                    </p>
                  </div>

                  <div className="mt-4">
                    {isEquipped ? (
                      <button
                        type="button"
                        data-testid={`unequip-item-btn-${inst.instanceId}`}
                        onClick={() => handleUnequip(catalog.slot)}
                        className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-xl border border-slate-600 bg-slate-800/80 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-rose-400/60 hover:text-rose-200"
                      >
                        Tháo trang bị
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-testid={`equip-item-btn-${inst.instanceId}`}
                        onClick={() => handleEquip(inst.instanceId)}
                        className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-xl border border-sky-400/60 bg-sky-500/20 px-4 py-2 text-xs font-semibold text-sky-100 transition-colors hover:bg-sky-500/30"
                      >
                        {slotHasDifferentItem
                          ? `Trang bị (thay ${slotLabel.toLowerCase()} hiện tại)`
                          : 'Trang bị ngay'}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </motion.section>
  );
}
