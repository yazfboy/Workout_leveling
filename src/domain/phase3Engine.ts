import {
  BOSS_CHALLENGE_MAP,
  EQUIPMENT_CATALOG_MAP,
  QUEST_LOOT_POOL,
  QUEST_LOOT_RULES,
} from './phase3Constants';
import type {
  ActivePassiveStatus,
  BossAttemptOutcome,
  BossAttemptRecord,
  ChestRewardOutcome,
  EffectiveStatsBreakdown,
  EquipmentMutationOutcome,
  EquipmentSlotId,
  InventoryItemInstance,
  LootLedgerEntry,
  LootRollProvider,
  LootSourceKind,
  Phase3State,
  QuestLootOutcome,
  RollProviderResult,
  StatBonus,
  StatSnapshot,
} from './phase3Types';
import { resolveRankTier } from './statsEngine';
import type { CharacterStats } from './types';
import { generateEntityId, parsePositiveNumber } from './workoutEngine';

export const ZERO_BONUS: StatBonus = { str: 0, vit: 0, end: 0, agi: 0 };

function hasOwn(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

export function isKnownCatalogItemId(itemId: string): boolean {
  return hasOwn(EQUIPMENT_CATALOG_MAP, itemId);
}

export function isKnownBossId(bossId: string): boolean {
  return hasOwn(BOSS_CHALLENGE_MAP, bossId);
}

export const FALLBACK_BASE_STATS: StatSnapshot = {
  str: 10,
  vit: 10,
  end: 10,
  agi: 10,
  powerScore: 40,
  rank: 'E',
  title: 'Tân Binh Khởi Thức',
};

export function createEmptyPhase3State(): Phase3State {
  return {
    version: 1,
    bossHistory: [],
    inventory: [],
    equipped: {
      weapon: null,
      armor: null,
      accessory: null,
    },
    lootLedger: [],
    activeRngSeed: '',
  };
}

/**
 * Pure FNV-1a 32-bit hash for deterministic PRNG seeding.
 */
export function hashStringFNV1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Pure Mulberry32 PRNG returning deterministic floats in [0, 1).
 */
export function mulberry32Next(seedUint32: number): { value: number; nextSeed: number } {
  let t = (seedUint32 + 0x6d2b79f5) >>> 0;
  let z = Math.imul(t ^ (t >>> 15), t | 1);
  z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
  const value = ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  return { value, nextSeed: t };
}

/**
 * Pure deterministic roll generator for reproducible unit tests and QA verification.
 * Rounds roll to 4 decimal places for clean display and exact verification.
 */
export function computeDeterministicRoll(seed: string, key: string): {
  dropRoll: number;
  itemRoll: number;
} {
  const initialHash = hashStringFNV1a(`${seed}::${key}`);
  const first = mulberry32Next(initialHash);
  const second = mulberry32Next(first.nextSeed);
  return {
    dropRoll: Math.floor(first.value * 10000) / 10000,
    itemRoll: Math.floor(second.value * 10000) / 10000,
  };
}

function generateCryptoFloat(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return Math.floor((buf[0] / 4294967296) * 10000) / 10000;
  }
  return Math.floor(Math.random() * 10000) / 10000;
}

/**
 * Default loot roll provider:
 * - If `activeSeed` is non-empty: uses pure deterministic roll keyed by `${sourceKind}:${ledgerIndex}`
 *   so QA can reliably reproduce drop vs no-drop even when quest sessionIds are random UUIDs.
 * - Otherwise: uses cryptographic random floats.
 */
export function defaultLootRollProvider(
  _sourceKey: string,
  sourceKind: LootSourceKind,
  ledgerIndex: number,
  activeSeed: string,
): RollProviderResult {
  const trimmedSeed = activeSeed.trim();
  if (trimmedSeed.length > 0) {
    const { dropRoll, itemRoll } = computeDeterministicRoll(
      trimmedSeed,
      `${sourceKind}:${ledgerIndex}`,
    );
    return {
      dropRoll,
      itemRoll,
      seedUsed: trimmedSeed,
    };
  }

  return {
    dropRoll: generateCryptoFloat(),
    itemRoll: generateCryptoFloat(),
    seedUsed: null,
  };
}

export function buildQuestLootSourceKey(sessionId: string): string {
  return `quest:${sessionId}`;
}

export function buildBossLootSourceKey(attemptId: string): string {
  return `boss:${attemptId}`;
}

