import type { DailyLog, Habit, HabitStageInfo } from '../types';

/**
 * Returns the logical habit date (YYYY-MM-DD) with a 3:00 AM grace period
 * (SRS Section 11.2 Risk Management: prevents losing streaks before Fajr / 3 AM).
 */
export function getEffectiveDate(now: Date = new Date()): string {
  const adjusted = new Date(now);
  if (adjusted.getHours() < 3) {
    adjusted.setDate(adjusted.getDate() - 1);
  }
  const year = adjusted.getFullYear();
  const month = String(adjusted.getMonth() + 1).padStart(2, '0');
  const day = String(adjusted.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getPreviousDate(dateStr: string, daysBack = 1): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() - daysBack);
  const year = dt.getFullYear();
  const month = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * SRS FR-DM-04 & Section 5.5 Activity Diagram:
 * Progress = min((Current Streak / 66) * 100, 100)
 * Milestones: < 21 (بناء البداية), 21..65 (عادة مكتسبة), >= 66 (عادة راسخة)
 */
export function calculateHabitStage(currentStreak: number): HabitStageInfo {
  const safeStreak = Math.max(0, currentStreak);
  const progressPercent = Math.min(Math.round((safeStreak / 66) * 100), 100);

  if (safeStreak >= 66) {
    return {
      progressPercent: 100,
      stage: 'ingrained',
      stageLabel: 'عادة راسخة',
      nextMilestone: 66,
      reached21: true,
      reached66: true,
    };
  }

  if (safeStreak >= 21) {
    return {
      progressPercent,
      stage: 'acquired',
      stageLabel: 'عادة مكتسبة',
      nextMilestone: 66,
      reached21: true,
      reached66: false,
    };
  }

  return {
    progressPercent,
    stage: 'foundation',
    stageLabel: 'بناء البداية',
    nextMilestone: 21,
    reached21: false,
    reached66: false,
  };
}

/**
 * Recalculates current streak for a habit + user from daily logs,
 * supporting optional rest days (FR-DM-03).
 */
export function calculateStreakFromLogs(
  habitId: string,
  userId: string,
  logs: DailyLog[],
  today: string = getEffectiveDate()
): number {
  const logMap = new Map<string, DailyLog>();
  for (const l of logs) {
    if (l.habitId === habitId && l.userId === userId && (l.isCompleted || l.isRestDay)) {
      logMap.set(l.logDate, l);
    }
  }

  let streak = 0;
  let cursor = today;

  // If not completed today yet, start counting from yesterday so the active streak isn't zeroed mid-day
  if (!logMap.has(cursor)) {
    cursor = getPreviousDate(today, 1);
  }

  while (logMap.has(cursor)) {
    const entry = logMap.get(cursor)!;
    if (entry.isCompleted) {
      streak += 1;
    }
    // Rest day preserves streak without incrementing
    cursor = getPreviousDate(cursor, 1);
  }

  return streak;
}

/**
 * SRS 7.3.4 Data Validation Rules
 */
export function validateHabitInput(title: string, targetDays: number): string | null {
  const trimmed = title.trim();
  if (trimmed.length < 2 || trimmed.length > 100) {
    return 'يجب أن يكون عنوان الهدف بين حرفين و100 حرف.';
  }
  if (!Number.isInteger(targetDays) || targetDays <= 0 || targetDays > 365) {
    return 'يجب أن تكون أيام التأسيس بين 1 و365 يوماً.';
  }
  return null;
}

export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function getUserDailyProgress(
  userId: string,
  habits: Habit[],
  logs: DailyLog[],
  today: string = getEffectiveDate()
): { completed: number; total: number; percentage: number } {
  const userHabits = habits.filter((h) => h.ownerId === null || h.ownerId === userId);
  const total = userHabits.length;
  if (total === 0) return { completed: 0, total: 0, percentage: 0 };

  const completedIds = new Set(
    logs
      .filter((l) => l.userId === userId && l.logDate === today && (l.isCompleted || l.isRestDay))
      .map((l) => l.habitId)
  );

  const completed = userHabits.filter((h) => completedIds.has(h.id)).length;
  const percentage = Math.round((completed / total) * 100);
  return { completed, total, percentage };
}

export const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

export function formatMonthLabel(year: number, monthIndex: number): string {
  return `${ARABIC_MONTHS[monthIndex] ?? ''} ${year}`;
}

export function getMonthDates(year: number, monthIndex: number): string[] {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const m = String(monthIndex + 1).padStart(2, '0');
  const dates: string[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    dates.push(`${year}-${m}-${String(d).padStart(2, '0')}`);
  }
  return dates;
}

export interface DailyPointStat {
  day: number;
  date: string;
  completed: number;
  total: number;
  percentage: number;
}

export interface MonthlyProgressSummary {
  year: number;
  monthIndex: number;
  label: string;
  shortLabel: string;
  avgPercentage: number;
  totalCompleted: number;
  totalPossible: number;
  activeDays: number;
  elapsedDays: number;
  bestDay: DailyPointStat | null;
  dailyPoints: DailyPointStat[];
}

export function getMonthlyProgressSummary(
  userId: string,
  habits: Habit[],
  logs: DailyLog[],
  year: number,
  monthIndex: number,
  todayStr: string = getEffectiveDate()
): MonthlyProgressSummary {
  const userHabits = habits.filter((h) => h.ownerId === null || h.ownerId === userId);
  const userHabitIds = new Set(userHabits.map((h) => h.id));
  const totalPerDay = userHabits.length;

  const dates = getMonthDates(year, monthIndex);
  const byDate = new Map<string, Set<string>>();
  for (const l of logs) {
    if (l.userId !== userId || (!l.isCompleted && !l.isRestDay)) continue;
    if (!userHabitIds.has(l.habitId)) continue;
    const set = byDate.get(l.logDate) ?? new Set<string>();
    set.add(l.habitId);
    byDate.set(l.logDate, set);
  }

  const dailyPoints: DailyPointStat[] = dates.map((date, idx) => {
    const completed = byDate.get(date)?.size ?? 0;
    const percentage = totalPerDay > 0 ? Math.round((completed / totalPerDay) * 100) : 0;
    return { day: idx + 1, date, completed, total: totalPerDay, percentage };
  });

  // Elapsed days up to today (if viewing current month) or all days (if past month) or 0 (future month)
  const elapsedPoints = dailyPoints.filter((p) => p.date <= todayStr);
  const activeDays = dailyPoints.filter((p) => p.completed > 0).length;
  const totalCompleted = dailyPoints.reduce((sum, p) => sum + p.completed, 0);
  const totalPossible = elapsedPoints.length * totalPerDay;

  // Monthly average: average over elapsed days (if any) so current month reflects real consistency
  const avgPercentage =
    totalPossible > 0
      ? Math.round((totalCompleted / totalPossible) * 100)
      : activeDays > 0 && totalPerDay > 0
        ? Math.round((totalCompleted / (activeDays * totalPerDay)) * 100)
        : 0;

  let bestDay: DailyPointStat | null = null;
  for (const p of dailyPoints) {
    if (p.completed > 0 && (!bestDay || p.percentage > bestDay.percentage)) {
      bestDay = p;
    }
  }

  return {
    year,
    monthIndex,
    label: formatMonthLabel(year, monthIndex),
    shortLabel: ARABIC_MONTHS[monthIndex] ?? '',
    avgPercentage,
    totalCompleted,
    totalPossible,
    activeDays,
    elapsedDays: elapsedPoints.length,
    bestDay,
    dailyPoints,
  };
}

export interface MultiMonthComparisonItem {
  year: number;
  monthIndex: number;
  label: string;
  shortLabel: string;
  myAvg: number;
  partnerAvg: number;
  myDelta: number | null;
  partnerDelta: number | null;
  myCompleted: number;
  partnerCompleted: number;
  myActiveDays: number;
  partnerActiveDays: number;
}

export function getMultiMonthComparison(
  userId: string,
  partnerId: string | null,
  habits: Habit[],
  logs: DailyLog[],
  anchorYear: number,
  anchorMonthIndex: number,
  count = 6,
  todayStr: string = getEffectiveDate()
): MultiMonthComparisonItem[] {
  const months: { year: number; monthIndex: number }[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(anchorYear, anchorMonthIndex - i, 1);
    months.push({ year: d.getFullYear(), monthIndex: d.getMonth() });
  }

  const raw = months.map(({ year, monthIndex }) => {
    const my = getMonthlyProgressSummary(userId, habits, logs, year, monthIndex, todayStr);
    const partner = partnerId
      ? getMonthlyProgressSummary(partnerId, habits, logs, year, monthIndex, todayStr)
      : null;
    return { my, partner };
  });

  return raw.map((item, idx) => {
    const prev = idx > 0 ? raw[idx - 1] : null;
    return {
      year: item.my.year,
      monthIndex: item.my.monthIndex,
      label: item.my.label,
      shortLabel: item.my.shortLabel,
      myAvg: item.my.avgPercentage,
      partnerAvg: item.partner?.avgPercentage ?? 0,
      myDelta: prev ? item.my.avgPercentage - prev.my.avgPercentage : null,
      partnerDelta:
        prev && item.partner && prev.partner
          ? item.partner.avgPercentage - prev.partner.avgPercentage
          : null,
      myCompleted: item.my.totalCompleted,
      partnerCompleted: item.partner?.totalCompleted ?? 0,
      myActiveDays: item.my.activeDays,
      partnerActiveDays: item.partner?.activeDays ?? 0,
    };
  });
}
