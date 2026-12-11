import { describe, expect, it } from 'vitest';
import {
  addDaysToDateKey,
  classifySessionDate,
  formatDateKeyInTimeZone,
  formatDisplayDate,
  isValidDateKey,
} from '../dateUtils';
import { SAMPLE_PROFILE_A, SAMPLE_PROFILE_B } from '../constants';
import { validateProfileDraft } from '../validation';
import {
  calculateLevelProgress,
  getTodayActiveQuests,
  sessionToDraft,
  validateSessionDraft,
} from '../workoutEngine';
import {
  completeQuestInStorage,
  createSessionInStorage,
  loadPhase2State,
  PHASE2_STORAGE_KEY,
  rescheduleSessionInStorage,
  updateSessionInStorage,
} from '../../storage/phase2Storage';
import {
  createHunterRecord,
  loadHunterRecord,
  saveHunterRecord,
  STORAGE_KEY as PHASE1_STORAGE_KEY,
  type StorageLike,
} from '../../storage/profileStorage';

class MemoryStorage implements StorageLike {
  private readonly store = new Map<string, string>();
  public failWrites = false;
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.failWrites) {
      throw new Error('QuotaExceededError');
    }
    this.store.set(key, value);
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
}

describe('Phase 2 — Schedule CRUD, Identity & Validation (AC-Web2.1)', () => {
  it('creates, edits, and reschedules a session while preserving session id and removing old date', () => {
    const storage = new MemoryStorage();
    const created = createSessionInStorage(
      {
        title: 'Buổi Đẩy Ngực & Core',
        scheduledDate: '2026-12-11',
        exercises: [
          { id: 'ex-1', name: 'Hít đất chuẩn', targetValue: '30', unit: 'reps' },
          { id: 'ex-2', name: 'Plank giữ tư thế', targetValue: '60', unit: 'seconds' },
        ],
      },
      storage,
      '2026-12-11T01:00:00.000Z',
    );
    expect(created.status).toBe('ok');
    if (created.status !== 'ok') return;

    const originalId = created.session.id;

    // Edit title, exercises, AND reschedule to another date
    const updated = updateSessionInStorage(
      originalId,
      {
        title: 'Buổi Đẩy Ngực Nâng Cao',
        scheduledDate: '2026-12-12',
        exercises: [
          { id: 'ex-1', name: 'Hít đất nâng cao', targetValue: '40', unit: 'reps' },
          { id: 'ex-2', name: 'Plank', targetValue: '90', unit: 'seconds' },
        ],
      },
      storage,
      '2026-12-11T02:00:00.000Z',
    );
    expect(updated.status).toBe('ok');
    if (updated.status !== 'ok') return;

    expect(updated.session.id).toBe(originalId);

    // Reload from storage and verify only updated session exists on new date
    const reloaded = loadPhase2State(storage);
    expect(reloaded.sessions).toHaveLength(1);
    expect(reloaded.sessions[0].id).toBe(originalId);
    expect(reloaded.sessions[0].title).toBe('Buổi Đẩy Ngực Nâng Cao');
    expect(reloaded.sessions[0].scheduledDate).toBe('2026-12-12');
    expect(reloaded.sessions[0].exercises[0].targetValue).toBe(40);
    expect(reloaded.sessions.filter((s) => s.scheduledDate === '2026-12-11')).toHaveLength(0);
  });

  it('rejects missing title, invalid date, empty exercises, zero/negative/non-integer targets', () => {
    const emptyResult = validateSessionDraft({
      title: ' ',
      scheduledDate: '2026-02-30',
      exercises: [],
    });
    expect(emptyResult.isValid).toBe(false);
    expect(emptyResult.errors.title).toBeTruthy();
    expect(emptyResult.errors.scheduledDate).toBeTruthy();
    expect(emptyResult.errors.exercises).toBeTruthy();

    const invalidTarget = validateSessionDraft({
      title: 'Buổi Chân',
      scheduledDate: '2026-12-11',
      exercises: [
        { id: 'e1', name: 'Squat', targetValue: '0', unit: 'reps' },
        { id: 'e2', name: 'Plank', targetValue: '45.5', unit: 'seconds' },
        { id: 'e3', name: 'Chạy bộ', targetValue: '-2', unit: 'km' },
        { id: 'e4', name: 'Chạy bộ siêu nhỏ', targetValue: '0.001', unit: 'km' },
      ],
    });
    expect(invalidTarget.isValid).toBe(false);
    expect(invalidTarget.errors.exerciseRows?.e1?.targetValue).toContain('lớn hơn 0');
    expect(invalidTarget.errors.exerciseRows?.e2?.targetValue).toContain('số nguyên');
    expect(invalidTarget.errors.exerciseRows?.e3?.targetValue).toContain('lớn hơn 0');
    expect(invalidTarget.errors.exerciseRows?.e4?.targetValue).toContain('0.01');
  });

  it('locks completed sessions against edits and rescheduling', () => {
    const storage = new MemoryStorage();
    const created = createSessionInStorage(
      {
        title: 'Quest Hôm Nay',
        scheduledDate: '2026-12-11',
        exercises: [{ id: 'ex-1', name: 'Hít đất', targetValue: '30', unit: 'reps' }],
      },
      storage,
    );
    expect(created.status).toBe('ok');
    if (created.status !== 'ok') return;

    const completed = completeQuestInStorage(
      created.session.id,
      { 'ex-1': '30' },
      '2026-12-11',
      storage,
    );
    expect(completed.status).toBe('completed');

    const editAttempt = updateSessionInStorage(
      created.session.id,
      sessionToDraft(created.session),
      storage,
    );
    expect(editAttempt.status).toBe('rejected');

    const rescheduleAttempt = rescheduleSessionInStorage(
      created.session.id,
      '2026-12-12',
      storage,
    );
    expect(rescheduleAttempt.status).toBe('rejected');

    const reloaded = loadPhase2State(storage);
    expect(reloaded.sessions[0].status).toBe('completed');
    expect(reloaded.sessions[0].scheduledDate).toBe('2026-12-11');
  });
});

