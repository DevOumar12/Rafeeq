export type HabitCategory = 'worship' | 'health' | 'learning' | 'personal';

export type AdhkarGroupId = 'morning' | 'evening' | 'sleep';

export type TabId = 'today' | 'adhkar' | 'mushaf' | 'tasbih' | 'habits' | 'games';

export type ThemeMode = 'system' | 'light' | 'dark';

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  coupleId: string | null;
  fcmToken?: string | null;
}

export interface CoupleInfo {
  id: string;
  inviteCode: string;
  partner1Id: string;
  partner2Id: string | null;
  inviteExpiresAt: string;
  createdAt: string;
}

export interface Habit {
  id: string;
  coupleId: string;
  ownerId: string | null; // null = shared between both spouses
  title: string;
  category: HabitCategory;
  targetDays: number; // 21 or 66 (up to 365)
  currentStreak: number;
  allowRestDay: boolean;
  linkedAdhkar?: AdhkarGroupId | 'quran';
  createdAt: string;
  updatedAt: string;
}

export interface DailyLog {
  id: string;
  habitId: string;
  userId: string;
  logDate: string; // YYYY-MM-DD (respecting 3AM grace period)
  isCompleted: boolean;
  isRestDay?: boolean;
  completedAt: string;
}

export interface CheerMessage {
  id: string;
  coupleId: string;
  senderId: string;
  senderName: string;
  receiverId: string;
  message: string;
  createdAt: string;
}

export interface DhikrItem {
  id: string;
  group: AdhkarGroupId;
  text: string;
  fadl?: string; // Virtue / source
  count: number;
}

export interface TasbihPreset {
  id: string;
  phrase: string;
  target: number;
  count: number;
  totalLifetime: number;
  lastUsedAt?: string;
}

export interface QuranWird {
  currentPage: number;
  dailyGoalPages: number;
  pagesReadToday: number;
  lastUpdatedDate: string;
}

export interface SyncQueueItem {
  id: string;
  type: 'upsert_log' | 'upsert_habit' | 'delete_habit' | 'send_cheer';
  payload: Record<string, unknown>;
  timestamp: number;
}

export interface HabitStageInfo {
  progressPercent: number; // min(streak / 66 * 100, 100)
  stage: 'foundation' | 'acquired' | 'ingrained';
  stageLabel: string;
  nextMilestone: number;
  reached21: boolean;
  reached66: boolean;
}
