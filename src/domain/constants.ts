import type {
  EquipmentId,
  HunterRank,
  MuscleGroupId,
  ProfileDraft,
  TrainingGoalId,
} from './types';

export interface OptionMeta<T extends string> {
  id: T;
  label: string;
  description?: string;
}

export const TRAINING_GOALS: OptionMeta<TrainingGoalId>[] = [
  {
    id: 'strength',
    label: 'Tăng sức mạnh',
    description: 'Ưu tiên lực đẩy, kéo và nền tảng sức mạnh cốt lõi.',
  },
  {
    id: 'hypertrophy',
    label: 'Tăng cơ bắp',
    description: 'Phát triển độ dày và độ săn chắc các nhóm cơ mục tiêu.',
  },
  {
    id: 'endurance',
    label: 'Tăng sức bền',
    description: 'Nâng sức chịu đựng tim mạch và khả năng duy trì cường độ.',
  },
  {
    id: 'fat_loss',
    label: 'Giảm mỡ & siết cơ',
    description: 'Đốt năng lượng hiệu quả kết hợp giữ khối cơ nạc.',
  },
  {
    id: 'hybrid',
    label: 'Toàn diện',
    description: 'Cân bằng sức mạnh, sức bền và sự linh hoạt toàn thân.',
  },
];

export const MUSCLE_GROUPS: OptionMeta<MuscleGroupId>[] = [
  { id: 'chest', label: 'Ngực' },
  { id: 'back', label: 'Lưng' },
  { id: 'legs', label: 'Chân' },
  { id: 'shoulders', label: 'Vai' },
  { id: 'arms', label: 'Tay' },
  { id: 'core', label: 'Bụng & Core' },
  { id: 'full_body', label: 'Toàn thân' },
];

export const EQUIPMENT_OPTIONS: OptionMeta<EquipmentId>[] = [
  {
    id: 'none',
    label: 'Không có dụng cụ (Bodyweight)',
    description: 'Tập hoàn toàn bằng trọng lượng cơ thể.',
  },
  { id: 'dumbbells', label: 'Tạ đơn (Dumbbells)' },
  { id: 'barbell', label: 'Tạ đòn (Barbell)' },
  { id: 'pullup_bar', label: 'Xà đơn (Pull-up bar)' },
  { id: 'resistance_bands', label: 'Dây kháng lực' },
  { id: 'kettlebell', label: 'Tạ ấm (Kettlebell)' },
  { id: 'gym_machine', label: 'Máy tập phòng gym' },
];

export interface AssessmentFieldSpec {
  key: 'pushupsReps' | 'squatsReps' | 'plankSeconds' | 'runDistanceKm' | 'runDurationMinutes';
  label: string;
  unit: string;
  hint: string;
  min: number;
  max: number;
  step: number;
  integerOnly: boolean;
  placeholder: string;
}

export const ASSESSMENT_FIELDS: AssessmentFieldSpec[] = [
  {
    key: 'pushupsReps',
    label: 'Hít đất tối đa (1 hiệp)',
    unit: 'lần',
    hint: 'Số lần hít đất chuẩn tư thế liên tục (0 – 500 lần).',
    min: 0,
    max: 500,
    step: 1,
    integerOnly: true,
    placeholder: 'VD: 20',
  },
  {
    key: 'squatsReps',
    label: 'Squat liên tục tối đa (1 hiệp)',
    unit: 'lần',
    hint: 'Số lần squat không tạ liên tục (0 – 500 lần).',
    min: 0,
    max: 500,
    step: 1,
    integerOnly: true,
    placeholder: 'VD: 30',
  },
  {
    key: 'plankSeconds',
    label: 'Plank giữ tư thế chuẩn',
    unit: 'giây',
    hint: 'Tổng thời gian giữ plank liên tục (0 – 3600 giây).',
    min: 0,
    max: 3600,
    step: 1,
    integerOnly: true,
    placeholder: 'VD: 60',
  },
  {
    key: 'runDistanceKm',
    label: 'Quãng đường chạy thử',
    unit: 'km',
    hint: 'Quãng đường chạy gần nhất; nhập 0 nếu chưa chạy (0 – 100 km).',
    min: 0,
    max: 100,
    step: 0.1,
    integerOnly: false,
    placeholder: 'VD: 2',
  },
  {
    key: 'runDurationMinutes',
    label: 'Thời gian chạy thử',
    unit: 'phút',
    hint: 'Tổng phút hoàn thành quãng đường trên (0 – 600 phút). Bắt buộc > 0 nếu quãng đường > 0.',
    min: 0,
    max: 600,
    step: 0.5,
    integerOnly: false,
    placeholder: 'VD: 15',
  },
];

export interface RankTierSpec {
  rank: HunterRank;
  minPower: number;
  title: string;
  accentHex: string;
  badgeClass: string;
}

export const RANK_TIERS: RankTierSpec[] = [
  {
    rank: 'S',
    minPower: 340,
    title: 'Bậc Thầy Thức Tỉnh',
    accentHex: '#F59E0B',
    badgeClass: 'border-amber-400/60 bg-amber-500/15 text-amber-300',
  },
  {
    rank: 'A',
    minPower: 285,
    title: 'Chúa Tể Đấu Trường',
    accentHex: '#A855F7',
    badgeClass: 'border-purple-400/60 bg-purple-500/15 text-purple-300',
  },
  {
    rank: 'B',
    minPower: 225,
    title: 'Tinh Anh Bóng Đêm',
    accentHex: '#38BDF8',
    badgeClass: 'border-sky-400/60 bg-sky-500/15 text-sky-300',
  },
  {
    rank: 'C',
    minPower: 165,
    title: 'Kỵ Sĩ Thép',
    accentHex: '#22C55E',
    badgeClass: 'border-emerald-400/60 bg-emerald-500/15 text-emerald-300',
  },
  {
    rank: 'D',
    minPower: 110,
    title: 'Chiến Binh Sơ Cấp',
    accentHex: '#60A5FA',
    badgeClass: 'border-blue-400/60 bg-blue-500/15 text-blue-300',
  },
  {
    rank: 'E',
    minPower: 0,
    title: 'Tân Binh Khởi Thức',
    accentHex: '#94A3B8',
    badgeClass: 'border-slate-400/50 bg-slate-500/15 text-slate-300',
  },
];

export const EMPTY_PROFILE_DRAFT: ProfileDraft = {
  displayName: '',
  goal: '',
  muscleGroups: [],
  equipment: [],
  assessment: {
    pushupsReps: '',
    squatsReps: '',
    plankSeconds: '',
    runDistanceKm: '',
    runDurationMinutes: '',
  },
};

export const SAMPLE_PROFILE_A: ProfileDraft = {
  displayName: 'Minh Khôi',
  goal: 'strength',
  muscleGroups: ['chest', 'core'],
  equipment: ['none'],
  assessment: {
    pushupsReps: '20',
    squatsReps: '30',
    plankSeconds: '60',
    runDistanceKm: '2',
    runDurationMinutes: '15',
  },
};

export const SAMPLE_PROFILE_B: ProfileDraft = {
  displayName: 'Minh Khôi',
  goal: 'hybrid',
  muscleGroups: ['chest', 'back', 'legs', 'core'],
  equipment: ['dumbbells', 'pullup_bar'],
  assessment: {
    pushupsReps: '50',
    squatsReps: '60',
    plankSeconds: '120',
    runDistanceKm: '5',
    runDurationMinutes: '25',
  },
};
