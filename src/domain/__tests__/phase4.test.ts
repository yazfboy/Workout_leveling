import { describe, expect, it } from 'vitest';
import {
  buildSanitizedSuggestionContext,
  buildWebReferenceSuggestionDraft,
  isSafeHttpsUrl,
  sanitizeWebReferences,
  validateSuggestionDraftSessions,
} from '../phase4Engine';
import type { SuggestionSessionDraft } from '../phase4Types';
import type { HunterProfile } from '../types';
import { getTodayActiveQuests } from '../workoutEngine';
import { fetchWebReferenceSuggestions } from '../../services/webSuggestionService';
import {
  createSessionInStorage,
  loadPhase2State,
  PHASE2_STORAGE_KEY,
} from '../../storage/phase2Storage';
import {
  importSuggestionDraftInStorage,
  isDraftAlreadyImported,
  loadPhase4State,
  PHASE4_STORAGE_KEY,
} from '../../storage/phase4Storage';
import {
  createHunterRecord,
  loadHunterRecord,
  saveHunterRecord,
  type StorageLike,
} from '../../storage/profileStorage';

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  public failOnKey: string | null = null;

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.failOnKey === key) {
      const err = new Error('QuotaExceededError');
      err.name = 'QuotaExceededError';
      throw err;
    }
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }
}

