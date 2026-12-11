import type {
  BossChallengeDefinition,
  EquipmentCatalogItem,
  EquipmentSlotId,
  ItemRarity,
} from './phase3Types';

export const EQUIPMENT_SLOTS: {
  id: EquipmentSlotId;
  label: string;
  emptyHint: string;
}[] = [
  { id: 'weapon', label: 'Vũ khí', emptyHint: 'Chưa trang bị vũ khí' },
  { id: 'armor', label: 'Giáp', emptyHint: 'Chưa trang bị giáp' },
  { id: 'accessory', label: 'Phụ kiện', emptyHint: 'Chưa trang bị phụ kiện' },
];

export const ITEM_RARITY_META: Record<
  ItemRarity,
  { label: string; badgeClass: string; borderClass: string }
> = {
  common: {
    label: 'Thường',
    badgeClass: 'border-slate-500/50 bg-slate-800/80 text-slate-200',
    borderClass: 'border-slate-700/80',
  },
  rare: {
    label: 'Hiếm',
    badgeClass: 'border-sky-400/50 bg-sky-500/15 text-sky-200',
    borderClass: 'border-sky-500/40',
  },
  epic: {
    label: 'Sử thi',
    badgeClass: 'border-violet-400/60 bg-violet-500/20 text-violet-200',
    borderClass: 'border-violet-500/45',
  },
};

export const QUEST_LOOT_RULES = {
  standardDropRate: 0.45,
  perfectDropRate: 0.65,
} as const;

export const EQUIPMENT_CATALOG: EquipmentCatalogItem[] = [
  {
    id: 'item_twin_blades',
    name: 'Song Đao Thiết Ảnh',
    slot: 'weapon',
    rarity: 'rare',
    description: 'Cặp đoản đao rèn từ thép lạnh, tối ưu cho các nhịp bùng nổ lực đẩy.',
    statBonus: { str: 6, vit: 0, end: 0, agi: 3 },
    passive: {
      id: 'pair_equipped_2plus',
      name: 'Nhịp Đột Kích',
      conditionText: 'Trang bị cùng ít nhất 1 món khác (từ 2 ô trang bị trở lên).',
      effectText: '+4 STR, +2 AGI',
    },
    artworkId: 'twin_blades',
  },
  {
    id: 'item_iron_greatsword',
    name: 'Đại Kiếm Lõi Thép',
    slot: 'weapon',
    rarity: 'epic',
    description: 'Trọng kiếm dành cho thợ săn có nền tảng sức mạnh cơ bản vững vàng.',
    statBonus: { str: 10, vit: 4, end: 0, agi: 0 },
    passive: {
      id: 'base_str_30plus',
      name: 'Ý Chí Bất Khuất',
      conditionText: 'Chỉ số gốc STR (Phase 1) đạt từ 30 trở lên.',
      effectText: '+5 STR',
    },
    artworkId: 'iron_greatsword',
  },
  {
    id: 'item_shadow_mesh',
    name: 'Giáp Lưới Hắc Thiết',
    slot: 'armor',
    rarity: 'common',
    description: 'Áo giáp sợi carbon nhẹ giúp ổn định thân người trong các bài tập bền.',
    statBonus: { str: 0, vit: 5, end: 4, agi: 0 },
    artworkId: 'shadow_mesh',
  },
  {
    id: 'item_titan_plate',
    name: 'Chiến Giáp Vệ Thần',
    slot: 'armor',
    rarity: 'epic',
    description: 'Giáp hợp kim cường độ cao cộng hưởng trực tiếp với sức chống chịu cốt lõi.',
    statBonus: { str: 0, vit: 8, end: 6, agi: 0 },
    passive: {
      id: 'base_vit_25plus',
      name: 'Pháo Đài Bền Bỉ',
      conditionText: 'Chỉ số gốc VIT (Phase 1) đạt từ 25 trở lên.',
      effectText: '+6 VIT, +4 END',
    },
    artworkId: 'titan_plate',
  },
  {
    id: 'item_pulse_ring',
    name: 'Nhẫn Mạch Nhịp Tim',
    slot: 'accessory',
    rarity: 'rare',
    description: 'Vòng điều hòa nhịp thở giúp gia tăng sức bền theo tỉ lệ chỉ số gốc.',
    statBonus: { str: 0, vit: 0, end: 5, agi: 5 },
    passive: {
      id: 'always_end_10pct',
      name: 'Xung Nhịp Bền Bỉ',
      conditionText: 'Luôn kích hoạt khi đang trang bị.',
      effectText: '+round(10% END gốc) vào END',
    },
    artworkId: 'pulse_ring',
  },
  {
    id: 'item_gale_amulet',
    name: 'Bùa Hộ Mệnh Cuồng Phong',
    slot: 'accessory',
    rarity: 'epic',
    description: 'Phù chú gió đêm kích hoạt cộng hưởng toàn thân khi đủ bộ trang bị.',
    statBonus: { str: 4, vit: 0, end: 0, agi: 7 },
    passive: {
      id: 'full_set_3slots',
      name: 'Cộng Hưởng Toàn Bộ',
      conditionText: 'Trang bị đủ cả 3 ô (Vũ khí + Giáp + Phụ kiện).',
      effectText: '+5 STR, +5 VIT, +5 END, +5 AGI (+20 Lực chiến)',
    },
    artworkId: 'gale_amulet',
  },
];