export function buildChestLootSourceKey(chestKey: string): string {
  return `chest:${chestKey}`;
}

/**
 * Deterministic next attemptId per boss based on recorded attempt count.
 * Because two simultaneously opened tabs see the same attempt count on load,
 * both start with the same attemptId, allowing natural cross-tab idempotency verification.
 */
export function getNextBossAttemptId(bossHistory: BossAttemptRecord[], bossId: string): string {
  const existingIds = new Set(bossHistory.map((a) => a.attemptId));
  let seq = bossHistory.filter((a) => a.bossId === bossId).length + 1;
  let candidate = `att_${bossId}_${seq}`;
  while (existingIds.has(candidate)) {
    seq += 1;
    candidate = `att_${bossId}_${seq}`;
  }
  return candidate;
}

export function pickItemFromPool(pool: string[], itemRoll: number): string {
  const validPool = pool.filter((id) => isKnownCatalogItemId(id));
  if (validPool.length === 0) {
    return 'item_shadow_mesh';
  }
  const clamped = Math.min(Math.max(itemRoll, 0), 0.9999);
  const index = Math.floor(clamped * validPool.length);
  return validPool[index];
}

export function reconcilePhase3State(state: Phase3State): Phase3State {
  // Deduplicate bossHistory by attemptId (keep first recorded)
  const attemptMap = new Map<string, BossAttemptRecord>();
  for (const attempt of state.bossHistory) {
    if (isKnownBossId(attempt.bossId) && !attemptMap.has(attempt.attemptId)) {
      attemptMap.set(attempt.attemptId, attempt);
    }
  }

  // Deduplicate inventory by instanceId and verify itemId exists in catalog
  const inventoryMap = new Map<string, InventoryItemInstance>();
  for (const inst of state.inventory) {
    if (isKnownCatalogItemId(inst.itemId) && !inventoryMap.has(inst.instanceId)) {
      inventoryMap.set(inst.instanceId, inst);
    }
  }

  // Deduplicate lootLedger by sourceKey (keep first evaluated)
  const ledgerMap = new Map<string, LootLedgerEntry>();
  for (const entry of state.lootLedger) {
    if (!ledgerMap.has(entry.sourceKey)) {
      ledgerMap.set(entry.sourceKey, entry);
    }
  }

  // Validate equipped references point to existing inventory items of the matching slot
  const resolveSlot = (slot: EquipmentSlotId, instanceId: string | null): string | null => {
    if (!instanceId) return null;
    const inst = inventoryMap.get(instanceId);
    if (!inst || !isKnownCatalogItemId(inst.itemId)) return null;
    const catalogItem = EQUIPMENT_CATALOG_MAP[inst.itemId];
    if (catalogItem.slot !== slot) return null;
    return inst.instanceId;
  };

  return {
    version: 1,
    bossHistory: Array.from(attemptMap.values()),
    inventory: Array.from(inventoryMap.values()),
    equipped: {
      weapon: resolveSlot('weapon', state.equipped.weapon),
      armor: resolveSlot('armor', state.equipped.armor),
      accessory: resolveSlot('accessory', state.equipped.accessory),
    },
    lootLedger: Array.from(ledgerMap.values()),
    activeRngSeed: typeof state.activeRngSeed === 'string' ? state.activeRngSeed.trim().slice(0, 64) : '',
  };
}

export function validateBossActualInput(
  bossId: string,
  rawValue: string,
): { value?: number; error?: string } {
  if (!isKnownBossId(bossId)) {
    return { error: 'Không tìm thấy thử thách boss hợp lệ.' };
  }
  const boss = BOSS_CHALLENGE_MAP[bossId];
  return parsePositiveNumber(rawValue, boss.unit, 'Kết quả thử thách');
}

