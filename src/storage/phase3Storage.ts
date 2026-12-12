import {
  buildQuestLootSourceKey,
  createEmptyPhase3State,
  defaultLootRollProvider,
  equipItemInState,
  evaluateQuestLootInState,
  grantChestRewardsInState,
  isKnownBossId,
  isKnownCatalogItemId,
  reconcilePhase3State,
  recordBossAttemptInState,
  unequipSlotInState,
} from '../domain/phase3Engine';
import type { CompleteQuestOutcome, Phase2State, QuestInputDraft } from '../domain/phase2Types';
import type {
  BossAttemptOutcome,
  BossAttemptRecord,
  ChestRewardOutcome,
  EquipmentMutationOutcome,
  EquipmentSlotId,
  EquippedSlots,
  FlushPendingQuestLootsResult,
  InventoryItemInstance,
  LootLedgerEntry,
  LootRollProvider,
  PendingQuestLootItem,
  Phase3State,
  QuestLootOutcome,
} from '../domain/phase3Types';
import { isValidUnitId } from '../domain/workoutEngine';
import { completeQuestInStorage, loadPhase2State } from './phase2Storage';
import type { StorageLike } from './profileStorage';

/**
 * Isolated storage key for Phase 3 (Bosses, Loot Ledger, Inventory, Equipment).
 * Strictly separated from `workout_leveling_phase1_v1` and `workout_leveling_phase2_v1`.
 */
export const PHASE3_STORAGE_KEY = 'workout_leveling_phase3_v1';

const STORAGE_WRITE_ERROR_MESSAGE =
  'Không thể lưu dữ liệu trang bị và đấu Boss vào bộ nhớ trình duyệt (bộ nhớ đầy hoặc bị chặn). Không có vật phẩm hay kết quả nào được ghi nhận.';

function getDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null;
  }
  return window.localStorage;
}

function sanitizeBossHistory(raw: unknown): BossAttemptRecord[] {
  if (!Array.isArray(raw)) return [];
  const list: BossAttemptRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Partial<BossAttemptRecord>;
    if (
      typeof c.attemptId !== 'string' ||
      c.attemptId.trim().length === 0 ||
      typeof c.bossId !== 'string' ||
      !isKnownBossId(c.bossId) ||
      typeof c.bossName !== 'string' ||
      typeof c.exerciseName !== 'string' ||
      typeof c.targetValue !== 'number' ||
      !Number.isFinite(c.targetValue) ||
      c.targetValue <= 0 ||
      typeof c.actualValue !== 'number' ||
      !Number.isFinite(c.actualValue) ||
      c.actualValue <= 0 ||
      !isValidUnitId(c.unit) ||
      (c.outcome !== 'victory' && c.outcome !== 'defeat') ||
      typeof c.attemptedAt !== 'string'
    ) {
      continue;
    }

    list.push({
      attemptId: c.attemptId.trim(),
      bossId: c.bossId,
      bossName: c.bossName,
      exerciseName: c.exerciseName,
      targetValue: c.targetValue,
      actualValue: c.actualValue,
      unit: c.unit,
      outcome: c.outcome,
      attemptedAt: c.attemptedAt,
      lootEvaluated: Boolean(c.lootEvaluated),
      ...(typeof c.rollValue === 'number' && Number.isFinite(c.rollValue)
        ? { rollValue: c.rollValue }
        : {}),
      ...(typeof c.dropRate === 'number' && Number.isFinite(c.dropRate)
        ? { dropRate: c.dropRate }
        : {}),
      ...(typeof c.droppedItemInstanceId === 'string' && c.droppedItemInstanceId.trim()
        ? { droppedItemInstanceId: c.droppedItemInstanceId.trim() }
        : {}),
      ...(typeof c.droppedItemId === 'string' && isKnownCatalogItemId(c.droppedItemId)
        ? { droppedItemId: c.droppedItemId }
        : {}),
      ...(typeof c.droppedItemName === 'string' && c.droppedItemName.trim()
        ? { droppedItemName: c.droppedItemName.trim() }
        : {}),
    });
  }
  return list;
}

