import { describe, expect, it } from 'vitest';
import {
  EMPTY_PROFILE_DRAFT,
  SAMPLE_PROFILE_A,
  SAMPLE_PROFILE_B,
} from '../constants';
import { calculateCharacterStats } from '../statsEngine';
import { toggleEquipmentSelection, validateProfileDraft } from '../validation';
import {
  clearHunterRecord,
  createHunterRecord,
  loadHunterRecord,
  saveHunterRecord,
  STORAGE_KEY,
  type StorageLike,
} from '../../storage/profileStorage';

class MemoryStorage implements StorageLike {
  private readonly store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
}

describe('Phase 1 — Profile & Assessment Validation (AC-Web2)', () => {
  it('rejects empty draft with field-level errors on all required inputs', () => {
    const result = validateProfileDraft(EMPTY_PROFILE_DRAFT);
    expect(result.isValid).toBe(false);
    expect(result.errors.displayName).toBeTruthy();
    expect(result.errors.goal).toBeTruthy();
    expect(result.errors.muscleGroups).toBeTruthy();
    expect(result.errors.equipment).toBeTruthy();
    expect(result.errors.pushupsReps).toBeTruthy();
    expect(result.errors.squatsReps).toBeTruthy();
    expect(result.errors.plankSeconds).toBeTruthy();
    expect(result.errors.runDistanceKm).toBeTruthy();
    expect(result.errors.runDurationMinutes).toBeTruthy();
  });

  it('rejects negative values and non-integer rep/second inputs', () => {
    const result = validateProfileDraft({
      ...SAMPLE_PROFILE_A,
      assessment: {
        pushupsReps: '-5',
        squatsReps: '12.5',
        plankSeconds: '-10',
        runDistanceKm: '-1',
        runDurationMinutes: '-2',
      },
    });
    expect(result.isValid).toBe(false);
    expect(result.errors.pushupsReps).toContain('số âm');
    expect(result.errors.squatsReps).toContain('số nguyên');
    expect(result.errors.plankSeconds).toContain('số âm');
    expect(result.errors.runDistanceKm).toContain('số âm');
    expect(result.errors.runDurationMinutes).toContain('số âm');
  });

  it('rejects running distance > 0 when duration is 0', () => {
    const result = validateProfileDraft({
      ...SAMPLE_PROFILE_A,
      assessment: {
        ...SAMPLE_PROFILE_A.assessment,
        runDistanceKm: '3',
        runDurationMinutes: '0',
      },
    });
    expect(result.isValid).toBe(false);
    expect(result.errors.runDurationMinutes).toBeTruthy();
  });

  it('keeps "none" (no equipment) mutually exclusive with equipment items', () => {
    expect(toggleEquipmentSelection([], 'none')).toEqual(['none']);
    expect(toggleEquipmentSelection(['none'], 'dumbbells')).toEqual(['dumbbells']);
    expect(toggleEquipmentSelection(['dumbbells', 'pullup_bar'], 'none')).toEqual(['none']);
    expect(toggleEquipmentSelection(['none'], 'none')).toEqual([]);
  });
});

describe('Phase 1 — Deterministic Character Stats Engine (AC-Web3)', () => {
  it('returns identical stats for repeated calls with the same valid input', () => {
    const parsed = validateProfileDraft(SAMPLE_PROFILE_A);
    expect(parsed.isValid).toBe(true);
    const first = calculateCharacterStats(parsed.parsed!.assessment);
    const second = calculateCharacterStats(parsed.parsed!.assessment);
    expect(first).toEqual(second);
  });

  it('matches exact expected stats for Sample A (Bodyweight Beginner)', () => {
    const parsed = validateProfileDraft(SAMPLE_PROFILE_A);
    expect(parsed.isValid).toBe(true);
    const stats = calculateCharacterStats(parsed.parsed!.assessment);
    expect(stats).toEqual({
      level: 1,
      rank: 'D',
      title: 'Chiến Binh Sơ Cấp',
      str: 30,
      vit: 30,
      end: 22,
      agi: 50,
      powerScore: 132,
      speedKmh: 8,
    });
  });

  it('matches exact expected stats for Sample B and increases stats as documented', () => {
    const parsedB = validateProfileDraft(SAMPLE_PROFILE_B);
    expect(parsedB.isValid).toBe(true);
    const statsB = calculateCharacterStats(parsedB.parsed!.assessment);
    expect(statsB).toEqual({
      level: 1,
      rank: 'C',
      title: 'Kỵ Sĩ Thép',
      str: 55,
      vit: 49,
      end: 40,
      agi: 70,
      powerScore: 214,
      speedKmh: 12,
    });
  });

  it('handles zero running distance cleanly with base AGI=10 and END=10', () => {
    const stats = calculateCharacterStats({
      pushupsReps: 0,
      squatsReps: 0,
      plankSeconds: 0,
      runDistanceKm: 0,
      runDurationMinutes: 0,
    });
    expect(stats.str).toBe(10);
    expect(stats.vit).toBe(10);
    expect(stats.end).toBe(10);
    expect(stats.agi).toBe(10);
    expect(stats.powerScore).toBe(40);
    expect(stats.rank).toBe('E');
  });
});

describe('Phase 1 — Local Persistence Adapter (AC-Web4)', () => {
  it('saves, reloads, and clears hunter record cleanly', () => {
    const storage = new MemoryStorage();
    const parsed = validateProfileDraft(SAMPLE_PROFILE_A);
    expect(parsed.isValid).toBe(true);

    const record = createHunterRecord(
      parsed.parsed!.profile,
      parsed.parsed!.assessment,
      '2026-12-10T18:00:00.000Z',
    );
    expect(saveHunterRecord(record, storage)).toBe(true);

    const loaded = loadHunterRecord(storage);
    expect(loaded).toEqual(record);

    clearHunterRecord(storage);
    expect(loadHunterRecord(storage)).toBeNull();
  });

  it('returns null safely when storage contains corrupted JSON', () => {
    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEY, '{broken json');
    expect(loadHunterRecord(storage)).toBeNull();
  });
});