export function recordBossAttemptInState(
  state: Phase3State,
  bossId: string,
  attemptId: string,
  rawActualValue: string,
  attemptedAt: string = new Date().toISOString(),
  rollProvider: LootRollProvider = defaultLootRollProvider,
): BossAttemptOutcome {
  const trimmedAttemptId = attemptId.trim();
  if (!trimmedAttemptId) {
    return {
      status: 'rejected',
      state,
      message: 'Thiếu mã lượt thử thách (attemptId).',
    };
  }

  if (!isKnownBossId(bossId)) {
    return {
      status: 'rejected',
      state,
      message: 'Không tìm thấy thử thách boss tương ứng.',
    };
  }
  const boss = BOSS_CHALLENGE_MAP[bossId];

  const existingAttempt = state.bossHistory.find((a) => a.attemptId === trimmedAttemptId);
  if (existingAttempt) {
    return {
      status: 'already_recorded',
      state,
      attempt: existingAttempt,
      message: `Lượt thử "${trimmedAttemptId}" đã được ghi nhận trước đó — không tạo trùng bản ghi hay xét lại loot.`,
    };
  }

  const parsed = validateBossActualInput(bossId, rawActualValue);
  if (parsed.error || parsed.value === undefined) {
    return {
      status: 'rejected',
      state,
      message: parsed.error ?? 'Kết quả thử thách không hợp lệ.',
      fieldError: parsed.error ?? 'Kết quả thử thách không hợp lệ.',
    };
  }

  const actualValue = parsed.value;
  const isVictory = actualValue >= boss.targetValue;
  const sourceKey = buildBossLootSourceKey(trimmedAttemptId);

  let lootEntry: LootLedgerEntry | undefined;
  let droppedItem: InventoryItemInstance | undefined;

  // Defeat NEVER evaluates or grants loot. Victory evaluates loot ONCE per boss:<attemptId>.
  if (isVictory && !state.lootLedger.some((e) => e.sourceKey === sourceKey)) {
    const rollResult = rollProvider(sourceKey, 'boss', state.lootLedger.length, state.activeRngSeed);
    const dropped = rollResult.dropRoll < boss.dropRate;

    if (dropped) {
      const itemId = pickItemFromPool(boss.dropPool, rollResult.itemRoll);
      const catalogItem = EQUIPMENT_CATALOG_MAP[itemId];
      droppedItem = {
        instanceId: generateEntityId('item'),
        itemId,
        acquiredAt: attemptedAt,
        sourceKey,
        sourceLabel: `Thắng Boss: ${boss.name}`,
      };
      lootEntry = {
        sourceKey,
        sourceKind: 'boss',
        sourceLabel: `Boss: ${boss.name}`,
        evaluatedAt: attemptedAt,
        dropRate: boss.dropRate,
        rollValue: rollResult.dropRoll,
        dropped: true,
        seedUsed: rollResult.seedUsed,
        itemInstanceId: droppedItem.instanceId,
        itemId: catalogItem.id,
        itemName: catalogItem.name,
      };
    } else {
      lootEntry = {
        sourceKey,
        sourceKind: 'boss',
        sourceLabel: `Boss: ${boss.name}`,
        evaluatedAt: attemptedAt,
        dropRate: boss.dropRate,
        rollValue: rollResult.dropRoll,
        dropped: false,
        seedUsed: rollResult.seedUsed,
      };
    }
  }

  const attempt: BossAttemptRecord = {
    attemptId: trimmedAttemptId,
    bossId: boss.id,
    bossName: boss.name,
    exerciseName: boss.exerciseName,
    targetValue: boss.targetValue,
    actualValue,
    unit: boss.unit,
    outcome: isVictory ? 'victory' : 'defeat',
    attemptedAt,
    lootEvaluated: Boolean(lootEntry),
    ...(lootEntry
      ? {
          rollValue: lootEntry.rollValue,
          dropRate: lootEntry.dropRate,
        }
      : {}),
    ...(droppedItem && lootEntry?.itemName
      ? {
          droppedItemInstanceId: droppedItem.instanceId,
          droppedItemId: droppedItem.itemId,
          droppedItemName: lootEntry.itemName,
        }
      : {}),
  };

  const nextState = reconcilePhase3State({
    ...state,
    bossHistory: [attempt, ...state.bossHistory],
    inventory: droppedItem ? [droppedItem, ...state.inventory] : state.inventory,
    lootLedger: lootEntry ? [lootEntry, ...state.lootLedger] : state.lootLedger,
  });

  return {
    status: 'recorded',
    state: nextState,
    attempt,
    ...(lootEntry ? { lootEntry } : {}),
    ...(droppedItem ? { droppedItem } : {}),
  };
}