function sanitizeInventory(raw: unknown): InventoryItemInstance[] {
  if (!Array.isArray(raw)) return [];
  const list: InventoryItemInstance[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Partial<InventoryItemInstance>;
    if (
      typeof c.instanceId === 'string' &&
      c.instanceId.trim().length > 0 &&
      typeof c.itemId === 'string' &&
      isKnownCatalogItemId(c.itemId) &&
      typeof c.acquiredAt === 'string' &&
      typeof c.sourceKey === 'string' &&
      typeof c.sourceLabel === 'string'
    ) {
      list.push({
        instanceId: c.instanceId.trim(),
        itemId: c.itemId,
        acquiredAt: c.acquiredAt,
        sourceKey: c.sourceKey,
        sourceLabel: c.sourceLabel,
      });
    }
  }
  return list;
}

function sanitizeLootLedger(raw: unknown): LootLedgerEntry[] {
  if (!Array.isArray(raw)) return [];
  const list: LootLedgerEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Partial<LootLedgerEntry>;
    if (
      typeof c.sourceKey === 'string' &&
      c.sourceKey.trim().length > 0 &&
      (c.sourceKind === 'quest' || c.sourceKind === 'boss' || c.sourceKind === 'chest') &&
      typeof c.sourceLabel === 'string' &&
      typeof c.evaluatedAt === 'string' &&
      typeof c.dropRate === 'number' &&
      Number.isFinite(c.dropRate) &&
      typeof c.rollValue === 'number' &&
      Number.isFinite(c.rollValue) &&
      typeof c.dropped === 'boolean'
    ) {
      list.push({
        sourceKey: c.sourceKey.trim(),
        sourceKind: c.sourceKind,
        sourceLabel: c.sourceLabel,
        evaluatedAt: c.evaluatedAt,
        dropRate: c.dropRate,
        rollValue: c.rollValue,
        dropped: c.dropped,
        seedUsed: typeof c.seedUsed === 'string' ? c.seedUsed : null,
        ...(typeof c.itemInstanceId === 'string' && c.itemInstanceId.trim()
          ? { itemInstanceId: c.itemInstanceId.trim() }
          : {}),
        ...(typeof c.itemId === 'string' && isKnownCatalogItemId(c.itemId)
          ? { itemId: c.itemId }
          : {}),
        ...(typeof c.itemName === 'string' && c.itemName.trim()
          ? { itemName: c.itemName.trim() }
          : {}),
      });
    }
  }
  return list;
}

function sanitizeEquipped(raw: unknown): EquippedSlots {
  if (!raw || typeof raw !== 'object') {
    return { weapon: null, armor: null, accessory: null };
  }
  const c = raw as Partial<EquippedSlots>;
  return {
    weapon: typeof c.weapon === 'string' && c.weapon.trim() ? c.weapon.trim() : null,
    armor: typeof c.armor === 'string' && c.armor.trim() ? c.armor.trim() : null,
    accessory: typeof c.accessory === 'string' && c.accessory.trim() ? c.accessory.trim() : null,
  };
}

export function loadPhase3State(
  storage: StorageLike | null = getDefaultStorage(),
): Phase3State {
  if (!storage) {
    return createEmptyPhase3State();
  }
  try {
    const raw = storage.getItem(PHASE3_STORAGE_KEY);
    if (!raw) {
      return createEmptyPhase3State();
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return createEmptyPhase3State();
    }
    const candidate = parsed as Partial<Phase3State>;
    if (candidate.version !== 1) {
      return createEmptyPhase3State();
    }

    return reconcilePhase3State({
      version: 1,
      bossHistory: sanitizeBossHistory(candidate.bossHistory),
      inventory: sanitizeInventory(candidate.inventory),
      equipped: sanitizeEquipped(candidate.equipped),
      lootLedger: sanitizeLootLedger(candidate.lootLedger),
      activeRngSeed: typeof candidate.activeRngSeed === 'string' ? candidate.activeRngSeed : '',
    });
  } catch {
    return createEmptyPhase3State();
  }
}

export function savePhase3State(
  state: Phase3State,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  if (!storage) {
    return false;
  }
  try {
    const reconciled = reconcilePhase3State(state);
    storage.setItem(PHASE3_STORAGE_KEY, JSON.stringify(reconciled));
    return true;
  } catch {
    return false;
  }
}

