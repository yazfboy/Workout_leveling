import { describe, expect, it } from 'vitest';
import {
  calculateEffectiveStats,
  computeDeterministicRoll,
  getNextBossAttemptId,
} from '../phase3Engine';
import { calculateCharacterStats } from '../statsEngine';
import { createEmptyPhase2State, createSessionInState, completeQuestInState } from '../workoutEngine';
import {
  loadPhase2State,
  PHASE2_STORAGE_KEY,
  savePhase2State,
} from '../../storage/phase2Storage';
import {
  completeQuestAndEvaluateLootInStorage,
  equipItemInStorage,
  evaluateQuestLootInStorage,
  flushPendingQuestLootsInStorage,
  loadPhase3State,
  PHASE3_STORAGE_KEY,
  recordBossAttemptInStorage,
  setActiveRngSeedInStorage,
  unequipSlotInStorage,
} from '../../storage/phase3Storage';
import {
  createHunterRecord,
  loadHunterRecord,
  saveHunterRecord,
  STORAGE_KEY as PHASE1_STORAGE_KEY,
  type StorageLike,
} from '../../storage/profileStorage';

function createMemoryStorage(initial?: Record<string, string>): StorageLike {
  const store = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

function createFailingWriteStorage(initial?: Record<string, string>): StorageLike {
  const store = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: () => {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError');
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

describe('Phase 3: Boss Challenges, Deterministic Loot & Equipment Engine', () => {
  it('AC3.1: rejects missing, zero, negative, wrong integer/decimal type, and 0.001 rounding-to-zero boss inputs', () => {
    const storage = createMemoryStorage();

    expect(recordBossAttemptInStorage('boss_iron_warden', 'att_1', '', storage).status).toBe('rejected');
    expect(recordBossAttemptInStorage('boss_iron_warden', 'att_1', '0', storage).status).toBe('rejected');
    expect(recordBossAttemptInStorage('boss_iron_warden', 'att_1', '-10', storage).status).toBe('rejected');
    // reps requires integer
    expect(recordBossAttemptInStorage('boss_iron_warden', 'att_1', '40.5', storage).status).toBe('rejected');
    // seconds requires integer
    expect(recordBossAttemptInStorage('boss_sandstorm_sentinel', 'att_2', '90.2', storage).status).toBe('rejected');
    // km rounds to 0 for 0.001
    const tinyKm = recordBossAttemptInStorage('boss_shadow_zephyr', 'att_3', '0.001', storage);
    expect(tinyKm.status).toBe('rejected');
    if (tinyKm.status === 'rejected') {
      expect(tinyKm.fieldError).toContain('0.01');
    }

    expect(loadPhase3State(storage).bossHistory).toHaveLength(0);
  });

  it('AC3.1 & AC3.2: defeat does not grant loot; victory grants loot once per attemptId; duplicate/stale attemptId is rejected', () => {
    const storage = createMemoryStorage();
    setActiveRngSeedInStorage('QA_DROP_2', storage);

    // 1. Defeat (39 < 40 reps)
    const defeat = recordBossAttemptInStorage(
      'boss_iron_warden',
      'att_boss_iron_warden_1',
      '39',
      storage,
      '2026-12-11T04:00:00.000Z',
    );
    expect(defeat.status).toBe('recorded');
    if (defeat.status === 'recorded') {
      expect(defeat.attempt.outcome).toBe('defeat');
      expect(defeat.attempt.lootEvaluated).toBe(false);
      expect(defeat.droppedItem).toBeUndefined();
    }
    expect(loadPhase3State(storage).inventory).toHaveLength(0);
    expect(loadPhase3State(storage).lootLedger).toHaveLength(0);

    // 2. Retry with next attemptId and win (45 >= 40 reps)
    const nextAttemptId = getNextBossAttemptId(loadPhase3State(storage).bossHistory, 'boss_iron_warden');
    expect(nextAttemptId).toBe('att_boss_iron_warden_2');

    const victory = recordBossAttemptInStorage(
      'boss_iron_warden',
      nextAttemptId,
      '45',
      storage,
      '2026-12-11T04:05:00.000Z',
    );
    expect(victory.status).toBe('recorded');
    if (victory.status === 'recorded') {
      expect(victory.attempt.outcome).toBe('victory');
      expect(victory.attempt.lootEvaluated).toBe(true);
      expect(victory.droppedItem).toBeDefined();
      expect(victory.droppedItem?.itemId).toBe('item_twin_blades');
    }

    // 3. Duplicate / stale tab submit with the same attemptId does not create duplicate record or double loot
    const duplicate = recordBossAttemptInStorage(
      'boss_iron_warden',
      nextAttemptId,
      '50',
      storage,
      '2026-12-11T04:06:00.000Z',
    );
    expect(duplicate.status).toBe('already_recorded');

    const persisted = loadPhase3State(storage);
    expect(persisted.bossHistory).toHaveLength(2);
    expect(persisted.inventory).toHaveLength(1);
    expect(persisted.lootLedger).toHaveLength(1);
  });

  it('AC3.2: deterministic QA seeds reliably produce both drop (QA_DROP_2) and no-drop (QA_NO_DROP_31) for Boss & Quest', () => {
    const dropBossRoll = computeDeterministicRoll('QA_DROP_2', 'boss:0');
    const dropQuestRoll = computeDeterministicRoll('QA_DROP_2', 'quest:0');
    expect(dropBossRoll.dropRoll).toBe(0.1518);
    expect(dropQuestRoll.dropRoll).toBe(0.2295);

    const missBossRoll = computeDeterministicRoll('QA_NO_DROP_31', 'boss:0');
    const missQuestRoll = computeDeterministicRoll('QA_NO_DROP_31', 'quest:0');
    expect(missBossRoll.dropRoll).toBe(0.8868);
    expect(missQuestRoll.dropRoll).toBe(0.9363);

    // No-drop verification on Boss victory
    const storageNoDrop = createMemoryStorage();
    setActiveRngSeedInStorage('QA_NO_DROP_31', storageNoDrop);
    const bossWinNoDrop = recordBossAttemptInStorage(
      'boss_shadow_zephyr',
      'att_boss_shadow_zephyr_1',
      '4.2',
      storageNoDrop,
    );
    expect(bossWinNoDrop.status).toBe('recorded');
    if (bossWinNoDrop.status === 'recorded') {
      expect(bossWinNoDrop.attempt.outcome).toBe('victory');
      expect(bossWinNoDrop.lootEntry?.dropped).toBe(false);
      expect(bossWinNoDrop.droppedItem).toBeUndefined();
    }
    expect(loadPhase3State(storageNoDrop).inventory).toHaveLength(0);

    // Quest loot drop + idempotency per quest:<sessionId>
    const storageQuest = createMemoryStorage();
    setActiveRngSeedInStorage('QA_DROP_2', storageQuest);
    const questLoot1 = evaluateQuestLootInStorage('sess_abc', 'Quest Đẩy', true, storageQuest);
    expect(questLoot1.status).toBe('evaluated');
    if (questLoot1.status === 'evaluated') {
      expect(questLoot1.lootEntry.sourceKey).toBe('quest:sess_abc');
      expect(questLoot1.lootEntry.dropped).toBe(true);
      expect(questLoot1.droppedItem?.itemId).toBe('item_titan_plate');
    }

    const questLootDup = evaluateQuestLootInStorage('sess_abc', 'Quest Đẩy', true, storageQuest);
    expect(questLootDup.status).toBe('already_evaluated');
    expect(loadPhase3State(storageQuest).inventory).toHaveLength(1);
    expect(loadPhase3State(storageQuest).lootLedger).toHaveLength(1);
  });

  it('AC3.3: equip, swap same slot, unequip, and arithmetic passives update effective stats without mutating Phase 1 base stats', () => {
    const storage = createMemoryStorage();
    const baseStats = calculateCharacterStats({
      pushupsReps: 40,
      squatsReps: 40,
      plankSeconds: 90,
      runDistanceKm: 5,
      runDurationMinutes: 30,
    });
    // Verify expected Phase 1 base stats:
    // STR = round(10 + 40*0.6 + 40*0.25) = 44
    // VIT = round(10 + 90*0.2 + 40*0.25) = 38
    // END = round(10 + 5*6) = 40
    // AGI = speed 10 km/h -> round(10 + 10*5) = 60
    expect(baseStats.str).toBe(44);
    expect(baseStats.vit).toBe(38);
    expect(baseStats.end).toBe(40);
    expect(baseStats.agi).toBe(60);
    expect(baseStats.powerScore).toBe(182);

    // Seed controlled items via custom deterministic rollProvider
    const grantItem = (attemptId: string, bossId: string, itemRoll: number) =>
      recordBossAttemptInStorage(
        bossId,
        attemptId,
        '99',
        storage,
        '2026-12-11T05:00:00.000Z',
        () => ({ dropRoll: 0.05, itemRoll, seedUsed: 'TEST' }),
      );

    // Kaelen pool: ['item_twin_blades', 'item_shadow_mesh', 'item_iron_greatsword']
    const r1 = grantItem('att_1', 'boss_iron_warden', 0.0); // item_twin_blades (weapon)
    const r2 = grantItem('att_2', 'boss_iron_warden', 0.4); // item_shadow_mesh (armor)
    const r3 = grantItem('att_3', 'boss_iron_warden', 0.8); // item_iron_greatsword (weapon)
    // Zephyra pool: ['item_pulse_ring', 'item_gale_amulet', 'item_iron_greatsword']
    const r4 = grantItem('att_4', 'boss_shadow_zephyr', 0.0); // item_pulse_ring (accessory)
    const r5 = grantItem('att_5', 'boss_shadow_zephyr', 0.4); // item_gale_amulet (accessory)

    const twinBladesId = r1.status === 'recorded' ? r1.droppedItem!.instanceId : '';
    const shadowMeshId = r2.status === 'recorded' ? r2.droppedItem!.instanceId : '';
    const greatswordId = r3.status === 'recorded' ? r3.droppedItem!.instanceId : '';
    const pulseRingId = r4.status === 'recorded' ? r4.droppedItem!.instanceId : '';
    const galeAmuletId = r5.status === 'recorded' ? r5.droppedItem!.instanceId : '';

    // 1. Equip Twin Blades alone -> passive pair_equipped_2plus is INACTIVE (1/2)
    equipItemInStorage(twinBladesId, storage);
    let breakdown = calculateEffectiveStats(baseStats, loadPhase3State(storage));
    expect(breakdown.equipmentBonus).toEqual({ str: 6, vit: 0, end: 0, agi: 3 });
    expect(breakdown.passiveBonus).toEqual({ str: 0, vit: 0, end: 0, agi: 0 });
    expect(breakdown.effective.str).toBe(50);
    expect(breakdown.effective.agi).toBe(63);
    expect(breakdown.activePassives[0].isActive).toBe(false);

    // 2. Equip Shadow Mesh -> now 2 items equipped -> Twin Blades passive ACTIVATES (+4 STR, +2 AGI)
    equipItemInStorage(shadowMeshId, storage);
    breakdown = calculateEffectiveStats(baseStats, loadPhase3State(storage));
    expect(breakdown.equipmentBonus).toEqual({ str: 6, vit: 5, end: 4, agi: 3 });
    expect(breakdown.passiveBonus).toEqual({ str: 4, vit: 0, end: 0, agi: 2 });
    expect(breakdown.effective.str).toBe(44 + 6 + 4);
    expect(breakdown.effective.vit).toBe(38 + 5);
    expect(breakdown.effective.end).toBe(40 + 4);
    expect(breakdown.effective.agi).toBe(60 + 3 + 2);
    expect(breakdown.activePassives[0].isActive).toBe(true);

    // 3. Equip Pulse Ring -> always_end_10pct adds round(40 * 0.1) = +4 END
    equipItemInStorage(pulseRingId, storage);
    breakdown = calculateEffectiveStats(baseStats, loadPhase3State(storage));
    expect(breakdown.passiveBonus.end).toBe(4);
    expect(breakdown.effective.end).toBe(40 + 4 + 5 + 4); // base 40 + armor 4 + ring 5 + passive 4 = 53

    // 4. Swap weapon to Iron Greatsword -> Twin Blades returns to inventory; base_str_30plus activates (+5 STR)
    equipItemInStorage(greatswordId, storage);
    const stateAfterSwap = loadPhase3State(storage);
    expect(stateAfterSwap.equipped.weapon).toBe(greatswordId);
    expect(stateAfterSwap.inventory.some((i) => i.instanceId === twinBladesId)).toBe(true);

    // 5. Swap accessory to Gale Amulet with all 3 slots filled -> full_set_3slots activates (+5 all stats)
    equipItemInStorage(galeAmuletId, storage);
    breakdown = calculateEffectiveStats(baseStats, loadPhase3State(storage));
    // Equip: Greatsword (+10 STR, +4 VIT) + Shadow Mesh (+5 VIT, +4 END) + Gale Amulet (+4 STR, +7 AGI)
    // = +14 STR, +9 VIT, +4 END, +7 AGI
    // Passives: Greatsword (+5 STR) + Gale Amulet (+5 all) = +10 STR, +5 VIT, +5 END, +5 AGI
    expect(breakdown.equipmentBonus).toEqual({ str: 14, vit: 9, end: 4, agi: 7 });
    expect(breakdown.passiveBonus).toEqual({ str: 10, vit: 5, end: 5, agi: 5 });
    expect(breakdown.effective.str).toBe(44 + 14 + 10);
    expect(breakdown.effective.powerScore).toBe(182 + 34 + 25);

    // 6. Unequip all slots -> effective returns exactly to baseStats
    unequipSlotInStorage('weapon', storage);
    unequipSlotInStorage('armor', storage);
    unequipSlotInStorage('accessory', storage);
    breakdown = calculateEffectiveStats(baseStats, loadPhase3State(storage));
    expect(breakdown.effective.powerScore).toBe(baseStats.powerScore);
    expect(breakdown.base.powerScore).toBe(182);
  });

  it('AC-Reg & Storage Rollback: isolates Phase 3 from Phase 1-2, never grants retroactive loot, and rolls back on QuotaExceededError', () => {
    const storage = createMemoryStorage();

    // Pre-existing Phase 1 profile
    const p1Record = createHunterRecord(
      {
        displayName: 'Sung Tester',
        goal: 'strength',
        muscleGroups: ['chest', 'core'],
        equipment: ['none'],
      },
      {
        pushupsReps: 30,
        squatsReps: 40,
        plankSeconds: 60,
        runDistanceKm: 3,
        runDurationMinutes: 20,
      },
    );
    saveHunterRecord(p1Record, storage);

    // Pre-existing Phase 2 completed session
    let p2State = createEmptyPhase2State();
    const created = createSessionInState(
      p2State,
      {
        title: 'Buổi Phase 2 cũ',
        scheduledDate: '2026-12-10',
        exercises: [{ id: 'ex1', name: 'Hít đất', targetValue: '20', unit: 'reps' }],
      },
      '2026-12-10T08:00:00.000Z',
      'sess_legacy_p2',
    );
    if (created.status === 'ok') {
      const done = completeQuestInState(created.state, 'sess_legacy_p2', { ex1: '20' }, '2026-12-10');
      if (done.status === 'completed') {
        p2State = done.state;
      }
    }
    savePhase2State(p2State, storage);

    // Loading Phase 3 must NOT touch Phase 1 or Phase 2 and must NOT grant retroactive loot
    const initialP3 = loadPhase3State(storage);
    expect(initialP3.inventory).toHaveLength(0);
    expect(initialP3.lootLedger).toHaveLength(0);

    // Perform Phase 3 mutation
    setActiveRngSeedInStorage('QA_DROP_2', storage);
    const bossWin = recordBossAttemptInStorage('boss_iron_warden', 'att_iso_1', '50', storage);
    expect(bossWin.status).toBe('recorded');
    expect(storage.getItem(PHASE3_STORAGE_KEY)).toBeTruthy();

    // Verify Phase 1 & Phase 2 keys remain completely untouched
    expect(loadHunterRecord(storage)?.stats.powerScore).toBe(p1Record.stats.powerScore);
    expect(loadPhase2State(storage).totalXp).toBe(p2State.totalXp);
    expect(storage.getItem(PHASE1_STORAGE_KEY)).toContain('Sung Tester');
    expect(storage.getItem(PHASE2_STORAGE_KEY)).toContain('sess_legacy_p2');

    // Verify QuotaExceededError rollback on Phase 3 writes
    const snapshotBeforeFail = storage.getItem(PHASE3_STORAGE_KEY)!;
    const failingStorage = createFailingWriteStorage({
      [PHASE3_STORAGE_KEY]: snapshotBeforeFail,
    });

    const failedBoss = recordBossAttemptInStorage(
      'boss_sandstorm_sentinel',
      'att_quota_fail',
      '120',
      failingStorage,
    );
    expect(failedBoss.status).toBe('rejected');
    expect(failedBoss.state.bossHistory).toHaveLength(1);
    expect(failedBoss.state.inventory).toHaveLength(1);

    const failedQuestLoot = evaluateQuestLootInStorage(
      'sess_quota_fail',
      'Quest Fail',
      true,
      failingStorage,
    );
    expect(failedQuestLoot.status).toBe('rejected');
    expect(failedQuestLoot.state.lootLedger).toHaveLength(1);
  });

  it('AC3.2 selective storage-write failure & recovery: preserves Phase 2 XP + atomic lootEligible marker, recovers quest loot exactly once on reload/retry even when ALL extra writes fail, never grants retroactive Phase 2 loot', () => {
    const primaryStore = new Map<string, string>();
    let failAllWritesAfterPhase2 = false;

    const selectivePrimaryStorage: StorageLike = {
      getItem: (key: string) => primaryStore.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (failAllWritesAfterPhase2 && key !== PHASE2_STORAGE_KEY) {
          throw new DOMException('QuotaExceededError', 'QuotaExceededError');
        }
        primaryStore.set(key, value);
      },
      removeItem: (key: string) => {
        primaryStore.delete(key);
      },
    };

    // 1. Seed a pre-existing completed Phase 2 session (NO lootEligible marker) AND a new planned session
    let p2State = createEmptyPhase2State();
    const legacyCreated = createSessionInState(
      p2State,
      {
        title: 'Buổi Phase 2 đã xong từ trước',
        scheduledDate: '2026-12-10',
        exercises: [{ id: 'ex_old', name: 'Hít đất', targetValue: '20', unit: 'reps' }],
      },
      '2026-12-10T08:00:00.000Z',
      'sess_legacy_p2',
    );
    if (legacyCreated.status === 'ok') {
      const legacyDone = completeQuestInState(
        legacyCreated.state,
        'sess_legacy_p2',
        { ex_old: '20' },
        '2026-12-10',
      );
      if (legacyDone.status === 'completed') {
        p2State = legacyDone.state;
      }
    }

    const newCreated = createSessionInState(
      p2State,
      {
        title: 'Quest mới Phase 3',
        scheduledDate: '2026-12-11',
        exercises: [{ id: 'ex_new', name: 'Hít đất', targetValue: '30', unit: 'reps' }],
      },
      '2026-12-11T08:00:00.000Z',
      'sess_new_p3',
    );
    if (newCreated.status === 'ok') {
      p2State = newCreated.state;
    }
    savePhase2State(p2State, selectivePrimaryStorage);
    setActiveRngSeedInStorage('QA_DROP_2', selectivePrimaryStorage);

    // 2. Turn on QuotaExceededError for EVERY key except PHASE2_STORAGE_KEY (worst-case selective failure)
    failAllWritesAfterPhase2 = true;
    const firstAttempt = completeQuestAndEvaluateLootInStorage(
      'sess_new_p3',
      { ex_new: '30' },
      '2026-12-11',
      selectivePrimaryStorage,
      '2026-12-11T09:00:00.000Z',
    );

    // Phase 2 XP, completion, and atomic lootEligible=true MUST succeed and persist
    expect(firstAttempt.questOutcome.status).toBe('completed');
    const persistedP2 = loadPhase2State(selectivePrimaryStorage);
    expect(persistedP2.xpLedger).toHaveLength(2);
    expect(persistedP2.sessions.find((s) => s.id === 'sess_new_p3')?.completion?.lootEligible).toBe(true);
    expect(persistedP2.sessions.find((s) => s.id === 'sess_legacy_p2')?.completion?.lootEligible).toBeUndefined();

    // Phase 3 loot write MUST fail cleanly with rollback (no fake item)
    expect(firstAttempt.lootOutcome?.status).toBe('rejected');
    expect(loadPhase3State(selectivePrimaryStorage).inventory).toHaveLength(0);
    expect(loadPhase3State(selectivePrimaryStorage).lootLedger).toHaveLength(0);
    // Pending list contains ONLY sess_new_p3 (never sess_legacy_p2)
    expect(firstAttempt.pendingQuestLoots.map((p) => p.sessionId)).toEqual(['sess_new_p3']);

    // 3. Retry while storage is still failing -> remains pending, still no fake loot
    const retryWhileFailing = flushPendingQuestLootsInStorage(selectivePrimaryStorage);
    expect(retryWhileFailing.hadStorageError).toBe(true);
    expect(retryWhileFailing.remainingPending).toHaveLength(1);
    expect(loadPhase3State(selectivePrimaryStorage).inventory).toHaveLength(0);

    // 4. Storage recovers (simulating full page reload / browser restart once quota is available)
    failAllWritesAfterPhase2 = false;
    const recovered = flushPendingQuestLootsInStorage(selectivePrimaryStorage);
    expect(recovered.hadStorageError).toBe(false);
    expect(recovered.remainingPending).toHaveLength(0);
    expect(recovered.evaluatedOutcomes).toHaveLength(1);
    expect(recovered.evaluatedOutcomes[0].status).toBe('evaluated');

    const finalP3 = loadPhase3State(selectivePrimaryStorage);
    expect(finalP3.inventory).toHaveLength(1);
    expect(finalP3.inventory[0].itemId).toBe('item_titan_plate');
    expect(finalP3.lootLedger).toHaveLength(1);
    expect(finalP3.lootLedger[0].sourceKey).toBe('quest:sess_new_p3');
    // Legacy Phase 2 session was NEVER retroactively granted loot
    expect(finalP3.lootLedger.some((e) => e.sourceKey === 'quest:sess_legacy_p2')).toBe(false);

    // 5. Subsequent reload / retry does NOT double-grant loot
    const duplicateFlush = flushPendingQuestLootsInStorage(selectivePrimaryStorage);
    expect(duplicateFlush.remainingPending).toHaveLength(0);
    expect(duplicateFlush.evaluatedOutcomes).toHaveLength(0);
    expect(loadPhase3State(selectivePrimaryStorage).inventory).toHaveLength(1);
    expect(loadPhase3State(selectivePrimaryStorage).lootLedger).toHaveLength(1);
  });

  it('sanitizes tampered prototype-key values like toString/constructor from persisted Phase 3 storage', () => {
    const tamperedStorage = createMemoryStorage({
      [PHASE3_STORAGE_KEY]: JSON.stringify({
        version: 1,
        bossHistory: [
          {
            attemptId: 'att_bad',
            bossId: 'toString',
            bossName: 'Fake',
            exerciseName: 'Fake',
            targetValue: 10,
            actualValue: 10,
            unit: 'reps',
            outcome: 'victory',
            attemptedAt: '2026-12-11T00:00:00.000Z',
            lootEvaluated: false,
          },
        ],
        inventory: [
          {
            instanceId: 'inst_bad',
            itemId: 'constructor',
            acquiredAt: '2026-12-11T00:00:00.000Z',
            sourceKey: 'boss:att_bad',
            sourceLabel: 'Fake',
          },
        ],
        equipped: { weapon: 'inst_bad', armor: null, accessory: null },
        lootLedger: [],
        activeRngSeed: '',
      }),
    });

    const sanitized = loadPhase3State(tamperedStorage);
    expect(sanitized.bossHistory).toHaveLength(0);
    expect(sanitized.inventory).toHaveLength(0);
    expect(sanitized.equipped).toEqual({ weapon: null, armor: null, accessory: null });
  });
});
