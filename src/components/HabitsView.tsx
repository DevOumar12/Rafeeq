import { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Calendar,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Flame,
  ListChecks,
  Plus,
  Trash2,
  TrendingDown,
  TrendingUp,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  calculateHabitStage,
  formatMonthLabel,
  getEffectiveDate,
  getMonthlyProgressSummary,
  getMultiMonthComparison,
  getUserDailyProgress,
} from '../lib/habitEngine';
import { triggerHaptic } from '../lib/hardware';
import { useRafeekStore } from '../store/useRafeekStore';
import type { HabitCategory } from '../types';

const CATEGORY_LABELS: Record<HabitCategory, string> = {
  worship: 'عبادات',
  health: 'صحة ونوم',
  learning: 'تعلم وتطوير',
  personal: 'عادات شخصية',
};

type HabitsTabMode = 'monthly' | 'compare' | 'manage';

function formatArabicFullDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  try {
    const dt = new Date(y, m - 1, d);
    return new Intl.DateTimeFormat('ar-SA', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(dt);
  } catch {
    return isoDate;
  }
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function HabitsView() {
  const {
    user,
    partner,
    habits,
    dailyLogs,
    toggleHabitToday,
    toggleHabitForDate,
    addHabit,
    deleteHabit,
  } = useRafeekStore();

  const today = getEffectiveDate();
  const [todayYear, todayMonth] = today.split('-').map(Number);

  const [viewMode, setViewMode] = useState<HabitsTabMode>('monthly');
  const [viewYear, setViewYear] = useState<number>(todayYear || new Date().getFullYear());
  const [viewMonthIndex, setViewMonthIndex] = useState<number>(
    todayMonth ? todayMonth - 1 : new Date().getMonth()
  );
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [sheetOwner, setSheetOwner] = useState<'me' | 'partner'>('me');

  // Manage tab state
  const [filter, setFilter] = useState<'all' | 'shared' | 'personal'>('all');
  const [showModal, setShowModal] = useState(false);

  // Create habit modal state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<HabitCategory>('health');
  const [targetDays, setTargetDays] = useState(21);
  const [isShared, setIsShared] = useState(true);
  const [allowRestDay, setAllowRestDay] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  const myHabits = useMemo(() => {
    if (!user) return [];
    return habits.filter((h) => h.ownerId === null || h.ownerId === user.id);
  }, [habits, user]);

  const partnerHabits = useMemo(() => {
    if (!partner) return [];
    return habits.filter((h) => h.ownerId === null || h.ownerId === partner.id);
  }, [habits, partner]);

  const activeSheetHabits = sheetOwner === 'me' ? myHabits : partnerHabits;
  const activeSheetUserId = sheetOwner === 'me' ? user?.id ?? '' : partner?.id ?? '';

  // Fast lookup map: `${userId}|${habitId}|${logDate}` -> DailyLog
  const logLookup = useMemo(() => {
    const map = new Map<string, { isCompleted: boolean; isRestDay: boolean; completedAt: string }>();
    for (const l of dailyLogs) {
      if (l.isCompleted || l.isRestDay) {
        map.set(`${l.userId}|${l.habitId}|${l.logDate}`, {
          isCompleted: l.isCompleted,
          isRestDay: Boolean(l.isRestDay),
          completedAt: l.completedAt,
        });
      }
    }
    return map;
  }, [dailyLogs]);

  const formatTimeAr = (iso?: string) => {
    if (!iso) return '';
    try {
      return new Intl.DateTimeFormat('ar-SA', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }).format(new Date(iso));
    } catch {
      return '';
    }
  };

  // Monthly summaries for selected month & previous month
  const myMonthly = useMemo(() => {
    if (!user) return null;
    return getMonthlyProgressSummary(user.id, habits, dailyLogs, viewYear, viewMonthIndex, today);
  }, [user, habits, dailyLogs, viewYear, viewMonthIndex, today]);

  const partnerMonthly = useMemo(() => {
    if (!partner) return null;
    return getMonthlyProgressSummary(partner.id, habits, dailyLogs, viewYear, viewMonthIndex, today);
  }, [partner, habits, dailyLogs, viewYear, viewMonthIndex, today]);

  const prevMonthDate = useMemo(() => new Date(viewYear, viewMonthIndex - 1, 1), [viewYear, viewMonthIndex]);
  const myPrevMonthly = useMemo(() => {
    if (!user) return null;
    return getMonthlyProgressSummary(
      user.id,
      habits,
      dailyLogs,
      prevMonthDate.getFullYear(),
      prevMonthDate.getMonth(),
      today
    );
  }, [user, habits, dailyLogs, prevMonthDate, today]);

  const partnerPrevMonthly = useMemo(() => {
    if (!partner) return null;
    return getMonthlyProgressSummary(
      partner.id,
      habits,
      dailyLogs,
      prevMonthDate.getFullYear(),
      prevMonthDate.getMonth(),
      today
    );
  }, [partner, habits, dailyLogs, prevMonthDate, today]);

  // 6-Month comparison
  const multiMonthData = useMemo(() => {
    if (!user) return [];
    return getMultiMonthComparison(
      user.id,
      partner?.id ?? null,
      habits,
      dailyLogs,
      viewYear,
      viewMonthIndex,
      6,
      today
    );
  }, [user, partner?.id, habits, dailyLogs, viewYear, viewMonthIndex, today]);

  // Day Inspector stats for selectedDate
  const selectedDayMyStats = useMemo(() => {
    if (!user) return { completed: 0, total: 0, percentage: 0 };
    return getUserDailyProgress(user.id, habits, dailyLogs, selectedDate);
  }, [user, habits, dailyLogs, selectedDate]);

  const selectedDayPartnerStats = useMemo(() => {
    if (!partner) return { completed: 0, total: 0, percentage: 0 };
    return getUserDailyProgress(partner.id, habits, dailyLogs, selectedDate);
  }, [partner, habits, dailyLogs, selectedDate]);

  if (!user || !myMonthly) return null;

  const myMonthDelta = myPrevMonthly ? myMonthly.avgPercentage - myPrevMonthly.avgPercentage : null;
  const partnerMonthDelta =
    partnerMonthly && partnerPrevMonthly
      ? partnerMonthly.avgPercentage - partnerPrevMonthly.avgPercentage
      : null;

  const shiftMonth = (delta: number) => {
    triggerHaptic(10);
    const next = new Date(viewYear, viewMonthIndex + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonthIndex(next.getMonth());
  };

  const handleSelectDate = (dateStr: string) => {
    setSelectedDate(dateStr);
    const [y, m] = dateStr.split('-').map(Number);
    if (y && m) {
      setViewYear(y);
      setViewMonthIndex(m - 1);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const err = await addHabit({ title, category, targetDays, isShared, allowRestDay });
    if (err) {
      setFormError(err);
      return;
    }
    setTitle('');
    setTargetDays(21);
    setShowModal(false);
  };

  const filteredManageHabits = habits.filter((h) => {
    if (filter === 'shared') return h.ownerId === null;
    if (filter === 'personal') return h.ownerId === user.id;
    return h.ownerId === null || h.ownerId === user.id;
  });

  const activeSheetMonthly = sheetOwner === 'me' ? myMonthly : partnerMonthly ?? myMonthly;

  return (
    <div className="space-y-4">
      {/* Header + Add Habit Button */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[#1C252C] dark:text-white">
            متتبع العادات الشهري
          </h2>
          <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
            سجّل عاداتك يومياً وقارن تقدمك وتقدم {partner?.fullName ?? 'شريكك'} عبر الأشهر
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic(12);
            setShowModal(true);
          }}
          className="min-h-[44px] px-3.5 rounded-2xl bg-[#A2185B] hover:bg-[#87134B] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-[#A2185B]/25 shrink-0 active:scale-95 transition"
        >
          <Plus className="w-4 h-4" />
          <span>عادة جديدة</span>
        </button>
      </div>

      {/* Mode Switcher Pill Bar */}
      <div className="grid grid-cols-3 gap-1 bg-white dark:bg-[#171E2E] p-1.5 rounded-2xl border border-[#ECEFF4] dark:border-[#232D47] shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
        {(
          [
            ['monthly', 'الجدول الشهري', CalendarDays],
            ['compare', 'مقارنة الأشهر', BarChart3],
            ['manage', 'إدارة العادات', ListChecks],
          ] as const
        ).map(([id, label, Icon]) => {
          const active = viewMode === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                triggerHaptic(8);
                setViewMode(id);
              }}
              className={`min-h-[40px] rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition ${
                active
                  ? 'bg-[#A2185B] text-white shadow-xs'
                  : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#1C252C] dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: MONTHLY SHEET GRID + POINTS CHART + DAY INSPECTOR              */}
      {/* ===================================================================== */}
      {viewMode === 'monthly' && (
        <div className="space-y-4">
          {/* 1. Month Navigator + Monthly Average Comparison Card */}
          <section className="bg-white dark:bg-[#171E2E] rounded-[26px] p-4 shadow-[0_6px_24px_rgba(15,23,42,0.05)] border border-[#ECEFF4] dark:border-[#232D47] space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="w-9 h-9 rounded-xl bg-[#F4F6FA] dark:bg-[#101624] flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] active:scale-95 transition"
                aria-label="الشهر السابق"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              <div className="text-center">
                <h3 className="text-sm font-bold text-[#1C252C] dark:text-white">
                  {formatMonthLabel(viewYear, viewMonthIndex)}
                </h3>
                <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                  مقارنة بشهر {formatMonthLabel(prevMonthDate.getFullYear(), prevMonthDate.getMonth())}
                </p>
              </div>

              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="w-9 h-9 rounded-xl bg-[#F4F6FA] dark:bg-[#101624] flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] active:scale-95 transition"
                aria-label="الشهر التالي"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>

            {/* Dual Monthly KPI Tiles */}
            <div className="grid grid-cols-2 gap-2.5">
              {/* You Monthly KPI */}
              <div className="rounded-2xl bg-[#F4F6FA] dark:bg-[#101624] p-3 text-center">
                <p className="text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8]">
                  متوسطك الشهري
                </p>
                <p className="text-2xl font-extrabold text-[#A2185B] dark:text-[#F279B2] mt-0.5">
                  {myMonthly.avgPercentage}%
                </p>
                <div className="mt-1 flex items-center justify-center gap-1 text-[10px] font-bold">
                  {myMonthDelta !== null && myMonthDelta !== 0 ? (
                    <span
                      className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full ${
                        myMonthDelta > 0
                          ? 'bg-[#16A34A]/12 text-[#16A34A] dark:text-[#4ADE80]'
                          : 'bg-[#E11D48]/12 text-[#E11D48] dark:text-[#FB7185]'
                      }`}
                    >
                      {myMonthDelta > 0 ? (
                        <TrendingUp className="w-3 h-3" />
                      ) : (
                        <TrendingDown className="w-3 h-3" />
                      )}
                      <span>
                        {myMonthDelta > 0 ? `+${myMonthDelta}%` : `${myMonthDelta}%`}
                      </span>
                    </span>
                  ) : (
                    <span className="text-[#94A3B8]">{myMonthly.activeDays} يوم نشط</span>
                  )}
                </div>
              </div>

              {/* Partner Monthly KPI */}
              <div className="rounded-2xl bg-[#F4F6FA] dark:bg-[#101624] p-3 text-center">
                <p className="text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] truncate">
                  متوسط {partner?.fullName ?? 'شريكك'}
                </p>
                <p className="text-2xl font-extrabold text-[#2DAAE1] mt-0.5">
                  {partnerMonthly?.avgPercentage ?? 0}%
                </p>
                <div className="mt-1 flex items-center justify-center gap-1 text-[10px] font-bold">
                  {partnerMonthDelta !== null && partnerMonthDelta !== 0 ? (
                    <span
                      className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full ${
                        partnerMonthDelta > 0
                          ? 'bg-[#16A34A]/12 text-[#16A34A] dark:text-[#4ADE80]'
                          : 'bg-[#E11D48]/12 text-[#E11D48] dark:text-[#FB7185]'
                      }`}
                    >
                      {partnerMonthDelta > 0 ? (
                        <TrendingUp className="w-3 h-3" />
                      ) : (
                        <TrendingDown className="w-3 h-3" />
                      )}
                      <span>
                        {partnerMonthDelta > 0 ? `+${partnerMonthDelta}%` : `${partnerMonthDelta}%`}
                      </span>
                    </span>
                  ) : (
                    <span className="text-[#94A3B8]">
                      {partnerMonthly?.activeDays ?? 0} يوم نشط
                    </span>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* 2. Monthly Habit Grid Sheet (Dopamine Tracker Style — Interactive 1..31 Days!) */}
          <section className="bg-white dark:bg-[#171E2E] rounded-[26px] p-4 shadow-[0_6px_24px_rgba(15,23,42,0.05)] border border-[#ECEFF4] dark:border-[#232D47] space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h3 className="text-sm font-bold text-[#1C252C] dark:text-white">
                  جدول العادات اليومي ({activeSheetMonthly.dailyPoints.length} يوم)
                </h3>
                <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                  {sheetOwner === 'me'
                    ? 'اضغط على أي مربع لتسجيل إنجاز ذلك اليوم • اسحب أفقياً لباقي الأيام'
                    : `عرض إنجازات ${partner?.fullName ?? 'شريكك'} لهذا الشهر`}
                </p>
              </div>

              {/* Switch between My Sheet & Partner's Sheet */}
              {partner && (
                <div className="inline-flex rounded-xl bg-[#F4F6FA] dark:bg-[#101624] p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => setSheetOwner('me')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                      sheetOwner === 'me'
                        ? 'bg-[#A2185B] text-white'
                        : 'text-[#64748B] dark:text-[#94A3B8]'
                    }`}
                  >
                    جدولي
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheetOwner('partner')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                      sheetOwner === 'partner'
                        ? 'bg-[#2DAAE1] text-white'
                        : 'text-[#64748B] dark:text-[#94A3B8]'
                    }`}
                  >
                    {partner.fullName.split(' ')[0]}
                  </button>
                </div>
              )}
            </div>

            {activeSheetHabits.length === 0 ? (
              <div className="rounded-2xl bg-[#F6F8FB] dark:bg-[#101624] border border-dashed border-[#CBD5E1] dark:border-[#2A3550] p-6 text-center space-y-2">
                <p className="text-xs font-bold text-[#475569] dark:text-[#CBD5E1]">
                  لا توجد عادات مضافة بعد
                </p>
                <button
                  type="button"
                  onClick={() => setShowModal(true)}
                  className="px-4 py-2 rounded-xl bg-[#A2185B] text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>أضف أول عادة الآن</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto -mx-1 px-1 pb-1">
                <table className="w-max min-w-full border-separate border-spacing-y-1 border-spacing-x-1">
                  <thead>
                    <tr>
                      <th className="sticky right-0 z-20 bg-white dark:bg-[#171E2E] text-right text-[11px] font-bold text-[#475569] dark:text-[#CBD5E1] pl-3 pr-1 py-1.5 min-w-[122px] max-w-[140px]">
                        العادة
                      </th>
                      {activeSheetMonthly.dailyPoints.map((pt) => {
                        const isToday = pt.date === today;
                        const isSelected = pt.date === selectedDate;
                        return (
                          <th key={pt.date} className="p-0 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic(8);
                                setSelectedDate(pt.date);
                              }}
                              className={`w-7 h-7 rounded-lg text-[10px] font-bold flex items-center justify-center transition ${
                                isSelected
                                  ? 'bg-[#A2185B] text-white shadow-xs'
                                  : isToday
                                    ? 'bg-[#2DAAE1]/20 text-[#1B7EA8] dark:text-[#7AD2F6] ring-1 ring-[#2DAAE1]'
                                    : 'bg-[#F4F6FA] dark:bg-[#101624] text-[#64748B] dark:text-[#94A3B8] hover:bg-[#E2E8F0]'
                              }`}
                              title={`عرض تقرير يوم ${pt.day}`}
                            >
                              {String(pt.day).padStart(2, '0')}
                            </button>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>

                  <tbody>
                    {activeSheetHabits.map((habit) => (
                      <tr key={habit.id}>
                        <td className="sticky right-0 z-10 bg-white dark:bg-[#171E2E] pl-3 pr-1 py-1 min-w-[122px] max-w-[140px]">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                habit.ownerId === null ? 'bg-[#A2185B]' : 'bg-[#2DAAE1]'
                              }`}
                            />
                            <span className="text-[11px] font-bold text-[#1C252C] dark:text-white truncate">
                              {habit.title}
                            </span>
                          </div>
                        </td>

                        {activeSheetMonthly.dailyPoints.map((pt) => {
                          const entry = logLookup.get(`${activeSheetUserId}|${habit.id}|${pt.date}`);
                          const done = Boolean(entry?.isCompleted);
                          const rest = Boolean(entry?.isRestDay);
                          const isFuture = pt.date > today;
                          const canToggle = sheetOwner === 'me' && !isFuture;

                          return (
                            <td key={pt.date} className="p-0 text-center">
                              <button
                                type="button"
                                disabled={!canToggle}
                                onClick={() => {
                                  setSelectedDate(pt.date);
                                  void toggleHabitForDate(habit.id, pt.date);
                                }}
                                className={`w-7 h-7 rounded-lg flex items-center justify-center transition ${
                                  done
                                    ? sheetOwner === 'me'
                                      ? 'bg-[#16A34A] text-white shadow-xs'
                                      : 'bg-[#2DAAE1] text-white shadow-xs'
                                    : rest
                                      ? 'bg-[#2DAAE1]/25 text-[#1B7EA8]'
                                      : isFuture
                                        ? 'bg-[#F8FAFC] dark:bg-[#0E1320] opacity-40 cursor-default'
                                        : 'bg-[#F4F6FA] dark:bg-[#101624] border border-[#E2E8F0] dark:border-[#232D47] hover:border-[#A2185B]/50'
                                }`}
                                aria-label={`${habit.title} - ${pt.date}`}
                              >
                                {done ? (
                                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                                ) : rest ? (
                                  <Coffee className="w-3 h-3" />
                                ) : null}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}

                    {/* Daily Percentage Summary Row (like Total Points row in the sheet) */}
                    <tr>
                      <td className="sticky right-0 z-10 bg-[#F4F6FA] dark:bg-[#101624] rounded-r-xl pl-3 pr-2 py-1.5 text-[11px] font-extrabold text-[#1C252C] dark:text-white">
                        نسبة اليوم %
                      </td>
                      {activeSheetMonthly.dailyPoints.map((pt) => {
                        const isFuture = pt.date > today;
                        const pctColor =
                          isFuture || pt.completed === 0
                            ? 'text-[#94A3B8] bg-[#F8FAFC] dark:bg-[#0E1320]'
                            : pt.percentage >= 80
                              ? 'text-[#16A34A] dark:text-[#4ADE80] bg-[#16A34A]/12'
                              : pt.percentage >= 50
                                ? 'text-[#A2185B] dark:text-[#F279B2] bg-[#A2185B]/12'
                                : 'text-[#D97706] dark:text-[#FBBF24] bg-[#F59E0B]/12';

                        return (
                          <td key={pt.date} className="p-0 text-center">
                            <button
                              type="button"
                              onClick={() => setSelectedDate(pt.date)}
                              className={`w-7 h-7 rounded-lg text-[9px] font-extrabold flex items-center justify-center ${pctColor}`}
                            >
                              {isFuture ? '·' : `${pt.percentage}`}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* 3. Daily Progress Chart (Points Chart — You vs Partner across the Month) */}
          <section className="bg-white dark:bg-[#171E2E] rounded-[26px] p-4 shadow-[0_6px_24px_rgba(15,23,42,0.05)] border border-[#ECEFF4] dark:border-[#232D47] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#1C252C] dark:text-white">
                  مخطط الإنجاز اليومي خلال الشهر
                </h3>
                <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                  اضغط على أي يوم لمعاينة تفاصيله أدناه
                </p>
              </div>
              <div className="flex items-center gap-2.5 text-[10px] font-bold shrink-0">
                <span className="inline-flex items-center gap-1 text-[#A2185B] dark:text-[#F279B2]">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#A2185B]" />
                  <span>أنت</span>
                </span>
                {partner && (
                  <span className="inline-flex items-center gap-1 text-[#2DAAE1]">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#2DAAE1]" />
                    <span>{partner.fullName.split(' ')[0]}</span>
                  </span>
                )}
              </div>
            </div>

            <div className="overflow-x-auto pb-1">
              <div className="flex items-end gap-1.5 h-28 min-w-max px-1 pt-3 border-b border-[#F1F5F9] dark:border-[#232D47]">
                {myMonthly.dailyPoints.map((pt, idx) => {
                  const pPt = partnerMonthly?.dailyPoints[idx];
                  const isSelected = pt.date === selectedDate;
                  return (
                    <button
                      key={pt.date}
                      type="button"
                      onClick={() => {
                        triggerHaptic(8);
                        setSelectedDate(pt.date);
                      }}
                      className={`flex flex-col items-center gap-1 px-0.5 rounded-lg transition ${
                        isSelected ? 'bg-[#A2185B]/10 ring-1 ring-[#A2185B]/40' : ''
                      }`}
                    >
                      <div className="flex items-end gap-0.5 h-20">
                        <span
                          style={{ height: `${Math.max(4, Math.round((pt.percentage / 100) * 76))}px` }}
                          className={`w-2 rounded-t-sm transition-all ${
                            pt.percentage > 0
                              ? 'bg-[#A2185B]'
                              : 'bg-[#E2E8F0] dark:bg-[#232D47]'
                          }`}
                          title={`أنت (${pt.day}): ${pt.percentage}%`}
                        />
                        {partner && (
                          <span
                            style={{
                              height: `${Math.max(4, Math.round(((pPt?.percentage ?? 0) / 100) * 76))}px`,
                            }}
                            className={`w-2 rounded-t-sm transition-all ${
                              (pPt?.percentage ?? 0) > 0
                                ? 'bg-[#2DAAE1]'
                                : 'bg-[#E2E8F0] dark:bg-[#232D47]'
                            }`}
                            title={`${partner.fullName} (${pt.day}): ${pPt?.percentage ?? 0}%`}
                          />
                        )}
                      </div>
                      <span
                        className={`text-[9px] font-bold ${
                          isSelected
                            ? 'text-[#A2185B] dark:text-[#F279B2]'
                            : 'text-[#94A3B8]'
                        }`}
                      >
                        {pt.day}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 4. Day Inspector Widget (Return to ANY past day & see You vs Partner!) */}
          <section className="bg-white dark:bg-[#171E2E] rounded-[26px] p-4 shadow-[0_6px_24px_rgba(15,23,42,0.05)] border border-[#ECEFF4] dark:border-[#232D47] space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-9 h-9 rounded-2xl bg-[#A2185B]/10 text-[#A2185B] dark:text-[#F279B2] flex items-center justify-center shrink-0">
                  <Calendar className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-[#1C252C] dark:text-white truncate">
                    {formatArabicFullDate(selectedDate)}
                  </h3>
                  <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                    {selectedDate === today ? 'اليوم الحالي' : 'سجل محفوظ — يمكنك المراجعة أو التعديل'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleSelectDate(shiftIsoDate(selectedDate, -1))}
                  className="w-8 h-8 rounded-xl bg-[#F4F6FA] dark:bg-[#101624] flex items-center justify-center text-[#475569] dark:text-[#CBD5E1]"
                  aria-label="اليوم السابق"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <input
                  type="date"
                  max={today}
                  value={selectedDate}
                  onChange={(e) => {
                    if (e.target.value) handleSelectDate(e.target.value);
                  }}
                  className="h-8 px-2 rounded-xl bg-[#F4F6FA] dark:bg-[#101624] text-[10px] font-bold text-[#334155] dark:text-[#E2E8F0] border border-[#E2E8F0] dark:border-[#232D47]"
                  aria-label="اختيار تاريخ محدد"
                />
                <button
                  type="button"
                  disabled={selectedDate >= today}
                  onClick={() => handleSelectDate(shiftIsoDate(selectedDate, 1))}
                  className="w-8 h-8 rounded-xl bg-[#F4F6FA] dark:bg-[#101624] disabled:opacity-40 flex items-center justify-center text-[#475569] dark:text-[#CBD5E1]"
                  aria-label="اليوم التالي"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Day Inspector Side-by-Side Progress */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-[#F4F6FA] dark:bg-[#101624] p-3">
                <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                  <span className="text-[#475569] dark:text-[#CBD5E1]">إنجازك</span>
                  <span className="text-[#A2185B] dark:text-[#F279B2]">
                    {selectedDayMyStats.percentage}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#E2E8F0] dark:bg-[#1E293B] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#A2185B] transition-all duration-300"
                    style={{ width: `${selectedDayMyStats.percentage}%` }}
                  />
                </div>
                <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8] mt-1">
                  {selectedDayMyStats.completed} / {selectedDayMyStats.total} عادات
                </p>
              </div>

              <div className="rounded-2xl bg-[#F4F6FA] dark:bg-[#101624] p-3">
                <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                  <span className="text-[#475569] dark:text-[#CBD5E1] truncate">
                    {partner?.fullName ?? 'شريكك'}
                  </span>
                  <span className="text-[#2DAAE1]">{selectedDayPartnerStats.percentage}%</span>
                </div>
                <div className="h-2 rounded-full bg-[#E2E8F0] dark:bg-[#1E293B] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#2DAAE1] transition-all duration-300"
                    style={{ width: `${selectedDayPartnerStats.percentage}%` }}
                  />
                </div>
                <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8] mt-1">
                  {selectedDayPartnerStats.completed} / {selectedDayPartnerStats.total} عادات
                </p>
              </div>
            </div>

            {/* Habits Checklist for Selected Day */}
            {myHabits.length > 0 && (
              <div className="divide-y divide-[#F1F5F9] dark:divide-[#232D47]">
                {myHabits.map((habit) => {
                  const myEntry = logLookup.get(`${user.id}|${habit.id}|${selectedDate}`);
                  const partnerEntry = partner
                    ? logLookup.get(`${partner.id}|${habit.id}|${selectedDate}`)
                    : undefined;
                  const myDone = Boolean(myEntry?.isCompleted);
                  const partnerDone = Boolean(partnerEntry?.isCompleted);

                  return (
                    <div key={habit.id} className="py-2.5 first:pt-0.5 last:pb-0.5 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={selectedDate > today}
                        onClick={() => void toggleHabitForDate(habit.id, selectedDate)}
                        className="flex items-center gap-2.5 min-w-0 text-right flex-1"
                      >
                        <span
                          className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition ${
                            myDone
                              ? 'bg-[#16A34A]/15 text-[#16A34A] dark:text-[#4ADE80]'
                              : 'bg-[#F4F6FA] dark:bg-[#101624] border border-[#E2E8F0] dark:border-[#232D47] text-transparent'
                          }`}
                        >
                          <Check className="w-4 h-4 stroke-[2.8]" />
                        </span>
                        <div className="min-w-0">
                          <span
                            className={`text-xs font-bold truncate block ${
                              myDone
                                ? 'text-[#94A3B8] line-through'
                                : 'text-[#1C252C] dark:text-white'
                            }`}
                          >
                            {habit.title}
                          </span>
                          {myDone && myEntry?.completedAt && (
                            <span className="text-[10px] text-[#16A34A] dark:text-[#4ADE80] font-semibold">
                              أنجزتها • {formatTimeAr(myEntry.completedAt)}
                            </span>
                          )}
                        </div>
                      </button>

                      {partner && habit.ownerId === null && (
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                            partnerDone
                              ? 'bg-[#2DAAE1]/15 text-[#1B7EA8] dark:text-[#7AD2F6]'
                              : 'bg-[#F4F6FA] dark:bg-[#101624] text-[#94A3B8]'
                          }`}
                        >
                          {partnerDone
                            ? `✓ ${partner.fullName.split(' ')[0]} • ${formatTimeAr(partnerEntry?.completedAt)}`
                            : 'لم ينجز'}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: MONTH-OVER-MONTH COMPARISON (LAST 6 MONTHS)                    */}
      {/* ===================================================================== */}
      {viewMode === 'compare' && (
        <div className="space-y-4">
          {/* 6-Month Visual Bar Chart */}
          <section className="bg-white dark:bg-[#171E2E] rounded-[26px] p-4.5 shadow-[0_6px_24px_rgba(15,23,42,0.05)] border border-[#ECEFF4] dark:border-[#232D47] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#1C252C] dark:text-white">
                  مقارنة التقدم بين الأشهر
                </h3>
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                  آخر 6 أشهر لك ولـ {partner?.fullName ?? 'شريكك'}
                </p>
              </div>
              <div className="flex items-center gap-2.5 text-[10px] font-bold">
                <span className="inline-flex items-center gap-1 text-[#A2185B] dark:text-[#F279B2]">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#A2185B]" />
                  <span>أنت</span>
                </span>
                {partner && (
                  <span className="inline-flex items-center gap-1 text-[#2DAAE1]">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#2DAAE1]" />
                    <span>{partner.fullName.split(' ')[0]}</span>
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-6 gap-2 items-end h-40 pt-4 border-b border-[#F1F5F9] dark:border-[#232D47]">
              {multiMonthData.map((m) => (
                <button
                  key={`${m.year}-${m.monthIndex}`}
                  type="button"
                  onClick={() => {
                    triggerHaptic(10);
                    setViewYear(m.year);
                    setViewMonthIndex(m.monthIndex);
                    setViewMode('monthly');
                  }}
                  className="flex flex-col items-center gap-1.5 group"
                >
                  <div className="flex items-end justify-center gap-1 h-28 w-full">
                    <div className="flex flex-col items-center gap-0.5">
                      <span className="text-[9px] font-bold text-[#A2185B] dark:text-[#F279B2]">
                        {m.myAvg}%
                      </span>
                      <span
                        style={{ height: `${Math.max(8, Math.round((m.myAvg / 100) * 90))}px` }}
                        className="w-3.5 rounded-t-md bg-gradient-to-t from-[#A2185B] to-[#C42573] transition-all group-hover:opacity-85"
                      />
                    </div>
                    {partner && (
                      <div className="flex flex-col items-center gap-0.5">
                        <span className="text-[9px] font-bold text-[#2DAAE1]">{m.partnerAvg}%</span>
                        <span
                          style={{
                            height: `${Math.max(8, Math.round((m.partnerAvg / 100) * 90))}px`,
                          }}
                          className="w-3.5 rounded-t-md bg-gradient-to-t from-[#2DAAE1] to-[#60C5F1] transition-all group-hover:opacity-85"
                        />
                      </div>
                    )}
                  </div>
                  <span className="text-[10px] font-bold text-[#64748B] dark:text-[#94A3B8] truncate max-w-full">
                    {m.shortLabel}
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* Month-by-Month Detailed Breakdown List */}
          <section className="bg-white dark:bg-[#171E2E] rounded-[26px] p-4.5 shadow-[0_6px_24px_rgba(15,23,42,0.05)] border border-[#ECEFF4] dark:border-[#232D47] space-y-2">
            <h3 className="text-sm font-bold text-[#1C252C] dark:text-white mb-2">
              سجل الأشهر التفصيلي
            </h3>
            <div className="divide-y divide-[#F1F5F9] dark:divide-[#232D47]">
              {[...multiMonthData].reverse().map((m) => (
                <button
                  key={`${m.year}-${m.monthIndex}`}
                  type="button"
                  onClick={() => {
                    triggerHaptic(10);
                    setViewYear(m.year);
                    setViewMonthIndex(m.monthIndex);
                    setViewMode('monthly');
                  }}
                  className="w-full py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3 text-right hover:opacity-85 transition"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#1C252C] dark:text-white">{m.label}</p>
                    <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                      أنجزت {m.myCompleted} عادة ({m.myActiveDays} يوم نشط)
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-left">
                      <span className="text-xs font-extrabold text-[#A2185B] dark:text-[#F279B2] block">
                        أنت {m.myAvg}%
                      </span>
                      {m.myDelta !== null && m.myDelta !== 0 && (
                        <span
                          className={`text-[10px] font-bold ${
                            m.myDelta > 0 ? 'text-[#16A34A]' : 'text-[#E11D48]'
                          }`}
                        >
                          {m.myDelta > 0 ? `▲ +${m.myDelta}%` : `▼ ${m.myDelta}%`}
                        </span>
                      )}
                    </div>

                    {partner && (
                      <div className="text-left border-r border-[#E2E8F0] dark:border-[#232D47] pr-2">
                        <span className="text-xs font-extrabold text-[#2DAAE1] block">
                          {partner.fullName.split(' ')[0]} {m.partnerAvg}%
                        </span>
                        {m.partnerDelta !== null && m.partnerDelta !== 0 && (
                          <span
                            className={`text-[10px] font-bold ${
                              m.partnerDelta > 0 ? 'text-[#16A34A]' : 'text-[#E11D48]'
                            }`}
                          >
                            {m.partnerDelta > 0 ? `▲ +${m.partnerDelta}%` : `▼ ${m.partnerDelta}%`}
                          </span>
                        )}
                      </div>
                    )}

                    <ChevronLeft className="w-4 h-4 text-[#94A3B8]" />
                  </div>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: MANAGE HABITS (21/66 STREAKS, REST DAYS, ADD/DELETE)           */}
      {/* ===================================================================== */}
      {viewMode === 'manage' && (
        <div className="space-y-3">
          {/* Filter Tabs */}
          <div className="grid grid-cols-3 gap-1.5 bg-white dark:bg-[#171E2E] p-1 rounded-2xl border border-[#ECEFF4] dark:border-[#232D47]">
            {(
              [
                ['all', 'الكل'],
                ['shared', 'مشتركة'],
                ['personal', 'شخصية'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`min-h-[38px] rounded-xl text-xs font-bold transition ${
                  filter === id
                    ? 'bg-[#A2185B] text-white'
                    : 'text-[#64748B] dark:text-[#94A3B8]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {filteredManageHabits.map((habit) => {
              const stage = calculateHabitStage(habit.currentStreak);
              const todayEntry = logLookup.get(`${user.id}|${habit.id}|${today}`);
              const isDone = Boolean(todayEntry?.isCompleted);
              const isRest = Boolean(todayEntry?.isRestDay);

              return (
                <div
                  key={habit.id}
                  className="bg-white dark:bg-[#171E2E] rounded-[24px] p-4 shadow-[0_6px_24px_rgba(15,23,42,0.05)] border border-[#ECEFF4] dark:border-[#232D47] space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => void toggleHabitToday(habit.id)}
                        className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition ${
                          isDone
                            ? 'bg-[#16A34A] text-white'
                            : isRest
                              ? 'bg-[#2DAAE1]/20 text-[#1B7EA8]'
                              : 'bg-[#F4F6FA] dark:bg-[#101624] border border-[#E2E8F0] dark:border-[#232D47]'
                        }`}
                        aria-label={`إتمام ${habit.title}`}
                      >
                        {isDone ? (
                          <Check className="w-5 h-5" />
                        ) : isRest ? (
                          <Coffee className="w-5 h-5" />
                        ) : null}
                      </button>

                      <div className="min-w-0">
                        <h3 className="text-sm font-bold truncate">{habit.title}</h3>
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                          <span className="text-[11px] px-2 py-0.5 rounded-md bg-[#F4F6FA] dark:bg-[#101624] text-[#64748B] dark:text-[#94A3B8]">
                            {CATEGORY_LABELS[habit.category]}
                          </span>
                          <span className="text-[11px] inline-flex items-center gap-1 text-[#64748B] dark:text-[#94A3B8]">
                            {habit.ownerId === null ? (
                              <>
                                <Users className="w-3 h-3 text-[#A2185B]" />
                                <span>مشترك</span>
                              </>
                            ) : (
                              <>
                                <User className="w-3 h-3 text-[#2DAAE1]" />
                                <span>شخصي</span>
                              </>
                            )}
                          </span>
                        </div>
                      </div>
                    </div>

                    {!habit.linkedAdhkar && (
                      <button
                        type="button"
                        onClick={() => void deleteHabit(habit.id)}
                        className="p-2 text-[#94A3B8] hover:text-[#E11D48]"
                        aria-label={`حذف ${habit.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* 21 / 66 Days Progress Bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1 font-bold text-[#A2185B] dark:text-[#F279B2]">
                        {stage.reached66 ? (
                          <Award className="w-4 h-4 text-[#2DAAE1]" />
                        ) : (
                          <Flame className="w-4 h-4 text-[#2DAAE1] fill-current" />
                        )}
                        <span>{stage.stageLabel}</span>
                      </span>
                      <span className="text-[#64748B] dark:text-[#94A3B8] font-semibold">
                        {habit.currentStreak} يوم ({stage.progressPercent}%)
                      </span>
                    </div>

                    <div className="h-2 w-full rounded-full bg-[#F1F5F9] dark:bg-[#101624] overflow-hidden relative">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          stage.reached66 ? 'bg-[#2DAAE1]' : 'bg-[#A2185B]'
                        }`}
                        style={{ width: `${stage.progressPercent}%` }}
                      />
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-[#2DAAE1]"
                        style={{ right: '31.8%' }}
                      />
                    </div>
                  </div>

                  {habit.allowRestDay && !isDone && (
                    <div className="pt-0.5 flex justify-end">
                      <button
                        type="button"
                        onClick={() => void toggleHabitToday(habit.id, true)}
                        className="text-[11px] font-semibold text-[#1B7EA8] dark:text-[#7AD2F6] bg-[#2DAAE1]/12 px-3 py-1.5 rounded-xl inline-flex items-center gap-1"
                      >
                        <Coffee className="w-3.5 h-3.5" />
                        <span>{isRest ? 'إلغاء يوم الراحة' : 'تفعيل يوم راحة مرن'}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Create Habit Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-[#0F1423]/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
          onClick={() => setShowModal(false)}
        >
          <form
            onSubmit={handleCreate}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#171E2E] rounded-[28px] p-6 shadow-2xl border border-[#ECEFF4] dark:border-[#232D47] space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">إضافة عادة أو هدف جديد</h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="w-8 h-8 rounded-xl bg-[#F4F6FA] dark:bg-[#101624] flex items-center justify-center text-[#64748B]"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#475569] dark:text-[#CBD5E1] mb-1.5">
                اسم العادة
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: المشي 25 دقيقة، النوم قبل 12، شرب 3 لتر ماء..."
                className="w-full min-h-[48px] px-3.5 rounded-2xl bg-[#F4F6FA] dark:bg-[#101624] border border-[#E2E8F0] dark:border-[#232D47] text-sm focus:outline-none focus:border-[#A2185B]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#475569] dark:text-[#CBD5E1] mb-1.5">
                  التصنيف
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as HabitCategory)}
                  className="w-full min-h-[48px] px-3 rounded-2xl bg-[#F4F6FA] dark:bg-[#101624] border border-[#E2E8F0] dark:border-[#232D47] text-sm"
                >
                  <option value="worship">عبادات</option>
                  <option value="health">صحة ونوم</option>
                  <option value="learning">تعلم وتطوير</option>
                  <option value="personal">عادات شخصية</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#475569] dark:text-[#CBD5E1] mb-1.5">
                  هدف الترسيخ
                </label>
                <select
                  value={targetDays}
                  onChange={(e) => setTargetDays(Number(e.target.value))}
                  className="w-full min-h-[48px] px-3 rounded-2xl bg-[#F4F6FA] dark:bg-[#101624] border border-[#E2E8F0] dark:border-[#232D47] text-sm"
                >
                  <option value={21}>21 يوماً (تأسيس)</option>
                  <option value={66}>66 يوماً (ترسيخ)</option>
                  <option value={90}>90 يوماً (إتقان)</option>
                </select>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center justify-between p-3 rounded-2xl bg-[#F4F6FA] dark:bg-[#101624] cursor-pointer">
                <span className="text-xs font-bold">عادة مشتركة بينك وبين شريكك</span>
                <input
                  type="checkbox"
                  checked={isShared}
                  onChange={(e) => setIsShared(e.target.checked)}
                  className="w-5 h-5 accent-[#A2185B]"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-2xl bg-[#F4F6FA] dark:bg-[#101624] cursor-pointer">
                <span className="text-xs font-bold">السماح بيوم راحة مرن دون تصفير السلسلة</span>
                <input
                  type="checkbox"
                  checked={allowRestDay}
                  onChange={(e) => setAllowRestDay(e.target.checked)}
                  className="w-5 h-5 accent-[#A2185B]"
                />
              </label>
            </div>

            {formError && (
              <p className="text-xs text-[#E11D48] bg-[#E11D48]/10 p-2.5 rounded-xl">{formError}</p>
            )}

            <button
              type="submit"
              className="w-full min-h-[48px] rounded-2xl bg-[#A2185B] hover:bg-[#87134B] text-white text-sm font-bold shadow-md shadow-[#A2185B]/25"
            >
              حفظ العادة في الجدول
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