export const EQUIPMENT_CATALOG_MAP: Record<string, EquipmentCatalogItem> = Object.fromEntries(
  EQUIPMENT_CATALOG.map((item) => [item.id, item]),
);

export const QUEST_LOOT_POOL: string[] = [
  'item_twin_blades',
  'item_shadow_mesh',
  'item_pulse_ring',
  'item_titan_plate',
  'item_iron_greatsword',
  'item_gale_amulet',
];

export const BOSS_CHALLENGES: BossChallengeDefinition[] = [
  {
    id: 'boss_iron_warden',
    name: 'Kaelen — Vệ Binh Thiết Giáp',
    title: 'Thủ Môn Hầm Ngục Hạng D',
    rankTag: 'D',
    lore: 'Cỗ máy chiến đấu cổ xưa gác cổng sắt. Chỉ thừa nhận thợ săn đủ lực đẩy thân trên.',
    exerciseName: 'Hít đất chuẩn form',
    targetValue: 40,
    unit: 'reps',
    winConditionText: 'Đạt tối thiểu 40 lần hít đất trong một lượt thử thách.',
    dropRate: 0.7,
    dropPool: ['item_twin_blades', 'item_shadow_mesh', 'item_iron_greatsword'],
    artworkId: 'iron_warden',
  },
  {
    id: 'boss_sandstorm_sentinel',
    name: 'Voryn — Hộ Vệ Bão Cát',
    title: 'Chúa Tể Ải Cát Hạng C',
    rankTag: 'C',
    lore: 'Thực thể bão cát thử thách sự bất động của lõi cơ thể trước áp lực liên tục.',
    exerciseName: 'Plank giữ thân thẳng',
    targetValue: 90,
    unit: 'seconds',
    winConditionText: 'Giữ tư thế plank tối thiểu 90 giây liên tục.',
    dropRate: 0.75,
    dropPool: ['item_shadow_mesh', 'item_titan_plate', 'item_pulse_ring'],
    artworkId: 'sandstorm_sentinel',
  },
  {
    id: 'boss_shadow_zephyr',
    name: 'Zephyra — Bóng Ma Hắc Phong',
    title: 'Hư Ảnh Tốc Độ Hạng B',
    rankTag: 'B',
    lore: 'Linh ảnh gió đêm lao đi không dấu vết. Chỉ có thể hạ gục bằng chặng chạy bền thực thụ.',
    exerciseName: 'Chạy bền liên tục',
    targetValue: 3.5,
    unit: 'km',
    winConditionText: 'Hoàn thành quãng đường tối thiểu 3.5 km trong lượt thử thách.',
    dropRate: 0.8,
    dropPool: ['item_pulse_ring', 'item_gale_amulet', 'item_iron_greatsword'],
    artworkId: 'shadow_zephyr',
  },
];

export const BOSS_CHALLENGE_MAP: Record<string, BossChallengeDefinition> = Object.fromEntries(
  BOSS_CHALLENGES.map((boss) => [boss.id, boss]),
);