export function recordBossAttemptInStorage(
  bossId: string,
  attemptId: string,
  rawActualValue: string,
  storage: StorageLike | null = getDefaultStorage(),
  attemptedAt: string = new Date().toISOString(),
  rollProvider: LootRollProvider = defaultLootRollProvider,
): BossAttemptOutcome {
  const latest = loadPhase3State(storage);
  const outcome = recordBossAttemptInState(
    latest,
    bossId,
    attemptId,
    rawActualValue,
    attemptedAt,
    rollProvider,
  );
  if (outcome.status === 'recorded') {
    if (!savePhase3State(outcome.state, storage)) {
      return {
        status: 'rejected',
        state: latest,
        message: STORAGE_WRITE_ERROR_MESSAGE,
      };
    }
  }
  return outcome;
}

export function evaluateQuestLootInStorage(
  sessionId: string,
  sessionTitle: string,
  allTargetsMet: boolean,
  storage: StorageLike | null = getDefaultStorage(),
  evaluatedAt: string = new Date().toISOString(),
  rollProvider: LootRollProvider = defaultLootRollProvider,
): QuestLootOutcome {
  const latest = loadPhase3State(storage);
  const outcome = evaluateQuestLootInState(
    latest,
    sessionId,
    sessionTitle,
    allTargetsMet,
    evaluatedAt,
    rollProvider,
  );
  if (outcome.status === 'evaluated') {
    if (!savePhase3State(outcome.state, storage)) {
      return {
        status: 'rejected',
        state: latest,
        message: STORAGE_WRITE_ERROR_MESSAGE,
      };
    }
  }
  return outcome;
}

export function grantChestRewardsInStorage(
  chestKey: string,
  chestLabel: string,
  itemIds: string[],
  storage: StorageLike | null = getDefaultStorage(),
  grantedAt: string = new Date().toISOString(),
): ChestRewardOutcome {
  const latest = loadPhase3State(storage);
  const outcome = grantChestRewardsInState(latest, chestKey, chestLabel, itemIds, grantedAt);
  if (outcome.status === 'granted') {
    if (!savePhase3State(outcome.state, storage)) {
      return {
        status: 'rejected',
        state: latest,
        grantedItems: [],
        message: STORAGE_WRITE_ERROR_MESSAGE,
      };
    }
  }
  return outcome;
}

export function equipItemInStorage(
  instanceId: string,
  storage: StorageLike | null = getDefaultStorage(),
): EquipmentMutationOutcome {
  const latest = loadPhase3State(storage);
  const outcome = equipItemInState(latest, instanceId);
  if (outcome.status === 'ok') {
    if (!savePhase3State(outcome.state, storage)) {
      return {
        status: 'rejected',
        state: latest,
        message: STORAGE_WRITE_ERROR_MESSAGE,
      };
    }
  }
  return outcome;
}

export function unequipSlotInStorage(
  slot: EquipmentSlotId,
  storage: StorageLike | null = getDefaultStorage(),
): EquipmentMutationOutcome {
  const latest = loadPhase3State(storage);
  const outcome = unequipSlotInState(latest, slot);
  if (outcome.status === 'ok') {
    if (!savePhase3State(outcome.state, storage)) {
      return {
        status: 'rejected',
        state: latest,
        message: STORAGE_WRITE_ERROR_MESSAGE,
      };
    }
  }
  return outcome;
}

export function setActiveRngSeedInStorage(
  seed: string,
  storage: StorageLike | null = getDefaultStorage(),
): EquipmentMutationOutcome {
  const latest = loadPhase3State(storage);
  const cleaned = seed.trim().slice(0, 64);
  const nextState = reconcilePhase3State({
    ...latest,
    activeRngSeed: cleaned,
  });
  if (!savePhase3State(nextState, storage)) {
    return {
      status: 'rejected',
      state: latest,
      message: STORAGE_WRITE_ERROR_MESSAGE,
    };
  }
  return {
    status: 'ok',
    state: nextState,
    message: cleaned
      ? `Đã áp dụng seed RNG kiểm chứng: "${cleaned}".`
      : 'Đã chuyển về chế độ ngẫu nhiên chuẩn.',
  };
}

/**
 * Pure selector returning ONLY live Phase 3+ completed quests explicitly marked
 * `completion.lootEligible === true` (persisted atomically with Phase 2 XP) that have not
 * yet been recorded in `phase3State.lootLedger`.
 * Pre-existing Phase 2 records lack `lootEligible: true`, guaranteeing zero retroactive loot.
 */