describe('Phase 2 — Local Date Classification & UTC+7 00:30 Boundary (AC-Web2.2)', () => {
  it('resolves 00:30 UTC+7 as next local calendar day even when UTC is still previous day', () => {
    // 2026-12-10T17:30:00.000Z === 2026-12-11 00:30:00 in Asia/Ho_Chi_Minh (UTC+7)
    const utcInstant = new Date('2026-12-10T17:30:00.000Z');
    const utcDateKey = utcInstant.toISOString().slice(0, 10);
    const localVnDateKey = formatDateKeyInTimeZone(utcInstant, 'Asia/Ho_Chi_Minh');

    expect(utcDateKey).toBe('2026-12-10');
    expect(localVnDateKey).toBe('2026-12-11');

    expect(classifySessionDate('2026-12-10', localVnDateKey)).toBe('past');
    expect(classifySessionDate('2026-12-11', localVnDateKey)).toBe('today');
    expect(classifySessionDate('2026-12-12', localVnDateKey)).toBe('upcoming');
    expect(isValidDateKey('2026-12-11')).toBe(true);
    expect(isValidDateKey('2026-02-29')).toBe(false);
    expect(addDaysToDateKey('2026-12-11', -1)).toBe('2026-12-10');
    expect(formatDisplayDate('2026-12-11')).toContain('11/12/2026');
  });

  it('blocks quest completion for future/past sessions and allows rescheduling overdue session to today once', () => {
    const storage = new MemoryStorage();
    const todayKey = '2026-12-11';

    const overdue = createSessionInStorage(
      {
        title: 'Buổi Quá Hạn',
        scheduledDate: '2026-12-10',
        exercises: [{ id: 'ex-o', name: 'Squat', targetValue: '30', unit: 'reps' }],
      },
      storage,
    );
    const future = createSessionInStorage(
      {
        title: 'Buổi Tương Lai',
        scheduledDate: '2026-12-12',
        exercises: [{ id: 'ex-f', name: 'Chạy bộ', targetValue: '3', unit: 'km' }],
      },
      storage,
    );
    expect(overdue.status).toBe('ok');
    expect(future.status).toBe('ok');
    if (overdue.status !== 'ok' || future.status !== 'ok') return;

    // Neither overdue nor future can be completed before rescheduling to today
    expect(
      completeQuestInStorage(overdue.session.id, { 'ex-o': '30' }, todayKey, storage).status,
    ).toBe('rejected');
    expect(
      completeQuestInStorage(future.session.id, { 'ex-f': '3' }, todayKey, storage).status,
    ).toBe('rejected');

    // Reschedule overdue session to today
    const moved = rescheduleSessionInStorage(overdue.session.id, todayKey, storage);
    expect(moved.status).toBe('ok');
    if (moved.status !== 'ok') return;
    expect(moved.session.id).toBe(overdue.session.id);

    const activeToday = getTodayActiveQuests(loadPhase2State(storage).sessions, todayKey);
    expect(activeToday).toHaveLength(1);
    expect(activeToday[0].id).toBe(overdue.session.id);
  });
});