export function evaluateQuestLootInState(
  state: Phase3State,
  sessionId: string,
  sessionTitle: string,
  allTargetsMet: boolean,
  evaluatedAt: string = new Date().toISOString(),
  rollProvider: LootRollProvider = defaultLootRollProvider,
): QuestLootOutcome {
  const trimmedSessionId = sessionId.trim();
  if (!trimmedSessionId) {
    return {
      status: 'rejected',
      state,
      message: 'Thiếu mã buổi tập để xét rơi đồ quest.',
    };
  }

  const sourceKey = buildQuestLootSourceKey(trimmedSessionId);
  const existingEntry = state.lootLedger.find((e) => e.sourceKey === sourceKey);
  if (existingEntry) {
    return {
      status: 'already_evaluated',
      state,
      lootEntry: existingEntry,
      message: 'Quest này đã được xét rơi đồ trước đó — không xét lại.',
    };
  }

  const dropRate = allTargetsMet
    ? QUEST_LOOT_RULES.perfectDropRate
    : QUEST_LOOT_RULES.standardDropRate;

  const rollResult = rollProvider(sourceKey, 'quest', state.lootLedger.length, state.activeRngSeed);
  const dropped = rollResult.dropRoll < dropRate;

  let droppedItem: InventoryItemInstance | undefined;
  let lootEntry: LootLedgerEntry;

  if (dropped) {
    const itemId = pickItemFromPool(QUEST_LOOT_POOL, rollResult.itemRoll);
    const catalogItem = EQUIPMENT_CATALOG_MAP[itemId];
    droppedItem = {
      instanceId: generateEntityId('item'),
      itemId,
      acquiredAt: evaluatedAt,
      sourceKey,
      sourceLabel: `Quest: ${sessionTitle}`,
    };
    lootEntry = {
      sourceKey,
      sourceKind: 'quest',
      sourceLabel: `Quest: ${sessionTitle}`,
      evaluatedAt,
      dropRate,
      rollValue: rollResult.dropRoll,
      dropped: true,
      seedUsed: rollResult.seedUsed,
      itemInstanceId: droppedItem.instanceId,
      itemId: catalogItem.id,
      itemName: catalogItem.name,
    };
  } else {
    lootEntry = {
      sourceKey,
      sourceKind: 'quest',
      sourceLabel: `Quest: ${sessionTitle}`,
      evaluatedAt,
      dropRate,
      rollValue: rollResult.dropRoll,
      dropped: false,
      seedUsed: rollResult.seedUsed,
    };
  }

  const nextState = reconcilePhase3State({
    ...state,
    inventory: droppedItem ? [droppedItem, ...state.inventory] : state.inventory,
    lootLedger: [lootEntry, ...state.lootLedger],
  });

  return {
    status: 'evaluated',
    state: nextState,
    lootEntry,
    ...(droppedItem ? { droppedItem } : {}),
  };
}

export function grantChestRewardsInState(
  state: Phase3State,
  chestKey: string,
  chestLabel: string,
  itemIds: string[],
  grantedAt: string = new Date().toISOString(),
): ChestRewardOutcome {
  const trimmedChestKey = chestKey.trim();
  if (!trimmedChestKey) {
    return {
      status: 'rejected',
      state,
      grantedItems: [],
      message: 'Thiếu mã rương thưởng hợp lệ.',
    };
  }

  const trimmedLabel = chestLabel.trim() || 'Rương thưởng Xếp hạng';
  const sourceKey = buildChestLootSourceKey(trimmedChestKey);
  const existingEntry = state.lootLedger.find((e) => e.sourceKey === sourceKey);
  if (existingEntry) {
    return {
      status: 'already_claimed',
      state,
      lootEntry: existingEntry,
      grantedItems: [],
      message: 'Rương thưởng kỳ này đã được mở trước đó — không cấp trùng trang bị.',
    };
  }

  const validItemIds = itemIds.filter((id) => typeof id === 'string' && isKnownCatalogItemId(id));
  if (validItemIds.length === 0) {
    return {
      status: 'rejected',
      state,
      grantedItems: [],
      message: 'Không có trang bị hợp lệ để trao từ rương thưởng.',
    };
  }

  const existingInstanceIds = new Set(state.inventory.map((inst) => inst.instanceId));
  const grantedItems: InventoryItemInstance[] = [];

  for (const itemId of validItemIds) {
    let instanceId = generateEntityId('item');
    while (existingInstanceIds.has(instanceId)) {
      instanceId = generateEntityId('item');
    }
    existingInstanceIds.add(instanceId);

    grantedItems.push({
      instanceId,
      itemId,
      acquiredAt: grantedAt,
      sourceKey,
      sourceLabel: trimmedLabel,
    });
  }

  const grantedNames = grantedItems.map((inst) => EQUIPMENT_CATALOG_MAP[inst.itemId].name);
  const trimmedSeed = state.activeRngSeed.trim();
  const lootEntry: LootLedgerEntry = {
    sourceKey,
    sourceKind: 'chest',
    sourceLabel: trimmedLabel,
    evaluatedAt: grantedAt,
    dropRate: 1,
    rollValue: 0,
    dropped: true,
    seedUsed: trimmedSeed.length > 0 ? trimmedSeed : null,
    itemInstanceId: grantedItems[0].instanceId,
    itemId: grantedItems[0].itemId,
    itemName: grantedNames.join(' + '),
  };

  const nextState = reconcilePhase3State({
    ...state,
    inventory: [...grantedItems, ...state.inventory],
    lootLedger: [lootEntry, ...state.lootLedger],
  });

  return {
    status: 'granted',
    state: nextState,
    lootEntry,
    grantedItems,
    message: `Đã trao ${grantedNames.join(' và ')} từ ${trimmedLabel}.`,
  };
}