export function getPendingQuestLootsFromStates(
  phase2State: Phase2State,
  phase3State: Phase3State,
): PendingQuestLootItem[] {
  const evaluatedKeys = new Set(phase3State.lootLedger.map((entry) => entry.sourceKey));
  const pending: PendingQuestLootItem[] = [];

  for (const session of phase2State.sessions) {
    if (
      session.status === 'completed' &&
      session.completion &&
      session.completion.lootEligible === true
    ) {
      const sourceKey = buildQuestLootSourceKey(session.id);
      if (!evaluatedKeys.has(sourceKey)) {
        pending.push({
          sessionId: session.id,
          sessionTitle: session.title,
          allTargetsMet: Boolean(session.completion.xpBreakdown.allTargetsMet),
          completedAt: session.completion.completedAt,
        });
      }
    }
  }

  return pending;
}

/**
 * Recovers and evaluates any pending `lootEligible: true` Phase 3+ quests whose Phase 2 XP
 * was saved while Phase 3 persistence previously failed (e.g. selective QuotaExceededError).
 * Works across full page reload even if ALL extra storage writes failed during the quota error,
 * because `lootEligible: true` was persisted atomically in the Phase 2 completion write.
 * Each quest:<sessionId> is evaluated strictly once; pre-existing Phase 2 history is untouched.
 */
export function flushPendingQuestLootsInStorage(
  storage: StorageLike | null = getDefaultStorage(),
  rollProvider: LootRollProvider = defaultLootRollProvider,
): FlushPendingQuestLootsResult {
  const phase2State = loadPhase2State(storage);
  let currentState = loadPhase3State(storage);
  const queue = getPendingQuestLootsFromStates(phase2State, currentState);

  const evaluatedOutcomes: QuestLootOutcome[] = [];
  let hadStorageError = false;

  for (const item of queue) {
    const outcome = evaluateQuestLootInStorage(
      item.sessionId,
      item.sessionTitle,
      item.allTargetsMet,
      storage,
      item.completedAt,
      rollProvider,
    );
    currentState = outcome.state;
    evaluatedOutcomes.push(outcome);
    if (outcome.status === 'rejected') {
      hadStorageError = true;
    }
  }

  const remainingPending = getPendingQuestLootsFromStates(phase2State, currentState);

  return {
    state: currentState,
    remainingPending,
    evaluatedOutcomes,
    hadStorageError,
  };
}

/**
 * Coordinated Phase 2 + Phase 3 quest completion:
 * 1. Persists Quest completion, XP, and atomic `lootEligible: true` marker in Phase 2
 *    (`workout_leveling_phase2_v1`).
 * 2. Only when Phase 2 returns `status === 'completed'`, evaluates Quest loot once in Phase 3
 *    (`workout_leveling_phase3_v1`).
 * 3. If Phase 3 write fails (e.g. QuotaExceededError), Phase 2 XP & `lootEligible: true` remain
 *    safely persisted so reload/retry automatically evaluates loot strictly once when storage
 *    recovers, without ever touching pre-existing Phase 2 history.
 */
export function completeQuestAndEvaluateLootInStorage(
  sessionId: string,
  inputs: QuestInputDraft,
  todayKey: string,
  storage: StorageLike | null = getDefaultStorage(),
  completedAt: string = new Date().toISOString(),
  rollProvider: LootRollProvider = defaultLootRollProvider,
): {
  questOutcome: CompleteQuestOutcome;
  lootOutcome?: QuestLootOutcome;
  pendingQuestLoots: PendingQuestLootItem[];
} {
  const questOutcome = completeQuestInStorage(
    sessionId,
    inputs,
    todayKey,
    storage,
    completedAt,
    true,
  );
  if (questOutcome.status !== 'completed') {
    const latestP3 = loadPhase3State(storage);
    return {
      questOutcome,
      pendingQuestLoots: getPendingQuestLootsFromStates(questOutcome.state, latestP3),
    };
  }

  const allTargetsMet = Boolean(questOutcome.session.completion?.xpBreakdown.allTargetsMet);
  const lootOutcome = evaluateQuestLootInStorage(
    questOutcome.session.id,
    questOutcome.session.title,
    allTargetsMet,
    storage,
    completedAt,
    rollProvider,
  );

  return {
    questOutcome,
    lootOutcome,
    pendingQuestLoots: getPendingQuestLootsFromStates(questOutcome.state, lootOutcome.state),
  };
}

