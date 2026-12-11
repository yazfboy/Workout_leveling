export type TrainingGoalId =
  | 'strength'
  | 'hypertrophy'
  | 'endurance'
  | 'fat_loss'
  | 'hybrid';

export type MuscleGroupId =
  | 'chest'
  | 'back'
  | 'legs'
  | 'shoulders'
  | 'arms'
  | 'core'
  | 'full_body';

export type EquipmentId =
  | 'none'
  | 'dumbbells'
  | 'barbell'
  | 'pullup_bar'
  | 'resistance_bands'
  | 'kettlebell'
  | 'gym_machine';

export type HunterRank = 'E' | 'D' | 'C' | 'B' | 'A' | 'S';

export interface HunterProfile {
  displayName: string;
  goal: TrainingGoalId;
  muscleGroups: MuscleGroupId[];
  equipment: EquipmentId[];
}

export interface AssessmentDraft {
  pushupsReps: string;
  squatsReps: string;
  plankSeconds: string;
  runDistanceKm: string;
  runDurationMinutes: string;
}

export interface AssessmentInput {
  pushupsReps: number;
  squatsReps: number;
  plankSeconds: number;
  runDistanceKm: number;
  runDurationMinutes: number;
}

export interface ProfileDraft {
  displayName: string;
  goal: TrainingGoalId | '';
  muscleGroups: MuscleGroupId[];
  equipment: EquipmentId[];
  assessment: AssessmentDraft;
}

export interface CharacterStats {
  level: number;
  rank: HunterRank;
  title: string;
  str: number;
  vit: number;
  end: number;
  agi: number;
  powerScore: number;
  speedKmh: number;
}

export interface SavedHunterRecord {
  version: 1;
  savedAt: string;
  profile: HunterProfile;
  assessment: AssessmentInput;
  stats: CharacterStats;
}

export type ValidationFieldKey =
  | 'displayName'
  | 'goal'
  | 'muscleGroups'
  | 'equipment'
  | 'pushupsReps'
  | 'squatsReps'
  | 'plankSeconds'
  | 'runDistanceKm'
  | 'runDurationMinutes';

export type ValidationErrors = Partial<Record<ValidationFieldKey, string>>;

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationErrors;
  parsed?: {
    profile: HunterProfile;
    assessment: AssessmentInput;
  };
}