describe('Phase 2 — Quest XP Calculation & Single-Award Idempotency (AC-Web2.3)', () => {
  it('awards exact deterministic XP for full-target and partial-target quests', () => {
    const storage = new MemoryStorage();
    const todayKey = '2026-12-11';

    // Sample 1: Full completion -> 50 + 30 + 30 + 20 = 130 XP
    const s1 = createSessionInStorage(
      {
        title: 'Quest Đầy Đủ',
        scheduledDate: todayKey,
        exercises: [
          { id: 'e1', name: 'Hít đất', targetValue: '30', unit: 'reps' },
          { id: 'e2', name: 'Plank', targetValue: '60', unit: 'seconds' },
        ],
      },
      storage,
    );
    expect(s1.status).toBe('ok');
    if (s1.status !== 'ok') return;

    const r1 = completeQuestInStorage(
      s1.session.id,
      { e1: '30', e2: '75' },
      todayKey,
      storage,
    );
    expect(r1.status).toBe('completed');
    expect(r1.awardedXp).toBe(130);
    expect(r1.state.totalXp).toBe(130);

    // Sample 2: Partial completion -> 50 + 15 (20/30 = 67%) + 30 (2/2 = 100%) + 0 bonus = 95 XP
    const s2 = createSessionInStorage(
      {
        title: 'Quest Bán Phần',
        scheduledDate: todayKey,
        exercises: [
          { id: 'e3', name: 'Hít đất', targetValue: '30', unit: 'reps' },
          { id: 'e4', name: 'Chạy bộ', targetValue: '2', unit: 'km' },
        ],
      },
      storage,
    );
    expect(s2.status).toBe('ok');
    if (s2.status !== 'ok') return;

    const r2 = completeQuestInStorage(
      s2.session.id,
      { e3: '20', e4: '2' },
      todayKey,
      storage,
    );
    expect(r2.status).toBe('completed');
    expect(r2.awardedXp).toBe(95);
    expect(r2.state.totalXp).toBe(225);

    const levelInfo = calculateLevelProgress(r2.state.totalXp);
    expect(levelInfo.level).toBe(2);
    expect(levelInfo.xpInLevel).toBe(25);
  });

  it('blocks missing or invalid quest results', () => {
    const storage = new MemoryStorage();
    const todayKey = '2026-12-11';
    const created = createSessionInStorage(
      {
        title: 'Quest Kiểm Tra Lỗi',
        scheduledDate: todayKey,
        exercises: [
          { id: 'e1', name: 'Hít đất', targetValue: '20', unit: 'reps' },
          { id: 'e2', name: 'Chạy bộ', targetValue: '2', unit: 'km' },
        ],
      },
      storage,
    );
    expect(created.status).toBe('ok');
    if (created.status !== 'ok') return;

    const missing = completeQuestInStorage(
      created.session.id,
      { e1: '', e2: '2' },
      todayKey,
      storage,
    );
    expect(missing.status).toBe('rejected');

    const negative = completeQuestInStorage(
      created.session.id,
      { e1: '-10', e2: '0' },
      todayKey,
      storage,
    );
    expect(negative.status).toBe('rejected');

    expect(loadPhase2State(storage).totalXp).toBe(0);
    expect(loadPhase2State(storage).xpLedger).toHaveLength(0);
  });

  it('guarantees single XP award across repeated submits, reloads, and stale-tab submits', () => {
    const sharedStorage = new MemoryStorage();
    const todayKey = '2026-12-11';

    const created = createSessionInStorage(
      {
        title: 'Quest Chống Trùng Thưởng',
        scheduledDate: todayKey,
        exercises: [{ id: 'e1', name: 'Hít đất', targetValue: '30', unit: 'reps' }],
      },
      sharedStorage,
    );
    expect(created.status).toBe('ok');
    if (created.status !== 'ok') return;

    // Both Tab A and Tab B loaded the same initial state before completion
    const tabBStaleSnapshot = loadPhase2State(sharedStorage);
    expect(tabBStaleSnapshot.sessions[0].status).toBe('planned');

    // Tab A completes the quest (50 base + 30 exercise + 20 full bonus = 100 XP)
    const tabAFirst = completeQuestInStorage(
      created.session.id,
      { e1: '30' },
      todayKey,
      sharedStorage,
    );
    expect(tabAFirst.status).toBe('completed');
    expect(tabAFirst.awardedXp).toBe(100);

    // Rapid duplicate click in Tab A
    const tabADuplicate = completeQuestInStorage(
      created.session.id,
      { e1: '30' },
      todayKey,
      sharedStorage,
    );
    expect(tabADuplicate.status).toBe('already_completed');
    expect(tabADuplicate.awardedXp).toBe(0);

    // Stale Tab B attempts to submit different actual result against same sessionId
    const tabBStaleSubmit = completeQuestInStorage(
      tabBStaleSnapshot.sessions[0].id,
      { e1: '50' },
      todayKey,
      sharedStorage,
    );
    expect(tabBStaleSubmit.status).toBe('already_completed');
    expect(tabBStaleSubmit.awardedXp).toBe(0);

    // Reload and verify single ledger entry, single completion, and original recorded result preserved
    const finalState = loadPhase2State(sharedStorage);
    expect(finalState.totalXp).toBe(100);
    expect(finalState.xpLedger).toHaveLength(1);
    expect(finalState.sessions[0].completion?.results[0].actualValue).toBe(30);
  });
});

