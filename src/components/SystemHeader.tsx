import { motion } from 'framer-motion';
import {
  CalendarDays,
  CheckCircle2,
  Package,
  ShieldAlert,
  Skull,
  Sparkles,
  Swords,
  UserCheck,
  Wand2,
} from 'lucide-react';

export type AppTabId = 'quests' | 'schedule' | 'suggest' | 'boss' | 'inventory' | 'profile';

interface SystemHeaderProps {
  activeTab: AppTabId;
  onSelectTab: (tab: AppTabId) => void;
  hasSavedRecord: boolean;
  hunterName?: string;
  level: number;
  totalXp: number;
  todayQuestCount: number;
  inventoryCount: number;
}

const NAV_TABS: {
  id: AppTabId;
  label: string;
  shortLabel: string;
  icon: typeof Swords;
}[] = [
  { id: 'quests', label: 'Quest hôm nay', shortLabel: 'Quest', icon: Swords },
  { id: 'schedule', label: 'Lịch tập', shortLabel: 'Lịch', icon: CalendarDays },
  { id: 'suggest', label: 'Gợi ý Web/AI', shortLabel: 'Gợi ý', icon: Wand2 },
  { id: 'boss', label: 'Đấu Boss', shortLabel: 'Boss', icon: Skull },
  { id: 'inventory', label: 'Kho & Trang bị', shortLabel: 'Kho đồ', icon: Package },
  { id: 'profile', label: 'Hồ sơ & Chỉ số', shortLabel: 'Hồ sơ', icon: UserCheck },
];

export function SystemHeader({
  activeTab,
  onSelectTab,
  hasSavedRecord,
  hunterName,
  level,
  totalXp,
  todayQuestCount,
  inventoryCount,
}: SystemHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-sky-500/20 bg-[#091020]/90 backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-sky-400/40 bg-sky-500/10 text-sky-300 shadow-[0_0_16px_rgba(56,189,248,0.22)]"
              aria-hidden="true"
            >
              <svg viewBox="0 0 28 28" className="h-6 w-6 fill-none stroke-current" strokeWidth="1.8">
                <polygon points="14,2 25,9 21,24 7,24 3,9" className="fill-sky-400/10" />
                <polyline points="9,15 14,9 19,15" />
                <line x1="14" y1="9" x2="14" y2="20" />
              </svg>
            </div>
            <div className="min-w-0">
              <p className="font-display text-xl font-bold tracking-wider text-slate-50 uppercase sm:text-2xl">
                Workout Leveling
              </p>
              <p className="truncate text-xs tracking-wide text-sky-300/80 uppercase">
                Hệ thống thức tỉnh // Boss, Trang bị &amp; Quest
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              data-testid="header-xp-badge"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-violet-400/40 bg-violet-500/15 px-3 py-1 text-xs font-semibold text-violet-200 tabular-nums"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-violet-300" aria-hidden="true" />
              <span>
                LV.{level} · {totalXp} XP
              </span>
            </div>

            <div
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                hasSavedRecord
                  ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-sky-400/30 bg-sky-500/10 text-sky-200'
              }`}
              role="status"
              aria-live="polite"
            >
              {hasSavedRecord ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="max-w-[140px] truncate">
                    {hunterName || 'Hồ sơ thợ săn'}
                  </span>
                </>
              ) : (
                <>
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Chưa có hồ sơ</span>
                </>
              )}
            </div>
          </div>
        </div>

        <nav
          aria-label="Điều hướng chính"
          role="tablist"
          className="grid grid-cols-3 gap-1 rounded-xl border border-slate-800/90 bg-slate-950/75 p-1 sm:grid-cols-6"
        >
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-testid={`nav-tab-${tab.id}`}
                onClick={() => onSelectTab(tab.id)}
                className={`relative flex min-h-[44px] min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 sm:flex-row sm:gap-1.5 sm:px-2.5 sm:py-2 sm:text-xs md:text-sm ${
                  isActive ? 'text-white' : 'text-slate-300 hover:text-sky-200'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="active-nav-pill"
                    transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                    className="absolute inset-0 rounded-lg border border-sky-400/50 bg-sky-500/20 shadow-[0_0_16px_rgba(56,189,248,0.2)]"
                    aria-hidden="true"
                  />
                )}
                <Icon className="relative z-10 h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="relative z-10 max-w-full truncate sm:hidden">{tab.shortLabel}</span>
                <span className="relative z-10 hidden truncate sm:inline">{tab.label}</span>
                {tab.id === 'quests' && todayQuestCount > 0 && (
                  <span
                    className="relative z-10 hidden h-5 min-w-[20px] items-center justify-center rounded-full bg-sky-400 px-1.5 text-[11px] font-bold text-slate-950 tabular-nums sm:inline-flex"
                    aria-label={`${todayQuestCount} quest hôm nay`}
                  >
                    {todayQuestCount}
                  </span>
                )}
                {tab.id === 'inventory' && inventoryCount > 0 && (
                  <span
                    className="relative z-10 hidden h-5 min-w-[20px] items-center justify-center rounded-full bg-violet-400 px-1.5 text-[11px] font-bold text-slate-950 tabular-nums sm:inline-flex"
                    aria-label={`${inventoryCount} vật phẩm trong kho`}
                  >
                    {inventoryCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
