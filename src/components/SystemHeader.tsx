import { motion } from 'framer-motion';
import {
  CalendarDays,
  CheckCircle2,
  Compass,
  Package,
  ShieldAlert,
  Skull,
  Sparkles,
  Swords,
  Trophy,
  UserCheck,
} from 'lucide-react';
import { SPRING_SNAPPY } from './MotionPrimitives';

export type AppTabId =
  | 'quests'
  | 'schedule'
  | 'suggest'
  | 'boss'
  | 'inventory'
  | 'leaderboard'
  | 'profile';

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
  icon: typeof Swords;
}[] = [
  { id: 'quests', label: 'Quest', icon: Swords },
  { id: 'schedule', label: 'Lịch tập', icon: CalendarDays },
  { id: 'suggest', label: 'Gợi ý', icon: Compass },
  { id: 'boss', label: 'Boss', icon: Skull },
  { id: 'inventory', label: 'Trang bị', icon: Package },
  { id: 'leaderboard', label: 'Xếp hạng', icon: Trophy },
  { id: 'profile', label: 'Hồ sơ', icon: UserCheck },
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
    <header className="safe-area-top sticky top-0 z-30 border-b border-slate-800/75 bg-[#050811]/82 backdrop-blur-xl">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-2.5 px-3 pb-2.5 sm:px-6 sm:pb-3">
        {/* Top bar: Brand + Compact Telemetry Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-sky-400/25 bg-sky-500/10 text-sky-300"
              aria-hidden="true"
            >
              <svg
                viewBox="0 0 28 28"
                className="h-5 w-5 fill-none stroke-current"
                strokeWidth="1.8"
                strokeLinejoin="round"
                strokeLinecap="round"
              >
                <polygon points="14,2.5 24.5,9 21,24 7,24 3.5,9" className="fill-sky-400/12" />
                <polyline points="9.5,15 14,9.5 18.5,15" />
                <line x1="14" y1="10" x2="14" y2="20" />
              </svg>
            </div>
            <p className="font-display text-lg font-bold tracking-[0.08em] text-slate-50 uppercase sm:text-xl">
              Workout Leveling
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <div
              data-testid="header-xp-badge"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-900/85 px-2.5 py-1 text-xs font-semibold text-slate-100 tabular-nums"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-sky-400" aria-hidden="true" />
              <span>
                LV.{level} · {totalXp} XP
              </span>
            </div>

            <div
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                hasSavedRecord
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : 'border-slate-700/80 bg-slate-900/80 text-slate-300'
              }`}
              role="status"
              aria-live="polite"
            >
              {hasSavedRecord ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                  <span className="max-w-[118px] truncate sm:max-w-[160px]">
                    {hunterName || 'Hồ sơ'}
                  </span>
                </>
              ) : (
                <>
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-sky-400" aria-hidden="true" />
                  <span>Chưa có hồ sơ</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Navigation: 4+3 balanced rows on mobile, 7x1 stacked on tablet, 7x1 inline on desktop */}
        <nav
          aria-label="Điều hướng chính"
          role="tablist"
          className="grid grid-cols-12 gap-1 rounded-xl border border-slate-800/80 bg-[#080e1d]/90 p-1 md:grid-cols-7"
        >
          {NAV_TABS.map((tab, idx) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const badgeCount =
              tab.id === 'quests'
                ? todayQuestCount
                : tab.id === 'inventory'
                  ? inventoryCount
                  : 0;
            const badgeAria =
              tab.id === 'quests'
                ? `${todayQuestCount} quest hôm nay`
                : `${inventoryCount} vật phẩm trong kho`;

            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-testid={`nav-tab-${tab.id}`}
                onClick={() => onSelectTab(tab.id)}
                className={`relative flex min-h-[42px] cursor-pointer items-center justify-center gap-1 rounded-lg px-1 py-2 text-[11px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 sm:gap-1.5 sm:px-2 sm:text-xs md:col-span-1 md:min-h-[48px] md:flex-col md:gap-0.5 md:py-1.5 lg:min-h-[42px] lg:flex-row lg:gap-1.5 lg:text-[13px] ${
                  idx < 4 ? 'col-span-3' : 'col-span-4'
                } ${isActive ? 'text-white' : 'text-slate-400 hover:text-slate-100'}`}
              >
                {isActive && (
                  <motion.span
                    layoutId="active-nav-pill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-lg border border-sky-400/35 bg-sky-500/14"
                    aria-hidden="true"
                  >
                    <span className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-gradient-to-r from-transparent via-sky-400 to-transparent" />
                  </motion.span>
                )}
                <Icon
                  className={`relative z-10 h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4 ${
                    isActive ? 'text-sky-300' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="relative z-10 inline-flex items-center gap-1">
                  <span>{tab.label}</span>
                  {badgeCount > 0 && (
                    <span
                      className={`inline-flex h-[17px] min-w-[17px] shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums ${
                        tab.id === 'quests'
                          ? 'bg-sky-400/90 text-slate-950'
                          : 'bg-violet-400/90 text-slate-950'
                      }`}
                      aria-label={badgeAria}
                    >
                      {badgeCount}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