describe('Phase 2 — Phase 1 Regression & Storage Isolation (AC-Reg)', () => {
  it('preserves workout_leveling_phase1_v1 across Phase 2 quests and preserves Phase 2 across Phase 1 edits', () => {
    const storage = new MemoryStorage();
    const todayKey = '2026-12-11';

    // Seed Phase 1 profile (Sample A)
    const parsedA = validateProfileDraft(SAMPLE_PROFILE_A);
    expect(parsedA.isValid).toBe(true);
    const recordA = createHunterRecord(
      parsedA.parsed!.profile,
      parsedA.parsed!.assessment,
      '2026-12-10T18:00:00.000Z',
    );
    saveHunterRecord(recordA, storage);
    const rawPhase1Before = storage.getItem(PHASE1_STORAGE_KEY);

    // Create and complete Phase 2 quest
    const created = createSessionInStorage(
      {
        title: 'Quest Hồi Quy',
        scheduledDate: todayKey,
        exercises: [{ id: 'e1', name: 'Squat', targetValue: '30', unit: 'reps' }],
      },
      storage,
    );
    expect(created.status).toBe('ok');
    if (created.status !== 'ok') return;

    const done = completeQuestInStorage(created.session.id, { e1: '30' }, todayKey, storage);
    expect(done.status).toBe('completed');
    expect(done.awardedXp).toBe(100);

    // Phase 1 key is byte-for-byte untouched
    expect(storage.getItem(PHASE1_STORAGE_KEY)).toBe(rawPhase1Before);
    expect(loadHunterRecord(storage)).toEqual(recordA);

    // Now edit Phase 1 profile to Sample B
    const parsedB = validateProfileDraft(SAMPLE_PROFILE_B);
    expect(parsedB.isValid).toBe(true);
    const recordB = createHunterRecord(
      parsedB.parsed!.profile,
      parsedB.parsed!.assessment,
      '2026-12-11T05:00:00.000Z',
    );
    saveHunterRecord(recordB, storage);

    // Phase 1 updated cleanly AND Phase 2 schedule/XP remain intact
    expect(loadHunterRecord(storage)?.stats.powerScore).toBe(214);
    expect(storage.getItem(PHASE2_STORAGE_KEY)).toBeTruthy();
    const phase2After = loadPhase2State(storage);
    expect(phase2After.totalXp).toBe(100);
    expect(phase2After.sessions).toHaveLength(1);
    expect(phase2After.sessions[0].status).toBe('completed');
  });
});

