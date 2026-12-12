import { useEffect, useMemo, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import { AmbientBackground } from './components/AmbientBackground';
import { BossArenaView } from './components/BossArenaView';
import { CharacterStatusSheet } from './components/CharacterStatusSheet';
import { InventoryEquipmentView } from './components/InventoryEquipmentView';
import { LeaderboardView } from './components/LeaderboardView';
import { ProfileAssessmentForm } from './components/ProfileAssessmentForm';
import { ScheduleManager } from './components/ScheduleManager';
import { SuggestionStudioView } from './components/SuggestionStudioView';
import { SystemHeader, type AppTabId } from './components/SystemHeader';
import {
  TodayQuestsView,
  type CompleteQuestWithLootResult,
} from './components/TodayQuestsView';
import { EMPTY_PROFILE_DRAFT } from './domain/constants';
import { formatLocalDateKey } from './domain/dateUtils';
import {
  buildSelfLeaderboardEntry,
  computeUpdatedPersonalBest,
  getCycleBenchmarkHunters,
  getLeaderboardCycleInfo,
  getMonthlyPeriodInfo,
  getWeeklyPeriodInfo,
  rankLeaderboardEntries,
  shouldAutoRefreshSnapshot,
} from './domain/leaderboardEngine';
import type {
  ChestEligibilityStatus,
  ChestPeriodKind,
  ClaimLeaderboardChestResult,
  LeaderboardMutationOutcome,
  LeaderboardState,
  SyncLeaderboardSnapshotResult,
} from './domain/leaderboardTypes';
import type {
  Phase2State,
  QuestInputDraft,
  SessionMutationOutcome,
  WorkoutSessionDraft,
} from './domain/phase2Types';
import { calculateEffectiveStats } from './domain/phase3Engine';
import type {
  BossAttemptOutcome,
  EquipmentMutationOutcome,
  EquipmentSlotId,
  FlushPendingQuestLootsResult,
  PendingQuestLootItem,
  Phase3State,
} from './domain/phase3Types';
import { buildSanitizedSuggestionContext } from './domain/phase4Engine';
import type {
  ImportDraftOutcome,
  Phase4State,
  SuggestionDraft,
  SuggestionOrigin,
  SuggestionRequestContext,
  SuggestionSessionDraft,
} from './domain/phase4Types';
import type {
  ProfileDraft,
  SavedHunterRecord,
  ValidationErrors,
  ValidationFieldKey,
} from './domain/types';
import { validateProfileDraft } from './domain/validation';
import { calculateLevelProgress, getTodayActiveQuests } from './domain/workoutEngine';
import {
  claimLeaderboardChestInStorage,
  importFriendCodeInStorage,
  LEADERBOARD_STORAGE_KEY,
  loadLeaderboardState,
  removeFriendInStorage,
  syncLeaderboardSnapshotInStorage,
  syncPersonalBestInStorage,
} from './storage/leaderboardStorage';
import {
  createSessionInStorage,
  loadPhase2State,
  PHASE2_STORAGE_KEY,
  rescheduleSessionInStorage,
  updateSessionInStorage,
} from './storage/phase2Storage';
import {
  completeQuestAndEvaluateLootInStorage,
  equipItemInStorage,
  flushPendingQuestLootsInStorage,
  PHASE3_STORAGE_KEY,
  recordBossAttemptInStorage,
  setActiveRngSeedInStorage,
  unequipSlotInStorage,
} from './storage/phase3Storage';
import {
  importSuggestionDraftInStorage,
  loadPhase4State,
  PHASE4_STORAGE_KEY,
} from './storage/phase4Storage';
import {
  clearHunterRecord,
  createHunterRecord,
  loadHunterRecord,
  recordToDraft,
  saveHunterRecord,
  STORAGE_KEY as PHASE1_STORAGE_KEY,
} from './storage/profileStorage';

const ACTIVE_TAB_SESSION_KEY = 'workout_leveling_active_tab';

function resolveInitialTab(hasProfile: boolean, hasSessions: boolean): AppTabId {
  if (typeof window !== 'undefined' && window.sessionStorage) {
    const stored = window.sessionStorage.getItem(ACTIVE_TAB_SESSION_KEY);
    if (
      stored === 'quests' ||
      stored === 'schedule' ||
      stored === 'suggest' ||
      stored === 'boss' ||
      stored === 'inventory' ||
      stored === 'leaderboard' ||
      stored === 'profile'
    ) {
      return stored;
    }
  }
  if (!hasProfile) return 'profile';
  return hasSessions ? 'quests' : 'profile';
}

export function App() {
  const [savedRecord, setSavedRecord] = useState<SavedHunterRecord | null>(() =>
    loadHunterRecord(),
  );
  const [mode, setMode] = useState<'form' | 'status'>(() =>
    loadHunterRecord() ? 'status' : 'form',
  );
  const [draft, setDraft] = useState<ProfileDraft>(() => {
    const existing = loadHunterRecord();
    return existing ? recordToDraft(existing) : EMPTY_PROFILE_DRAFT;
  });
  const [errors, setErrors] = useState<ValidationErrors>({});

  // Phase 2 state (strictly isolated in workout_leveling_phase2_v1)
  const [phase2State, setPhase2State] = useState<Phase2State>(() => loadPhase2State());
  // Phase 3 state (strictly isolated in workout_leveling_phase3_v1)
  // On startup, apply optional ?lootSeed= and auto-flush any pending quest loots that
  // previously failed Phase 3 storage persistence (never touches pre-existing Phase 2 history).
  const initialPhase3Recovery = useMemo(() => {
    if (typeof window !== 'undefined' && window.location.search) {
      const params = new URLSearchParams(window.location.search);
      const urlSeed = params.get('lootSeed');
      if (urlSeed !== null) {
        setActiveRngSeedInStorage(urlSeed);
      }
    }
    return flushPendingQuestLootsInStorage();
  }, []);

  const [phase3State, setPhase3State] = useState<Phase3State>(initialPhase3Recovery.state);
  const [pendingQuestLoots, setPendingQuestLoots] = useState<PendingQuestLootItem[]>(
    initialPhase3Recovery.remainingPending,
  );
  // Phase 4 state (strictly isolated in workout_leveling_phase4_v1)
  const [phase4State, setPhase4State] = useState<Phase4State>(() => loadPhase4State());
  // Leaderboard state (strictly isolated in workout_leveling_leaderboard_v1)
  const [leaderboardState, setLeaderboardState] = useState<LeaderboardState>(() =>
    loadLeaderboardState(),
  );
  const [todayKey, setTodayKey] = useState<string>(() => formatLocalDateKey());
  const [clockMs, setClockMs] = useState<number>(() => Date.now());
  const [suggestionContext, setSuggestionContext] = useState<SuggestionRequestContext>(() =>
    buildSanitizedSuggestionContext(loadHunterRecord()?.profile ?? null, undefined, formatLocalDateKey()),
  );
  const [activeSuggestionDraft, setActiveSuggestionDraft] = useState<SuggestionDraft | null>(null);
  const [activeTab, setActiveTab] = useState<AppTabId>(() => {
    const existingProfile = loadHunterRecord();
    const existingPhase2 = loadPhase2State();
    return resolveInitialTab(Boolean(existingProfile), existingPhase2.sessions.length > 0);
  });

  // Persist active tab in sessionStorage so F5 reloads stay on the current view
  const handleSelectTab = (tab: AppTabId) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined' && window.sessionStorage) {
      try {
        window.sessionStorage.setItem(ACTIVE_TAB_SESSION_KEY, tab);
      } catch {
        // Ignore restricted sessionStorage errors
      }
    }
  };

  // Keep local date key fresh across midnight or tab focus, and sync cross-tab storage changes
  useEffect(() => {
    const syncClock = () => {
      const now = new Date();
      const nextToday = formatLocalDateKey(now);
      setTodayKey((prev) => (prev === nextToday ? prev : nextToday));
      setClockMs(now.getTime());
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === PHASE2_STORAGE_KEY || event.key === null) {
        setPhase2State(loadPhase2State());
      }
      if (
        event.key === PHASE3_STORAGE_KEY ||
        event.key === PHASE2_STORAGE_KEY ||
        event.key === null
      ) {
        const recovered = flushPendingQuestLootsInStorage();
        setPhase3State(recovered.state);
        setPendingQuestLoots(recovered.remainingPending);
      }
      if (event.key === PHASE1_STORAGE_KEY || event.key === null) {
        const nextRecord = loadHunterRecord();
        setSavedRecord(nextRecord);
        if (nextRecord) {
          setDraft(recordToDraft(nextRecord));
        }
      }
      if (event.key === PHASE4_STORAGE_KEY || event.key === null) {
        setPhase4State(loadPhase4State());
      }
      if (event.key === LEADERBOARD_STORAGE_KEY || event.key === null) {
        setLeaderboardState(loadLeaderboardState());
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncClock();
        setPhase2State(loadPhase2State());
        setPhase4State(loadPhase4State());
        setLeaderboardState(loadLeaderboardState());
        const recovered = flushPendingQuestLootsInStorage();
        setPhase3State(recovered.state);
        setPendingQuestLoots(recovered.remainingPending);
      }
    };

    const intervalId = window.setInterval(syncClock, 30_000);
    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', syncClock);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', syncClock);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Tick live 1-second clock strictly while viewing Leaderboard for smooth 12h/weekly/monthly countdowns
  useEffect(() => {
    if (activeTab !== 'leaderboard') {
      return;
    }
    setClockMs(Date.now());
    const tickId = window.setInterval(() => {
      setClockMs(Date.now());
    }, 1_000);
    return () => {
      window.clearInterval(tickId);
    };
  }, [activeTab]);

  const cycleInfo = useMemo(() => getLeaderboardCycleInfo(new Date(clockMs)), [clockMs]);
  const weeklyInfo = useMemo(() => getWeeklyPeriodInfo(new Date(clockMs)), [clockMs]);
  const monthlyInfo = useMemo(() => getMonthlyPeriodInfo(new Date(clockMs)), [clockMs]);
  const currentCycleKey = cycleInfo.cycleKey;
  const cycleBenchmarks = useMemo(
    () => getCycleBenchmarkHunters(currentCycleKey),
    [currentCycleKey],
  );

  const hasProfile = Boolean(savedRecord);

  const levelProgress = useMemo(
    () => calculateLevelProgress(phase2State.totalXp),
    [phase2State.totalXp],
  );

  const todayActiveQuests = useMemo(
    () => getTodayActiveQuests(phase2State.sessions, todayKey),
    [phase2State.sessions, todayKey],
  );

  const effectiveStatsBreakdown = useMemo(
    () => calculateEffectiveStats(savedRecord?.stats ?? null, phase3State),
    [savedRecord, phase3State],
  );

  const importedDraftIds = useMemo(
    () => new Set(phase4State.importedDrafts.map((entry) => entry.draftId)),
    [phase4State.importedDrafts],
  );

  const selfLeaderboardEntry = useMemo(
    () =>
      buildSelfLeaderboardEntry(
        savedRecord,
        effectiveStatsBreakdown,
        levelProgress,
        phase3State,
      ),
    [savedRecord, effectiveStatsBreakdown, levelProgress, phase3State],
  );

  const globalSelfPositionAll = useMemo(() => {
    const rows = rankLeaderboardEntries(
      [selfLeaderboardEntry, ...cycleBenchmarks, ...leaderboardState.friends],
      'effective_power',
      { scope: 'all', rankFilter: 'all' },
    );
    return rows.find((row) => row.isSelf)?.position ?? null;
  }, [selfLeaderboardEntry, cycleBenchmarks, leaderboardState.friends]);

  // Auto-capture 12h cycle snapshot on initial load, 12h cycle rollover, or first profile creation
  useEffect(() => {
    if (
      !shouldAutoRefreshSnapshot(
        leaderboardState.currentSnapshot,
        currentCycleKey,
        hasProfile,
      )
    ) {
      return;
    }
    const freshCycleInfo = getLeaderboardCycleInfo();
    const freshBenchmarks = getCycleBenchmarkHunters(freshCycleInfo.cycleKey);
    const result = syncLeaderboardSnapshotInStorage(
      selfLeaderboardEntry,
      freshBenchmarks,
      hasProfile,
      freshCycleInfo,
      false,
    );
    if (result.synced) {
      setLeaderboardState(result.state);
    }
  }, [leaderboardState.currentSnapshot, currentCycleKey, hasProfile, selfLeaderboardEntry]);

  // Auto-sync personal best strictly when self stats or global rank improve
  useEffect(() => {
    const nextPersonalBest = computeUpdatedPersonalBest(
      leaderboardState.personalBest,
      selfLeaderboardEntry,
      globalSelfPositionAll,
      hasProfile,
    );
    if (nextPersonalBest === leaderboardState.personalBest) {
      return;
    }
    const result = syncPersonalBestInStorage(
      selfLeaderboardEntry,
      globalSelfPositionAll,
      hasProfile,
    );
    if (result.updated) {
      setLeaderboardState(result.state);
    }
  }, [hasProfile, selfLeaderboardEntry, globalSelfPositionAll, leaderboardState.personalBest]);

  // Phase 1 handlers (unchanged storage key workout_leveling_phase1_v1)
  const handleClearFieldError = (field: ValidationFieldKey) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleSubmitProfile = () => {
    const result = validateProfileDraft(draft);
    if (!result.isValid || !result.parsed) {
      setErrors(result.errors);
      return;
    }

    const record = createHunterRecord(result.parsed.profile, result.parsed.assessment);
    saveHunterRecord(record);
    setSavedRecord(record);
    setDraft(recordToDraft(record));
    setErrors({});
    setMode('status');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleEditProfile = () => {
    if (savedRecord) {
      setDraft(recordToDraft(savedRecord));
    }
    setErrors({});
    setMode('form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleResetProfile = () => {
    clearHunterRecord();
    setSavedRecord(null);
    setDraft(EMPTY_PROFILE_DRAFT);
    setErrors({});
    setMode('form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Phase 2 handlers (read-before-write atomic storage operations)
  const handleCreateSession = (sessionDraft: WorkoutSessionDraft): SessionMutationOutcome => {
    const outcome = createSessionInStorage(sessionDraft);
    setPhase2State(outcome.state);
    return outcome;
  };

  const handleUpdateSession = (
    sessionId: string,
    sessionDraft: WorkoutSessionDraft,
  ): SessionMutationOutcome => {
    const outcome = updateSessionInStorage(sessionId, sessionDraft);
    setPhase2State(outcome.state);
    return outcome;
  };

  const handleRescheduleToToday = (sessionId: string): SessionMutationOutcome => {
    const currentToday = formatLocalDateKey();
    if (currentToday !== todayKey) {
      setTodayKey(currentToday);
    }
    const outcome = rescheduleSessionInStorage(sessionId, currentToday);
    setPhase2State(outcome.state);
    return outcome;
  };

  const handleCompleteQuest = (
    sessionId: string,
    inputs: QuestInputDraft,
  ): CompleteQuestWithLootResult => {
    const currentToday = formatLocalDateKey();
    if (currentToday !== todayKey) {
      setTodayKey(currentToday);
    }
    const result = completeQuestAndEvaluateLootInStorage(sessionId, inputs, currentToday);
    setPhase2State(result.questOutcome.state);
    if (result.lootOutcome) {
      setPhase3State(result.lootOutcome.state);
    }
    setPendingQuestLoots(result.pendingQuestLoots);
    return {
      questOutcome: result.questOutcome,
      lootOutcome: result.lootOutcome,
    };
  };

  const handleRetryPendingLoot = (): FlushPendingQuestLootsResult => {
    const result = flushPendingQuestLootsInStorage();
    setPhase3State(result.state);
    setPendingQuestLoots(result.remainingPending);
    return result;
  };

  // Phase 3 handlers (read-before-write atomic storage in workout_leveling_phase3_v1)
  const handleSubmitBossAttempt = (
    bossId: string,
    attemptId: string,
    rawActualValue: string,
  ): BossAttemptOutcome => {
    const outcome = recordBossAttemptInStorage(bossId, attemptId, rawActualValue);
    setPhase3State(outcome.state);
    return outcome;
  };

  const handleSetRngSeed = (seed: string): EquipmentMutationOutcome => {
    const outcome = setActiveRngSeedInStorage(seed);
    setPhase3State(outcome.state);
    return outcome;
  };

  const handleEquipItem = (instanceId: string): EquipmentMutationOutcome => {
    const outcome = equipItemInStorage(instanceId);
    setPhase3State(outcome.state);
    return outcome;
  };

  const handleUnequipSlot = (slot: EquipmentSlotId): EquipmentMutationOutcome => {
    const outcome = unequipSlotInStorage(slot);
    setPhase3State(outcome.state);
    return outcome;
  };

  // Phase 4 handler (atomic idempotent draft import into workout_leveling_phase2_v1 + workout_leveling_phase4_v1)
  const handleImportSuggestionDraft = (
    draftId: string,
    origin: SuggestionOrigin,
    sessions: SuggestionSessionDraft[],
  ): ImportDraftOutcome => {
    const outcome = importSuggestionDraftInStorage(draftId, origin, sessions);
    setPhase2State(outcome.phase2State);
    setPhase4State(outcome.phase4State);
    return outcome;
  };

  // Leaderboard handlers (strictly isolated in workout_leveling_leaderboard_v1)
  const handleImportFriendCode = (rawCode: string): LeaderboardMutationOutcome => {
    const outcome = importFriendCodeInStorage(rawCode);
    setLeaderboardState(outcome.state);
    return outcome;
  };

  const handleRemoveFriend = (friendId: string): LeaderboardMutationOutcome => {
    const outcome = removeFriendInStorage(friendId);
    setLeaderboardState(outcome.state);
    return outcome;
  };

  const handleSyncPowerNow = (): SyncLeaderboardSnapshotResult => {
    const freshCycleInfo = getLeaderboardCycleInfo();
    const freshBenchmarks = getCycleBenchmarkHunters(freshCycleInfo.cycleKey);
    const result = syncLeaderboardSnapshotInStorage(
      selfLeaderboardEntry,
      freshBenchmarks,
      hasProfile,
      freshCycleInfo,
      true,
    );
    setLeaderboardState(result.state);
    return result;
  };

  const handleClaimChest = (
    kind: ChestPeriodKind,
    eligibility: ChestEligibilityStatus,
  ): ClaimLeaderboardChestResult => {
    const result = claimLeaderboardChestInStorage(
      kind,
      eligibility,
      phase3State.activeRngSeed,
    );
    setLeaderboardState(result.leaderboardState);
    setPhase3State(result.phase3State);
    return result;
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative isolate flex min-h-screen flex-col text-slate-100">
        <AmbientBackground activeTab={activeTab} />
        <SystemHeader
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          hasSavedRecord={Boolean(savedRecord)}
          hunterName={savedRecord?.profile.displayName}
          level={levelProgress.level}
          totalXp={levelProgress.totalXp}
          todayQuestCount={todayActiveQuests.length}
          inventoryCount={phase3State.inventory.length}
        />

        <main className="mx-auto w-full max-w-5xl flex-1 px-3 py-5 sm:px-6 sm:py-7">
          {activeTab === 'quests' && (
            <TodayQuestsView
              key="tab-quests"
              sessions={phase2State.sessions}
              xpLedger={phase2State.xpLedger}
              levelProgress={levelProgress}
              todayKey={todayKey}
              pendingQuestLoots={pendingQuestLoots}
              onCompleteQuest={handleCompleteQuest}
              onRetryPendingLoot={handleRetryPendingLoot}
              onRescheduleToToday={handleRescheduleToToday}
              onOpenSchedule={() => handleSelectTab('schedule')}
            />
          )}

          {activeTab === 'schedule' && (
            <ScheduleManager
              key="tab-schedule"
              sessions={phase2State.sessions}
              todayKey={todayKey}
              onCreateSession={handleCreateSession}
              onUpdateSession={handleUpdateSession}
              onRescheduleToToday={handleRescheduleToToday}
              onOpenQuests={() => handleSelectTab('quests')}
              onOpenSuggestions={() => handleSelectTab('suggest')}
            />
          )}

          {activeTab === 'suggest' && (
            <SuggestionStudioView
              key="tab-suggest"
              profile={savedRecord?.profile ?? null}
              todayKey={todayKey}
              context={suggestionContext}
              onChangeContext={setSuggestionContext}
              activeDraft={activeSuggestionDraft}
              onChangeActiveDraft={setActiveSuggestionDraft}
              importedDraftIds={importedDraftIds}
              onImportDraft={handleImportSuggestionDraft}
              onOpenSchedule={() => handleSelectTab('schedule')}
              onOpenQuests={() => handleSelectTab('quests')}
            />
          )}

          {activeTab === 'boss' && (
            <BossArenaView
              key="tab-boss"
              bossHistory={phase3State.bossHistory}
              lootLedger={phase3State.lootLedger}
              activeRngSeed={phase3State.activeRngSeed}
              onSubmitBossAttempt={handleSubmitBossAttempt}
              onSetRngSeed={handleSetRngSeed}
              onOpenInventory={() => handleSelectTab('inventory')}
            />
          )}

          {activeTab === 'inventory' && (
            <InventoryEquipmentView
              key="tab-inventory"
              inventory={phase3State.inventory}
              equipped={phase3State.equipped}
              statsBreakdown={effectiveStatsBreakdown}
              onEquipItem={handleEquipItem}
              onUnequipSlot={handleUnequipSlot}
              onOpenBosses={() => handleSelectTab('boss')}
            />
          )}

          {activeTab === 'leaderboard' && (
            <LeaderboardView
              key="tab-leaderboard"
              selfEntry={selfLeaderboardEntry}
              hasProfile={hasProfile}
              leaderboardState={leaderboardState}
              cycleInfo={cycleInfo}
              weeklyInfo={weeklyInfo}
              monthlyInfo={monthlyInfo}
              activeRngSeed={phase3State.activeRngSeed}
              onSyncPowerNow={handleSyncPowerNow}
              onClaimChest={handleClaimChest}
              onImportFriendCode={handleImportFriendCode}
              onRemoveFriend={handleRemoveFriend}
              onOpenProfile={() => handleSelectTab('profile')}
              onOpenInventory={() => handleSelectTab('inventory')}
            />
          )}

          {activeTab === 'profile' &&
            (mode === 'status' && savedRecord ? (
              <CharacterStatusSheet
                key="tab-profile-status"
                record={savedRecord}
                effectiveBreakdown={effectiveStatsBreakdown}
                onOpenInventory={() => handleSelectTab('inventory')}
                onEdit={handleEditProfile}
                onReset={handleResetProfile}
              />
            ) : (
              <ProfileAssessmentForm
                key="tab-profile-form"
                draft={draft}
                errors={errors}
                isEditingExisting={Boolean(savedRecord)}
                onChangeDraft={setDraft}
                onClearFieldError={handleClearFieldError}
                onSubmit={handleSubmitProfile}
                onCancelEdit={savedRecord ? () => setMode('status') : undefined}
              />
            ))}
        </main>

        <footer className="border-t border-slate-800/70 py-4 text-center text-xs text-slate-400">
          Workout Leveling · Dữ liệu lưu cục bộ trên thiết bị
        </footer>
      </div>
    </MotionConfig>
  );
}

export default App;
