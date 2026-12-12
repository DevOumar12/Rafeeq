import { useState, type ReactNode } from 'react';
import {
  BookHeart,
  BookOpen,
  Check,
  ChevronLeft,
  Clock,
  Eye,
  EyeOff,
  Flame,
  Gamepad2,
  Heart,
  ListChecks,
  Moon,
  Sparkles,
  Sun,
  Sunset,
  Target,
  Zap,
} from 'lucide-react';
import { calculateHabitStage, getEffectiveDate, getUserDailyProgress } from '../lib/habitEngine';
import { useRafeekStore } from '../store/useRafeekStore';
import type { AdhkarGroupId } from '../types';
import { PwaInstallBanner } from './PwaInstallBanner';

interface TodayViewProps {
  onOpenCheerModal: () => void;
  onJumpToAdhkar: (group: AdhkarGroupId) => void;
  onOpenMushaf: () => void;
  onOpenGames: () => void;
}

type WidgetKey = 'quick' | 'partnerFeed' | 'worship' | 'habits';
const HIDDEN_WIDGETS_KEY = 'rafeek_hidden_widgets_v1';

function formatTimeAr(iso?: string): string {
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
}

function WidgetCard({
  title,
  icon,
  iconBgClass,
  collapsed,
  onToggleCollapse,
  children,
}: {
  title: string;
  icon: ReactNode;
  iconBgClass: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  children: ReactNode;
}) {
  return (
    <section className="bg-white dark:bg-[#171E2E] rounded-[26px] p-4.5 shadow-[0_6px_24px_rgba(15,23,42,0.05)] dark:shadow-[0_6px_24px_rgba(0,0,0,0.3)] border border-[#ECEFF4] dark:border-[#232D47] transition">
      <div className={`flex items-center justify-between gap-2 ${collapsed ? '' : 'mb-4'}`}>
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${iconBgClass}`}
          >
            {icon}
          </span>
          <h2 className="text-[15px] font-bold text-[#1C252C] dark:text-white truncate">
            {title}
          </h2>
        </div>

        <button
          type="button"
          onClick={onToggleCollapse}
          className="w-9 h-9 rounded-xl flex items-center justify-center text-[#94A3B8] hover:text-[#475569] dark:text-[#7E8BA3] dark:hover:text-white hover:bg-[#F5F7FA] dark:hover:bg-[#1F293D] transition shrink-0"
          aria-label={collapsed ? `إظهار ${title}` : `إخفاء ${title}`}
          title={collapsed ? 'إظهار الودجت' : 'إخفاء الودجت'}
        >
          {collapsed ? <Eye className="w-[18px] h-[18px]" /> : <EyeOff className="w-[18px] h-[18px]" />}
        </button>
      </div>

      {!collapsed && children}
    </section>
  );
}

export function TodayView({
  onOpenCheerModal,
  onJumpToAdhkar,
  onOpenMushaf,
  onOpenGames,
}: TodayViewProps) {
  const { user, partner, habits, dailyLogs, quranWird, cheers, toggleHabitToday } =
    useRafeekStore();

  const [hiddenWidgets, setHiddenWidgets] = useState<Record<WidgetKey, boolean>>(() => {
    try {
      const raw = localStorage.getItem(HIDDEN_WIDGETS_KEY);
      if (raw) return JSON.parse(raw) as Record<WidgetKey, boolean>;
    } catch {
      // ignore
    }
    return { quick: false, partnerFeed: false, worship: false, habits: false };
  });

  const toggleWidget = (key: WidgetKey) => {
    setHiddenWidgets((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(HIDDEN_WIDGETS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const today = getEffectiveDate();
  if (!user) return null;

  const myProgress = getUserDailyProgress(user.id, habits, dailyLogs, today);
  const partnerProgress = partner
    ? getUserDailyProgress(partner.id, habits, dailyLogs, today)
    : { completed: 0, total: 0, percentage: 0 };

  const getTodayLog = (habitId: string, uid: string) =>
    dailyLogs.find(
      (l) =>
        l.habitId === habitId &&
        l.userId === uid &&
        l.logDate === today &&
        (l.isCompleted || l.isRestDay)
    );

  // Live list of habits completed by partner today (sorted newest first, with exact timestamp!)
  const partnerCompletedToday = partner
    ? dailyLogs
        .filter((l) => l.userId === partner.id && l.logDate === today && l.isCompleted)
        .map((log) => ({
          log,
          habit: habits.find((h) => h.id === log.habitId),
        }))
        .filter((item) => Boolean(item.habit))
        .sort((a, b) => b.log.completedAt.localeCompare(a.log.completedAt))
    : [];

  const worshipHabits = habits.filter((h) => h.category === 'worship');
  const otherHabits = habits.filter(
    (h) => h.category !== 'worship' && (h.ownerId === null || h.ownerId === user.id)
  );
  const latestIncomingCheer = cheers.find((c) => c.senderId !== user.id);

  return (
    <div className="space-y-4">
      <PwaInstallBanner />

      {/* Latest Incoming Cheer Pill */}
      {latestIncomingCheer && (
        <div className="bg-white dark:bg-[#171E2E] rounded-[22px] px-4 py-3 shadow-[0_4px_18px_rgba(15,23,42,0.04)] border border-[#2DAAE1]/30 flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-[#2DAAE1]/12 text-[#2DAAE1] flex items-center justify-center shrink-0">
            <Heart className="w-4 h-4 fill-current" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-[#1B7EA8] dark:text-[#7AD2F6]">
              تشجيع من {latestIncomingCheer.senderName}
            </p>
            <p className="text-xs text-[#475569] dark:text-[#CBD5E1] truncate">
              {latestIncomingCheer.message}
            </p>
          </div>
        </div>
      )}

      {/* 1. Top Dual Summary Widget Card (You vs Partner) */}
      <section className="bg-white dark:bg-[#171E2E] rounded-[26px] p-4 shadow-[0_6px_24px_rgba(15,23,42,0.05)] dark:shadow-[0_6px_24px_rgba(0,0,0,0.3)] border border-[#ECEFF4] dark:border-[#232D47]">
        <div className="grid grid-cols-2 gap-3">
          {/* You Metric Tile */}
          <div className="rounded-2xl bg-[#F4F6FA] dark:bg-[#101624] px-3.5 py-3.5 flex flex-col justify-between text-center">
            <span className="text-[22px] font-bold text-[#A2185B] dark:text-[#F279B2] leading-tight">
              {myProgress.percentage}%
            </span>
            <span className="text-xs font-bold text-[#334155] dark:text-[#E2E8F0] mt-1">
              إنجازك اليوم
            </span>
            <div className="h-1.5 w-full rounded-full bg-[#E2E8F0] dark:bg-[#1E293B] overflow-hidden mt-2.5">
              <div
                className="h-full rounded-full bg-[#A2185B] transition-all duration-500"
                style={{ width: `${myProgress.percentage}%` }}
              />
            </div>
            <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-1.5">
              {myProgress.completed} / {myProgress.total} أهداف
            </p>
          </div>

          {/* Partner Metric Tile */}
          <div className="rounded-2xl bg-[#F4F6FA] dark:bg-[#101624] px-3.5 py-3.5 flex flex-col justify-between text-center">
            <span className="text-[22px] font-bold text-[#2DAAE1] leading-tight">
              {partnerProgress.percentage}%
            </span>
            <span className="text-xs font-bold text-[#334155] dark:text-[#E2E8F0] mt-1 truncate">
              {partner?.fullName ?? 'شريكك'}
            </span>
            <div className="h-1.5 w-full rounded-full bg-[#E2E8F0] dark:bg-[#1E293B] overflow-hidden mt-2.5">
              <div
                className="h-full rounded-full bg-[#2DAAE1] transition-all duration-500"
                style={{ width: `${partnerProgress.percentage}%` }}
              />
            </div>
            <button
              type="button"
              onClick={onOpenCheerModal}
              className="mt-2 min-h-[28px] px-2.5 rounded-xl bg-white dark:bg-[#171E2E] border border-[#E2E8F0] dark:border-[#2A3550] text-[11px] font-bold text-[#A2185B] dark:text-[#F279B2] inline-flex items-center justify-center gap-1 hover:border-[#A2185B]/40 transition"
            >
              <Sparkles className="w-3 h-3" />
              <span>إرسال تشجيع</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. Quick Access Widget ("وصول سريع" — 3 Dashed Tiles) */}
      <WidgetCard
        title="وصول سريع"
        icon={<Zap className="w-5 h-5" />}
        iconBgClass="bg-[#A2185B]/10 text-[#A2185B] dark:bg-[#A2185B]/20 dark:text-[#F279B2]"
        collapsed={hiddenWidgets.quick}
        onToggleCollapse={() => toggleWidget('quick')}
      >
        <div className="grid grid-cols-3 gap-2.5">
          {/* Featured Tile: Mushaf */}
          <button
            type="button"
            onClick={onOpenMushaf}
            className="rounded-2xl bg-[#A2185B]/[0.04] dark:bg-[#A2185B]/10 border border-dashed border-[#A2185B]/40 py-4 px-2 flex flex-col items-center justify-center gap-2 text-center active:scale-[0.98] transition"
          >
            <span className="w-11 h-11 rounded-full bg-[#A2185B]/12 dark:bg-[#A2185B]/25 text-[#A2185B] dark:text-[#F279B2] flex items-center justify-center">
              <BookOpen className="w-5 h-5" />
            </span>
            <div className="leading-tight">
              <p className="text-xs font-bold text-[#A2185B] dark:text-[#F279B2]">المصحف</p>
              <p className="text-[10px] font-semibold text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                صفحة {quranWird.currentPage}
              </p>
            </div>
          </button>

          {/* Tile 2: Daily Adhkar */}
          <button
            type="button"
            onClick={() => onJumpToAdhkar('morning')}
            className="rounded-2xl bg-[#F6F8FB] dark:bg-[#101624] border border-dashed border-[#CBD5E1] dark:border-[#2A3550] py-4 px-2 flex flex-col items-center justify-center gap-2 text-center active:scale-[0.98] transition"
          >
            <span className="w-11 h-11 rounded-full bg-[#E2E8F0]/75 dark:bg-white/10 text-[#475569] dark:text-[#CBD5E1] flex items-center justify-center">
              <BookHeart className="w-5 h-5" />
            </span>
            <div className="leading-tight">
              <p className="text-xs font-bold text-[#334155] dark:text-[#E2E8F0]">الأذكار</p>
              <p className="text-[10px] font-semibold text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                اليومية
              </p>
            </div>
          </button>

          {/* Tile 3: Six Game */}
          <button
            type="button"
            onClick={onOpenGames}
            className="rounded-2xl bg-[#F6F8FB] dark:bg-[#101624] border border-dashed border-[#CBD5E1] dark:border-[#2A3550] py-4 px-2 flex flex-col items-center justify-center gap-2 text-center active:scale-[0.98] transition"
          >
            <span className="w-11 h-11 rounded-full bg-[#E2E8F0]/75 dark:bg-white/10 text-[#475569] dark:text-[#CBD5E1] flex items-center justify-center">
              <Gamepad2 className="w-5 h-5" />
            </span>
            <div className="leading-tight">
              <p className="text-xs font-bold text-[#334155] dark:text-[#E2E8F0]">لعبة سيس</p>
              <p className="text-[10px] font-semibold text-[#2DAAE1] mt-0.5">أونلاين</p>
            </div>
          </button>
        </div>
      </WidgetCard>

      {/* 2.5 Partner Live Completed Habits Today (with Exact Timestamp!) */}
      {partner && (
        <WidgetCard
          title={`إنجازات ${partner.fullName.split(' ')[0]} اليوم`}
          icon={<Clock className="w-5 h-5" />}
          iconBgClass="bg-[#2DAAE1]/12 text-[#2DAAE1] dark:bg-[#2DAAE1]/20 dark:text-[#7AD2F6]"
          collapsed={Boolean(hiddenWidgets.partnerFeed)}
          onToggleCollapse={() => toggleWidget('partnerFeed')}
        >
          {partnerCompletedToday.length === 0 ? (
            <div className="rounded-2xl bg-[#F6F8FB] dark:bg-[#101624] border border-dashed border-[#CBD5E1] dark:border-[#2A3550] px-4 py-3.5 flex items-center justify-between gap-2">
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                لم يسجّل {partner.fullName.split(' ')[0]} إنجازاً اليوم بعد — يظهر هنا فوراً مع التوقيت 🌿
              </p>
              <button
                type="button"
                onClick={onOpenCheerModal}
                className="px-3 py-1.5 rounded-xl bg-[#A2185B]/10 text-[#A2185B] dark:text-[#F279B2] text-[11px] font-bold shrink-0"
              >
                تشجيع 💛
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#F1F5F9] dark:divide-[#232D47]">
              {partnerCompletedToday.map(({ log, habit }) => (
                <div
                  key={log.id}
                  className="py-2.5 first:pt-0.5 last:pb-0.5 flex items-center justify-between gap-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-9 h-9 rounded-full bg-[#2DAAE1]/15 text-[#2DAAE1] flex items-center justify-center shrink-0">
                      <Check className="w-4 h-4 stroke-[2.8]" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] font-bold text-[#1C252C] dark:text-white truncate">
                        {habit!.title}
                      </p>
                      <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                        أنجزها {partner.fullName.split(' ')[0]} اليوم
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#16A34A]/10 text-[#16A34A] dark:text-[#4ADE80] text-[11px] font-bold shrink-0">
                    <Clock className="w-3 h-3" />
                    <span>{formatTimeAr(log.completedAt)}</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </WidgetCard>
      )}

      {/* 3. Daily Worship List Widget (Clean Divider Style) */}
      <WidgetCard
        title="العبادات اليومية"
        icon={<ListChecks className="w-5 h-5" />}
        iconBgClass="bg-[#2DAAE1]/12 text-[#2DAAE1] dark:bg-[#2DAAE1]/20 dark:text-[#7AD2F6]"
        collapsed={hiddenWidgets.worship}
        onToggleCollapse={() => toggleWidget('worship')}
      >
        <div className="divide-y divide-[#F1F5F9] dark:divide-[#232D47]">
          {worshipHabits.map((habit) => {
            const myLog = getTodayLog(habit.id, user.id);
            const partnerLog = partner ? getTodayLog(habit.id, partner.id) : undefined;
            const done = Boolean(myLog);
            const isAdhkar =
              habit.linkedAdhkar === 'morning' ||
              habit.linkedAdhkar === 'evening' ||
              habit.linkedAdhkar === 'sleep';
            const isQuran = habit.linkedAdhkar === 'quran';

            return (
              <div
                key={habit.id}
                className="py-3 first:pt-0.5 last:pb-0.5 flex items-center gap-3"
              >
                <button
                  type="button"
                  onClick={() => void toggleHabitToday(habit.id)}
                  className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition ${
                    done
                      ? 'bg-[#16A34A]/15 text-[#16A34A] dark:bg-[#16A34A]/25 dark:text-[#4ADE80]'
                      : 'bg-[#A2185B]/10 text-[#A2185B] dark:bg-[#A2185B]/20 dark:text-[#F279B2]'
                  }`}
                  aria-label={`تبديل حالة ${habit.title}`}
                >
                  {done ? (
                    <Check className="w-5 h-5 stroke-[2.6]" />
                  ) : habit.linkedAdhkar === 'morning' ? (
                    <Sun className="w-[18px] h-[18px]" />
                  ) : habit.linkedAdhkar === 'evening' ? (
                    <Sunset className="w-[18px] h-[18px]" />
                  ) : habit.linkedAdhkar === 'sleep' ? (
                    <Moon className="w-[18px] h-[18px]" />
                  ) : (
                    <BookOpen className="w-[18px] h-[18px]" />
                  )}
                </button>

                <div className="flex-1 min-w-0">
                  <p
                    className={`text-[13px] font-bold truncate ${
                      done
                        ? 'text-[#94A3B8] line-through'
                        : 'text-[#1C252C] dark:text-white'
                    }`}
                  >
                    {habit.title}
                  </p>
                  <p className="text-[11px] text-[#94A3B8] dark:text-[#8E9BB5] mt-0.5 truncate">
                    {isQuran
                      ? `صفحة ${quranWird.currentPage} • ${quranWird.pagesReadToday}/${quranWird.dailyGoalPages} اليوم`
                      : `سلسلة ${habit.currentStreak} يوم`}
                    {myLog?.completedAt ? ` • ${formatTimeAr(myLog.completedAt)}` : ''}
                  </p>
                  {partner && partnerLog?.isCompleted && (
                    <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-[#1B7EA8] dark:text-[#7AD2F6] bg-[#2DAAE1]/12 px-2 py-0.5 rounded-full">
                      <span>✓ {partner.fullName.split(' ')[0]}</span>
                      <span>• {formatTimeAr(partnerLog.completedAt)}</span>
                    </span>
                  )}
                </div>

                {done ? (
                  <span className="text-xs font-bold text-[#16A34A] dark:text-[#4ADE80] shrink-0">
                    مكتمل ✓
                  </span>
                ) : isAdhkar ? (
                  <button
                    type="button"
                    onClick={() => onJumpToAdhkar(habit.linkedAdhkar as AdhkarGroupId)}
                    className="min-h-[34px] px-3 rounded-xl bg-[#F4F6FA] dark:bg-[#101624] text-xs font-bold text-[#A2185B] dark:text-[#F279B2] inline-flex items-center gap-0.5 shrink-0 transition hover:bg-[#A2185B]/10"
                  >
                    <span>اقرأ</span>
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                ) : isQuran ? (
                  <button
                    type="button"
                    onClick={onOpenMushaf}
                    className="min-h-[34px] px-3 rounded-xl bg-[#A2185B]/10 text-xs font-bold text-[#A2185B] dark:text-[#F279B2] inline-flex items-center gap-0.5 shrink-0 transition hover:bg-[#A2185B]/15"
                  >
                    <span>المصحف</span>
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <span className="text-xs font-bold text-[#2DAAE1] shrink-0">
                    {habit.currentStreak} يوم
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </WidgetCard>

      {/* 4. Personal & Shared Habits List Widget */}
      {otherHabits.length > 0 && (
        <WidgetCard
          title="عاداتي وأهدافي"
          icon={<Target className="w-5 h-5" />}
          iconBgClass="bg-[#A2185B]/10 text-[#A2185B] dark:bg-[#A2185B]/20 dark:text-[#F279B2]"
          collapsed={hiddenWidgets.habits}
          onToggleCollapse={() => toggleWidget('habits')}
        >
          <div className="divide-y divide-[#F1F5F9] dark:divide-[#232D47]">
            {otherHabits.map((habit) => {
              const myLog = getTodayLog(habit.id, user.id);
              const partnerLog = partner ? getTodayLog(habit.id, partner.id) : undefined;
              const done = Boolean(myLog);
              const stage = calculateHabitStage(habit.currentStreak);

              return (
                <div
                  key={habit.id}
                  className="py-3 first:pt-0.5 last:pb-0.5 flex items-center gap-3"
                >
                  <button
                    type="button"
                    onClick={() => void toggleHabitToday(habit.id)}
                    className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition ${
                      done
                        ? 'bg-[#16A34A]/15 text-[#16A34A] dark:bg-[#16A34A]/25 dark:text-[#4ADE80]'
                        : 'bg-[#F4F6FA] dark:bg-[#101624] border border-[#E2E8F0] dark:border-[#2A3550] text-[#94A3B8]'
                    }`}
                    aria-label={`إتمام ${habit.title}`}
                  >
                    {done ? (
                      <Check className="w-5 h-5 stroke-[2.6]" />
                    ) : (
                      <Flame className="w-4 h-4" />
                    )}
                  </button>

                  <div className="flex-1 min-w-0">
                    <p
                      className={`text-[13px] font-bold truncate ${
                        done
                          ? 'text-[#94A3B8] line-through'
                          : 'text-[#1C252C] dark:text-white'
                      }`}
                    >
                      {habit.title}
                    </p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="flex-1 h-1.5 rounded-full bg-[#F1F5F9] dark:bg-[#101624] overflow-hidden relative">
                        <div
                          className="h-full rounded-full bg-[#A2185B] transition-all duration-500"
                          style={{ width: `${stage.progressPercent}%` }}
                        />
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-[#2DAAE1]"
                          style={{ right: '31.8%' }}
                          title="محطة 21 يوماً"
                        />
                      </div>
                      <span className="text-[10px] font-semibold text-[#94A3B8] shrink-0">
                        {myLog?.completedAt ? formatTimeAr(myLog.completedAt) : stage.stageLabel}
                      </span>
                    </div>
                    {partner && partnerLog?.isCompleted && (
                      <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-[#1B7EA8] dark:text-[#7AD2F6] bg-[#2DAAE1]/12 px-2 py-0.5 rounded-full">
                        <span>✓ {partner.fullName.split(' ')[0]}</span>
                        <span>• {formatTimeAr(partnerLog.completedAt)}</span>
                      </span>
                    )}
                  </div>

                  <span
                    className={`text-xs font-bold shrink-0 ${
                      done
                        ? 'text-[#16A34A] dark:text-[#4ADE80]'
                        : 'text-[#2DAAE1]'
                    }`}
                  >
                    {habit.currentStreak}/{stage.nextMilestone} يوم
                  </span>
                </div>
              );
            })}
          </div>
        </WidgetCard>
      )}
    </div>
  );
}