describe('Phase 2 — Storage Failure Handling (S3) & Fresh Midnight Reschedule (S2)', () => {
  it('rejects create/update/reschedule/complete and preserves previous snapshot when storage.setItem throws', () => {
    const storage = new MemoryStorage();
    const todayKey = '2026-12-11';

    // Seed one valid session first
    const seeded = createSessionInStorage(
      {
        title: 'Buổi Gốc',
        scheduledDate: todayKey,
        exercises: [{ id: 'e1', name: 'Hít đất', targetValue: '30', unit: 'reps' }],
      },
      storage,
    );
    expect(seeded.status).toBe('ok');
    if (seeded.status !== 'ok') return;

    const snapshotBeforeFailure = loadPhase2State(storage);

    // Simulate storage write failure (QuotaExceededError)
    storage.failWrites = true;

    const failedCreate = createSessionInStorage(
      {
        title: 'Buổi Lỗi Lưu',
        scheduledDate: todayKey,
        exercises: [{ id: 'e2', name: 'Squat', targetValue: '20', unit: 'reps' }],
      },
      storage,
    );
    expect(failedCreate.status).toBe('rejected');
    expect(failedCreate.state).toEqual(snapshotBeforeFailure);

    const failedUpdate = updateSessionInStorage(
      seeded.session.id,
      {
        title: 'Buổi Đổi Tên Lỗi',
        scheduledDate: '2026-12-12',
        exercises: [{ id: 'e1', name: 'Hít đất', targetValue: '40', unit: 'reps' }],
      },
      storage,
    );
    expect(failedUpdate.status).toBe('rejected');
    expect(failedUpdate.state).toEqual(snapshotBeforeFailure);

    const failedReschedule = rescheduleSessionInStorage(
      seeded.session.id,
      '2026-12-12',
      storage,
    );
    expect(failedReschedule.status).toBe('rejected');
    expect(failedReschedule.state).toEqual(snapshotBeforeFailure);

    const failedComplete = completeQuestInStorage(
      seeded.session.id,
      { e1: '30' },
      todayKey,
      storage,
    );
    expect(failedComplete.status).toBe('rejected');
    expect(failedComplete.awardedXp).toBe(0);
    expect(failedComplete.state).toEqual(snapshotBeforeFailure);
    expect(loadPhase2State(storage)).toEqual(snapshotBeforeFailure);

    // Once storage recovers, retrying complete succeeds and awards XP cleanly
    storage.failWrites = false;
    const retryComplete = completeQuestInStorage(
      seeded.session.id,
      { e1: '30' },
      todayKey,
      storage,
    );
    expect(retryComplete.status).toBe('completed');
    expect(retryComplete.awardedXp).toBe(100);
    expect(loadPhase2State(storage).totalXp).toBe(100);
  });

  it('reschedules overdue session to fresh local date right after midnight rollover (UTC+7)', () => {
    const storage = new MemoryStorage();
    // Session created on 2026-12-10
    const created = createSessionInStorage(
      {
        title: 'Buổi Quá Nửa Đêm',
        scheduledDate: '2026-12-10',
        exercises: [{ id: 'e1', name: 'Plank', targetValue: '60', unit: 'seconds' }],
      },
      storage,
    );
    expect(created.status).toBe('ok');
    if (created.status !== 'ok') return;

    // Fresh local date evaluated 5 seconds after midnight in Asia/Ho_Chi_Minh (UTC is still 2026-12-10 17:00:05Z)
    const afterMidnightInstant = new Date('2026-12-10T17:00:05.000Z');
    const freshTodayKey = formatDateKeyInTimeZone(afterMidnightInstant, 'Asia/Ho_Chi_Minh');
    expect(freshTodayKey).toBe('2026-12-11');

    const moved = rescheduleSessionInStorage(created.session.id, freshTodayKey, storage);
    expect(moved.status).toBe('ok');
    if (moved.status !== 'ok') return;
    expect(moved.session.scheduledDate).toBe('2026-12-11');
    expect(getTodayActiveQuests(loadPhase2State(storage).sessions, freshTodayKey)).toHaveLength(1);
  });
});