export function equipItemInState(
  state: Phase3State,
  instanceId: string,
): EquipmentMutationOutcome {
  const inst = state.inventory.find((i) => i.instanceId === instanceId);
  if (!inst) {
    return {
      status: 'rejected',
      state,
      message: 'Không tìm thấy vật phẩm trong kho đồ.',
    };
  }

  if (!isKnownCatalogItemId(inst.itemId)) {
    return {
      status: 'rejected',
      state,
      message: 'Dữ liệu vật phẩm không hợp lệ.',
    };
  }
  const catalogItem = EQUIPMENT_CATALOG_MAP[inst.itemId];

  const currentInSlot = state.equipped[catalogItem.slot];
  if (currentInSlot === inst.instanceId) {
    return {
      status: 'ok',
      state,
      message: `"${catalogItem.name}" đang được trang bị sẵn.`,
    };
  }

  const previousItem = currentInSlot
    ? state.inventory.find((i) => i.instanceId === currentInSlot)
    : undefined;
  const previousName = previousItem ? EQUIPMENT_CATALOG_MAP[previousItem.itemId]?.name : undefined;

  const nextState = reconcilePhase3State({
    ...state,
    equipped: {
      ...state.equipped,
      [catalogItem.slot]: inst.instanceId,
    },
  });

  return {
    status: 'ok',
    state: nextState,
    message: previousName
      ? `Đã trang bị "${catalogItem.name}" (thay thế "${previousName}" về kho).`
      : `Đã trang bị "${catalogItem.name}".`,
  };
}

export function unequipSlotInState(
  state: Phase3State,
  slot: EquipmentSlotId,
): EquipmentMutationOutcome {
  const currentId = state.equipped[slot];
  if (!currentId) {
    return {
      status: 'rejected',
      state,
      message: 'Ô trang bị này hiện đang trống.',
    };
  }

  const inst = state.inventory.find((i) => i.instanceId === currentId);
  const itemName = inst ? EQUIPMENT_CATALOG_MAP[inst.itemId]?.name : 'vật phẩm';

  const nextState = reconcilePhase3State({
    ...state,
    equipped: {
      ...state.equipped,
      [slot]: null,
    },
  });

  return {
    status: 'ok',
    state: nextState,
    message: `Đã tháo "${itemName}" về kho đồ.`,
  };
}

