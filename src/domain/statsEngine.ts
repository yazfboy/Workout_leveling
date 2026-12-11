import { RANK_TIERS } from './constants';
import type { AssessmentInput, CharacterStats, HunterRank } from './types';

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function resolveRankTier(powerScore: number): { rank: HunterRank; title: string } {
  for (const tier of RANK_TIERS) {
    if (powerScore >= tier.minPower) {
      return { rank: tier.rank, title: tier.title };
    }
  }
  return { rank: 'E', title: 'Tân Binh Khởi Thức' };
}

/**
 * Deterministic Phase 1 character stat engine shared by Web and Android APK.
 *
 * Formulas:
 * - STR = round(10 + min(pushupsReps, 100) * 0.6 + min(squatsReps, 120) * 0.25)  [10..100]
 * - VIT = round(10 + min(plankSeconds, 300) * 0.2 + min(squatsReps, 120) * 0.25) [10..100]
 * - END = round(10 + min(runDistanceKm, 15) * 6)                                  [10..100]
 * - speedKmh = runDistanceKm > 0 && runDurationMinutes > 0
 *     ? round2(runDistanceKm / (runDurationMinutes / 60)) : 0
 * - AGI = speedKmh > 0 ? round(10 + min(speedKmh, 18) * 5) : 10                   [10..100]
 * - powerScore = STR + VIT + END + AGI                                            [40..400]
 */
export function calculateCharacterStats(assessment: AssessmentInput): CharacterStats {
  const pushups = Math.max(0, assessment.pushupsReps);
  const squats = Math.max(0, assessment.squatsReps);
  const plank = Math.max(0, assessment.plankSeconds);
  const distanceKm = Math.max(0, assessment.runDistanceKm);
  const durationMin = Math.max(0, assessment.runDurationMinutes);

  const str = clamp(
    Math.round(10 + Math.min(pushups, 100) * 0.6 + Math.min(squats, 120) * 0.25),
    10,
    100,
  );

  const vit = clamp(
    Math.round(10 + Math.min(plank, 300) * 0.2 + Math.min(squats, 120) * 0.25),
    10,
    100,
  );

  const end = clamp(Math.round(10 + Math.min(distanceKm, 15) * 6), 10, 100);

  const rawSpeedKmh =
    distanceKm > 0 && durationMin > 0 ? distanceKm / (durationMin / 60) : 0;
  const speedKmh = Math.round(rawSpeedKmh * 100) / 100;

  const agi =
    rawSpeedKmh > 0
      ? clamp(Math.round(10 + Math.min(rawSpeedKmh, 18) * 5), 10, 100)
      : 10;

  const powerScore = str + vit + end + agi;
  const { rank, title } = resolveRankTier(powerScore);

  return {
    level: 1,
    rank,
    title,
    str,
    vit,
    end,
    agi,
    powerScore,
    speedKmh,
  };
}