describe('Phase 4 — Domain Engine, Citations, Privacy & Atomic Storage', () => {
  it('AC4.1: strips all PII (displayName, assessment, stats) when building suggestion context', () => {
    const profile: HunterProfile = {
      displayName: 'Sung Jin-Woo Secret',
      goal: 'strength',
      muscleGroups: ['chest', 'core'],
      equipment: ['none'],
    };

    const context = buildSanitizedSuggestionContext(profile, { sessionDurationMinutes: 35 }, '2026-12-11');
    const serialized = JSON.stringify(context);

    expect(serialized).not.toContain('Sung Jin-Woo');
    expect(serialized).not.toContain('displayName');
    expect(serialized).not.toContain('assessment');
    expect(context).toEqual({
      goal: 'strength',
      muscleGroups: ['chest', 'core'],
      equipment: ['none'],
      sessionDurationMinutes: 35,
      sessionsPerWeek: 3,
      startDate: '2026-12-11',
    });
  });

  it('AC4.1: generates distinct workout drafts for two different input profiles', () => {
    const ctxA = buildSanitizedSuggestionContext(
      {
        displayName: 'Hunter A',
        goal: 'strength',
        muscleGroups: ['chest', 'core'],
        equipment: ['none'],
      },
      { sessionDurationMinutes: 25, sessionsPerWeek: 2, startDate: '2026-12-11' },
      '2026-12-11',
    );

    const ctxB = buildSanitizedSuggestionContext(
      {
        displayName: 'Hunter B',
        goal: 'endurance',
        muscleGroups: ['legs', 'back'],
        equipment: ['dumbbells', 'pullup_bar'],
      },
      { sessionDurationMinutes: 60, sessionsPerWeek: 3, startDate: '2026-12-11' },
      '2026-12-11',
    );

    const refs = sanitizeWebReferences([
      {
        title: 'Strength training',
        url: 'https://en.wikipedia.org/wiki/Strength_training',
        snippet: 'Resistance exercise overview',
      },
    ]);

    const draftA = buildWebReferenceSuggestionDraft(ctxA, refs, 'Wikimedia API');
    const draftB = buildWebReferenceSuggestionDraft(ctxB, refs, 'Wikimedia API');

    expect(draftA.sessions).toHaveLength(2);
    expect(draftB.sessions).toHaveLength(3);
    expect(draftA.sessions[0].title).not.toBe(draftB.sessions[0].title);
    expect(draftA.sessions[0].exercises.map((e) => e.name)).not.toEqual(
      draftB.sessions[0].exercises.map((e) => e.name),
    );
    expect(validateSuggestionDraftSessions(draftA.sessions).isValid).toBe(true);
    expect(validateSuggestionDraftSessions(draftB.sessions).isValid).toBe(true);
  });

  it('AC4.1: schedules 5 and 7 sessions/week on distinct dates within 7 days across month/year boundaries while allowing manual date edits outside window', () => {
    const refs = sanitizeWebReferences([
      {
        title: 'Strength training',
        url: 'https://en.wikipedia.org/wiki/Strength_training',
        snippet: 'Resistance exercise overview',
      },
    ]);

    // 5 sessions starting 2026-01-29 (crosses Jan -> Feb)
    const ctx5 = buildSanitizedSuggestionContext(
      null,
      {
        goal: 'hypertrophy',
        muscleGroups: ['chest', 'back', 'legs'],
        equipment: ['dumbbells'],
        sessionDurationMinutes: 45,
        sessionsPerWeek: 5,
        startDate: '2026-01-29',
      },
      '2026-01-29',
    );
    const draft5 = buildWebReferenceSuggestionDraft(ctx5, refs, 'Wikimedia API');
    const dates5 = draft5.sessions.map((s) => s.scheduledDate);
    expect(dates5).toHaveLength(5);
    expect(new Set(dates5).size).toBe(5);
    expect(dates5.every((d) => d >= '2026-01-29' && d <= '2026-02-04')).toBe(true);
    expect(dates5).toEqual([
      '2026-01-29',
      '2026-01-30',
      '2026-01-31',
      '2026-02-02',
      '2026-02-03',
    ]);
    expect(validateSuggestionDraftSessions(draft5.sessions).isValid).toBe(true);

    // 7 sessions starting 2026-12-28 (crosses Dec 2026 -> Jan 2027)
    const ctx7 = buildSanitizedSuggestionContext(
      null,
      {
        goal: 'hybrid',
        muscleGroups: ['full_body'],
        equipment: ['none'],
        sessionDurationMinutes: 35,
        sessionsPerWeek: 7,
        startDate: '2026-12-28',
      },
      '2026-12-28',
    );
    const draft7 = buildWebReferenceSuggestionDraft(ctx7, refs, 'Wikimedia API');
    const dates7 = draft7.sessions.map((s) => s.scheduledDate);
    expect(dates7).toHaveLength(7);
    expect(new Set(dates7).size).toBe(7);
    expect(dates7).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);

    // Users can still manually edit any draft session date outside the 7-day window and save cleanly
    const editedSessions = draft7.sessions.map((s, idx) =>
      idx === 0 ? { ...s, scheduledDate: '2027-02-15' } : s,
    );
    expect(validateSuggestionDraftSessions(editedSessions).isValid).toBe(true);
    const storage = new MemoryStorage();
    const saveOutcome = importSuggestionDraftInStorage(
      'draft_manual_out_of_window',
      'web_reference',
      editedSessions,
      storage,
    );
    expect(saveOutcome.status).toBe('imported');
    expect(loadPhase2State(storage).sessions[0].scheduledDate).toBe('2027-02-15');
  });

  it('AC4.1: strictly validates https:// URLs and blocks javascript:, http://, data:, and malformed links', () => {
    expect(isSafeHttpsUrl('https://vi.wikipedia.org/wiki/H%C3%ADt_%C4%91%E1%BA%A5t')).toBe(true);
    expect(isSafeHttpsUrl('http://vi.wikipedia.org/wiki/Push-up')).toBe(false);
    expect(isSafeHttpsUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpsUrl('data:text/html,<h1>x</h1>')).toBe(false);
    expect(isSafeHttpsUrl('/relative/path')).toBe(false);

    const sanitized = sanitizeWebReferences([
      { title: 'Bad JS', url: 'javascript:alert(1)', snippet: 'xss' },
      { title: 'Bad HTTP', url: 'http://example.com/a', snippet: 'insecure' },
      { title: 'Good Wiki', url: 'https://vi.wikipedia.org/wiki/Plank', snippet: '<b>Core</b> hold' },
      { title: 'Good Wiki Dup', url: 'https://vi.wikipedia.org/wiki/Plank', snippet: 'dup' },
    ]);

    expect(sanitized).toHaveLength(1);
    expect(sanitized[0].url).toBe('https://vi.wikipedia.org/wiki/Plank');
    expect(sanitized[0].snippet).toBe('Core hold');
    expect(sanitized[0].sourceDomain).toBe('vi.wikipedia.org');
  });

  it('AC4.1 & AC4.4: web reference fetch sends zero PII, returns real https:// citations, and handles network/error failures cleanly', async () => {
    const requestedUrls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const urlStr = String(input);
      requestedUrls.push(urlStr);
      return new Response(
        JSON.stringify({
          query: {
            search: [
              {
                title: 'Hít đất',
                pageid: 12345,
                snippet: '<span class="searchmatch">Hít đất</span> là bài tập thể lực.',
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const ctx = buildSanitizedSuggestionContext(
      {
        displayName: 'PrivateName999',
        goal: 'strength',
        muscleGroups: ['chest'],
        equipment: ['none'],
      },
      { sessionsPerWeek: 2, startDate: '2026-12-11' },
      '2026-12-11',
    );

    const res = await fetchWebReferenceSuggestions(ctx, { fetchImpl: mockFetch });
    expect(res.status).toBe('ok');
    if (res.status === 'ok') {
      expect(res.draft.origin).toBe('web_reference');
      expect(res.draft.references.length).toBeGreaterThan(0);
      expect(res.draft.references[0].url).toMatch(/^https:\/\/vi\.wikipedia\.org\/wiki\//);
    }
    expect(requestedUrls.join(' ')).not.toContain('PrivateName999');

    // Network failure
    const offlineFetch: typeof fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    const offlineRes = await fetchWebReferenceSuggestions(ctx, { fetchImpl: offlineFetch });
    expect(offlineRes.status).toBe('error');
    if (offlineRes.status === 'error') {
      expect(offlineRes.error.code).toBe('network_error');
      expect(offlineRes.error.retryable).toBe(true);
    }
  });

  it('AC4.3: enforces all-or-nothing validation (1 invalid session blocks entire draft)', () => {
    const storage = new MemoryStorage();
    const mixedDraft: SuggestionSessionDraft[] = [
      {
        localId: 's1',
        title: 'Buổi hợp lệ 1',
        scheduledDate: '2026-12-11',
        exercises: [{ id: 'e1', name: 'Hít đất', targetValue: '25', unit: 'reps' }],
      },
      {
        localId: 's2',
        title: 'Buổi lỗi 2',
        scheduledDate: '2026-12-13',
        exercises: [{ id: 'e2', name: 'Squat', targetValue: '-10', unit: 'reps' }],
      },
    ];

    const outcome = importSuggestionDraftInStorage('draft_all_or_nothing', 'web_reference', mixedDraft, storage);
    expect(outcome.status).toBe('rejected');
    expect(loadPhase2State(storage).sessions).toHaveLength(0);
    expect(loadPhase4State(storage).importedDrafts).toHaveLength(0);
  });

  it('AC4.3: saves atomically exactly once per draftId (blocks double-click/reload/stale tab) and opens Today Quest', () => {
    const storage = new MemoryStorage();
    const validDraft: SuggestionSessionDraft[] = [
      {
        localId: 's1',
        title: 'Buổi 1 Đã Sửa',
        scheduledDate: '2026-12-11',
        exercises: [{ id: 'e1', name: 'Hít đất chuẩn', targetValue: '30', unit: 'reps' }],
      },
      {
        localId: 's2',
        title: 'Buổi 2 Kế Tiếp',
        scheduledDate: '2026-12-13',
        exercises: [{ id: 'e2', name: 'Plank', targetValue: '60', unit: 'seconds' }],
      },
    ];

    const first = importSuggestionDraftInStorage('draft_once_001', 'web_reference', validDraft, storage);
    expect(first.status).toBe('imported');
    expect(loadPhase2State(storage).sessions).toHaveLength(2);
    expect(isDraftAlreadyImported('draft_once_001', storage)).toBe(true);

    // Today's session appears in Today Quests
    const todayQuests = getTodayActiveQuests(loadPhase2State(storage).sessions, '2026-12-11');
    expect(todayQuests).toHaveLength(1);
    expect(todayQuests[0].title).toBe('Buổi 1 Đã Sửa');

    // Second attempt with same draftId (double-click or stale tab) is blocked idempotently
    const second = importSuggestionDraftInStorage('draft_once_001', 'web_reference', validDraft, storage);
    expect(second.status).toBe('already_imported');
    expect(loadPhase2State(storage).sessions).toHaveLength(2);
  });

  it('AC4.3: rolls back PHASE4_STORAGE_KEY cleanly if QuotaExceededError occurs while writing PHASE2_STORAGE_KEY', () => {
    const storage = new MemoryStorage();
    storage.failOnKey = PHASE2_STORAGE_KEY;

    const validDraft: SuggestionSessionDraft[] = [
      {
        localId: 's1',
        title: 'Buổi rollback test',
        scheduledDate: '2026-12-11',
        exercises: [{ id: 'e1', name: 'Squat', targetValue: '40', unit: 'reps' }],
      },
    ];

    const failed = importSuggestionDraftInStorage('draft_quota_01', 'web_reference', validDraft, storage);
    expect(failed.status).toBe('rejected');
    expect(loadPhase2State(storage).sessions).toHaveLength(0);
    expect(loadPhase4State(storage).importedDrafts).toHaveLength(0);
    expect(storage.getItem(PHASE4_STORAGE_KEY)).toBeNull();

    // After storage recovers, same draftId can be imported cleanly
    storage.failOnKey = null;
    const recovered = importSuggestionDraftInStorage('draft_quota_01', 'web_reference', validDraft, storage);
    expect(recovered.status).toBe('imported');
    expect(loadPhase2State(storage).sessions).toHaveLength(1);
  });

  it('AC-Reg: preserves Phase 1 profile and existing Phase 2 sessions untouched when importing Phase 4 draft', () => {
    const storage = new MemoryStorage();
    const record = createHunterRecord(
      {
        displayName: 'Minh Khôi',
        goal: 'strength',
        muscleGroups: ['chest', 'core'],
        equipment: ['none'],
      },
      {
        pushupsReps: 20,
        squatsReps: 30,
        plankSeconds: 60,
        runDistanceKm: 2,
        runDurationMinutes: 15,
      },
    );
    saveHunterRecord(record, storage);
    createSessionInStorage(
      {
        title: 'Buổi Thủ Công Cũ',
        scheduledDate: '2026-12-10',
        exercises: [{ id: 'old_ex', name: 'Plank', targetValue: '45', unit: 'seconds' }],
      },
      storage,
    );

    const draftSessions: SuggestionSessionDraft[] = [
      {
        localId: 's_new',
        title: 'Buổi Gợi Ý Mới',
        scheduledDate: '2026-12-11',
        exercises: [{ id: 'new_ex', name: 'Hít đất', targetValue: '25', unit: 'reps' }],
      },
    ];

    const imported = importSuggestionDraftInStorage('draft_reg_01', 'web_reference', draftSessions, storage);
    expect(imported.status).toBe('imported');

    const loadedProfile = loadHunterRecord(storage);
    expect(loadedProfile?.profile.displayName).toBe('Minh Khôi');
    expect(loadedProfile?.stats.powerScore).toBe(record.stats.powerScore);

    const loadedPhase2 = loadPhase2State(storage);
    expect(loadedPhase2.sessions).toHaveLength(2);
    expect(loadedPhase2.sessions[0].title).toBe('Buổi Thủ Công Cũ');
    expect(loadedPhase2.sessions[1].title).toBe('Buổi Gợi Ý Mới');
  });
});