export function calculateEffectiveStats(
  baseStats: CharacterStats | null,
  state: Phase3State,
): EffectiveStatsBreakdown {
  const hasProfile = Boolean(baseStats);
  const base: StatSnapshot = baseStats
    ? {
        str: baseStats.str,
        vit: baseStats.vit,
        end: baseStats.end,
        agi: baseStats.agi,
        powerScore: baseStats.powerScore,
        rank: baseStats.rank,
        title: baseStats.title,
      }
    : { ...FALLBACK_BASE_STATS };

  const equipmentBonus: StatBonus = { str: 0, vit: 0, end: 0, agi: 0 };
  const passiveBonus: StatBonus = { str: 0, vit: 0, end: 0, agi: 0 };

  const equippedEntries: {
    slot: EquipmentSlotId;
    instance: InventoryItemInstance;
    catalog: (typeof EQUIPMENT_CATALOG_MAP)[string];
  }[] = [];

  for (const slot of ['weapon', 'armor', 'accessory'] as const) {
    const instId = state.equipped[slot];
    if (!instId) continue;
    const inst = state.inventory.find((i) => i.instanceId === instId);
    if (!inst || !isKnownCatalogItemId(inst.itemId)) continue;
    const catalog = EQUIPMENT_CATALOG_MAP[inst.itemId];
    if (catalog.slot !== slot) continue;
    equippedEntries.push({ slot, instance: inst, catalog });
    equipmentBonus.str += catalog.statBonus.str;
    equipmentBonus.vit += catalog.statBonus.vit;
    equipmentBonus.end += catalog.statBonus.end;
    equipmentBonus.agi += catalog.statBonus.agi;
  }

  const equippedCount = equippedEntries.length;
  const activePassives: ActivePassiveStatus[] = [];

  for (const { instance, catalog } of equippedEntries) {
    if (!catalog.passive) continue;
    const p = catalog.passive;
    let isActive = false;
    let statusReason = '';
    const appliedBonus: StatBonus = { str: 0, vit: 0, end: 0, agi: 0 };

    switch (p.id) {
      case 'always_end_10pct': {
        const bonusEnd = Math.round(base.end * 0.1);
        isActive = true;
        appliedBonus.end = bonusEnd;
        statusReason = `Đang kích hoạt (+${bonusEnd} END từ 10% của ${base.end} END gốc)`;
        break;
      }
      case 'pair_equipped_2plus': {
        isActive = equippedCount >= 2;
        if (isActive) {
          appliedBonus.str = 4;
          appliedBonus.agi = 2;
          statusReason = `Đang kích hoạt (${equippedCount}/3 ô trang bị)`;
        } else {
          statusReason = `Chưa kích hoạt (mới mặc ${equippedCount}/2 món yêu cầu)`;
        }
        break;
      }
      case 'base_str_30plus': {
        isActive = base.str >= 30;
        if (isActive) {
          appliedBonus.str = 5;
          statusReason = `Đang kích hoạt (STR gốc ${base.str} ≥ 30)`;
        } else {
          statusReason = `Chưa kích hoạt (STR gốc ${base.str} < 30)`;
        }
        break;
      }
      case 'base_vit_25plus': {
        isActive = base.vit >= 25;
        if (isActive) {
          appliedBonus.vit = 6;
          appliedBonus.end = 4;
          statusReason = `Đang kích hoạt (VIT gốc ${base.vit} ≥ 25)`;
        } else {
          statusReason = `Chưa kích hoạt (VIT gốc ${base.vit} < 25)`;
        }
        break;
      }
      case 'full_set_3slots': {
        isActive = equippedCount === 3;
        if (isActive) {
          appliedBonus.str = 5;
          appliedBonus.vit = 5;
          appliedBonus.end = 5;
          appliedBonus.agi = 5;
          statusReason = 'Đang kích hoạt (đủ bộ 3/3 ô trang bị)';
        } else {
          statusReason = `Chưa kích hoạt (hiện mặc ${equippedCount}/3 ô)`;
        }
        break;
      }
    }

    if (isActive) {
      passiveBonus.str += appliedBonus.str;
      passiveBonus.vit += appliedBonus.vit;
      passiveBonus.end += appliedBonus.end;
      passiveBonus.agi += appliedBonus.agi;
    }

    activePassives.push({
      itemId: catalog.id,
      itemInstanceId: instance.instanceId,
      itemName: catalog.name,
      passiveId: p.id,
      passiveName: p.name,
      conditionText: p.conditionText,
      effectText: p.effectText,
      isActive,
      statusReason,
      appliedBonus,
    });
  }

  const effStr = base.str + equipmentBonus.str + passiveBonus.str;
  const effVit = base.vit + equipmentBonus.vit + passiveBonus.vit;
  const effEnd = base.end + equipmentBonus.end + passiveBonus.end;
  const effAgi = base.agi + equipmentBonus.agi + passiveBonus.agi;
  const effPower = effStr + effVit + effEnd + effAgi;
  const { rank, title } = resolveRankTier(effPower);

  return {
    hasProfile,
    base,
    equipmentBonus,
    passiveBonus,
    effective: {
      str: effStr,
      vit: effVit,
      end: effEnd,
      agi: effAgi,
      powerScore: effPower,
      rank,
      title,
    },
    activePassives,
    equippedCount,
  };
}
