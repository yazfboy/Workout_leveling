import type { ExerciseUnitId } from './phase2Types';
import type { HunterRank } from './types';

export type EquipmentSlotId = 'weapon' | 'armor' | 'accessory';

export type ItemRarity = 'common' | 'rare' | 'epic';

export interface StatBonus {
  str: number;
  vit: number;
  end: number;
  agi: number;
}

export type PassiveConditionId =
  | 'always_end_10pct'
  | 'pair_equipped_2plus'
  | 'base_str_30plus'
  | 'base_vit_25plus'
  | 'full_set_3slots';

export interface ItemPassiveDefinition {
  id: PassiveConditionId;
  name: string;
  conditionText: string;
  effectText: string;
}

export type ItemArtworkId =
  | 'twin_blades'
  | 'iron_greatsword'
  | 'shadow_mesh'
  | 'titan_plate'
  | 'pulse_ring'
  | 'gale_amulet';

export interface EquipmentCatalogItem {
  id: string;
  name: string;
  slot: EquipmentSlotId;
  rarity: ItemRarity;
  description: string;
  statBonus: StatBonus;
  passive?: ItemPassiveDefinition;
  artworkId: ItemArtworkId;
}

export interface InventoryItemInstance {
  instanceId: string;
  itemId: string;
  acquiredAt: string;
  sourceKey: string;
  sourceLabel: string;
}

export interface EquippedSlots {
  weapon: string | null;
  armor: string | null;
  accessory: string | null;
}

export type BossArtworkId = 'iron_warden' | 'sandstorm_sentinel' | 'shadow_zephyr';

export interface BossChallengeDefinition {
  id: string;
  name: string;
  title: string;
  rankTag: 'D' | 'C' | 'B';
  lore: string;
  exerciseName: string;
  targetValue: number;
  unit: ExerciseUnitId;
  winConditionText: string;
  dropRate: number;
  dropPool: string[];
  artworkId: BossArtworkId;
}

export type BossAttemptStatus = 'victory' | 'defeat';

export interface BossAttemptRecord {
  attemptId: string;
  bossId: string;
  bossName: string;
  exerciseName: string;
  targetValue: number;
  actualValue: number;
  unit: ExerciseUnitId;
  outcome: BossAttemptStatus;
  attemptedAt: string;
  lootEvaluated: boolean;
  droppedItemInstanceId?: string;
  droppedItemId?: string;
  droppedItemName?: string;
  rollValue?: number;
  dropRate?: number;
}

export type LootSourceKind = 'quest' | 'boss' | 'chest';

export interface LootLedgerEntry {
  sourceKey: string;
  sourceKind: LootSourceKind;
  sourceLabel: string;
  evaluatedAt: string;
  dropRate: number;
  rollValue: number;
  dropped: boolean;
  seedUsed: string | null;
  itemInstanceId?: string;
  itemId?: string;
  itemName?: string;
}

export interface Phase3State {
  version: 1;
  bossHistory: BossAttemptRecord[];
  inventory: InventoryItemInstance[];
  equipped: EquippedSlots;
  lootLedger: LootLedgerEntry[];
  activeRngSeed: string;
}

export interface ActivePassiveStatus {
  itemId: string;
  itemInstanceId: string;
  itemName: string;
  passiveId: PassiveConditionId;
  passiveName: string;
  conditionText: string;
  effectText: string;
  isActive: boolean;
  statusReason: string;
  appliedBonus: StatBonus;
}

export interface StatSnapshot {
  str: number;
  vit: number;
  end: number;
  agi: number;
  powerScore: number;
  rank: HunterRank;
  title: string;
}

export interface EffectiveStatsBreakdown {
  hasProfile: boolean;
  base: StatSnapshot;
  equipmentBonus: StatBonus;
  passiveBonus: StatBonus;
  effective: StatSnapshot;
  activePassives: ActivePassiveStatus[];
  equippedCount: number;
}

export type BossAttemptOutcome =
  | {
      status: 'recorded';
      state: Phase3State;
      attempt: BossAttemptRecord;
      lootEntry?: LootLedgerEntry;
      droppedItem?: InventoryItemInstance;
    }
  | {
      status: 'already_recorded';
      state: Phase3State;
      attempt: BossAttemptRecord;
      message: string;
    }
  | {
      status: 'rejected';
      state: Phase3State;
      message: string;
      fieldError?: string;
    };

export type QuestLootOutcome =
  | {
      status: 'evaluated';
      state: Phase3State;
      lootEntry: LootLedgerEntry;
      droppedItem?: InventoryItemInstance;
    }
  | {
      status: 'already_evaluated';
      state: Phase3State;
      lootEntry: LootLedgerEntry;
      message: string;
    }
  | {
      status: 'rejected';
      state: Phase3State;
      message: string;
    };

export type ChestRewardOutcome =
  | {
      status: 'granted';
      state: Phase3State;
      lootEntry: LootLedgerEntry;
      grantedItems: InventoryItemInstance[];
      message: string;
    }
  | {
      status: 'already_claimed';
      state: Phase3State;
      lootEntry: LootLedgerEntry;
      grantedItems: InventoryItemInstance[];
      message: string;
    }
  | {
      status: 'rejected';
      state: Phase3State;
      grantedItems: InventoryItemInstance[];
      message: string;
    };

export type EquipmentMutationOutcome =
  | {
      status: 'ok';
      state: Phase3State;
      message: string;
    }
  | {
      status: 'rejected';
      state: Phase3State;
      message: string;
    };

export interface RollProviderResult {
  dropRoll: number;
  itemRoll: number;
  seedUsed: string | null;
}

export type LootRollProvider = (
  sourceKey: string,
  sourceKind: LootSourceKind,
  ledgerIndex: number,
  activeSeed: string,
) => RollProviderResult;

export interface PendingQuestLootItem {
  sessionId: string;
  sessionTitle: string;
  allTargetsMet: boolean;
  completedAt: string;
}

export interface FlushPendingQuestLootsResult {
  state: Phase3State;
  remainingPending: PendingQuestLootItem[];
  evaluatedOutcomes: QuestLootOutcome[];
  hadStorageError: boolean;
}

