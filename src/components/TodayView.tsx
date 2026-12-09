import { BookOpen, Check, Flame, Heart, Sparkles, Sun, Moon, Sunset, ChevronLeft } from 'lucide-react';
import { calculateHabitStage, getEffectiveDate, getUserDailyProgress } from '../lib/habitEngine';
import { useRafeekStore } from '../store/useRafeekStore';
import type { AdhkarGroupId } from '../types';
import { PwaInstallBanner } from './PwaInstallBanner';

interface TodayViewProps {
  onOpenCheerModal: () => void;
  onJumpToAdhkar: (group: AdhkarGroupId) => void;
}

export function TodayView({ onOpenCheerModal, onJumpToAdhkar }: TodayViewProps) {
  const { user, partner, habits, dailyLogs, quranWird, cheers, toggleHabitToday, updateQuranWird } =
    useRafeekStore();

  const today = getEffectiveDate();
  if (!user) return null;

  const myProgress = getUserDailyProgress(user.id, habits, dailyLogs, today);
  const partnerProgress = partner
    ? getUserDailyProgress(partner.id, habits, dailyLogs, today)
    : { completed: 0, total: 0, percentage: 0 };

  const isDoneToday = (habitId: string) =>
    dailyLogs.some(
      (l) => l.habitId === habitId && l.userId === user.id && l.logDate === today && (l.isCompleted || l.isRestDay)
    );

  const worshipHabits = habits.filter((h) => h.category === 'worship');
  const otherHabits = habits.filter((h) => h.category !== 'worship' && (h.ownerId === null || h.ownerId === user.id));
  const latestIncomingCheer = cheers.find((c) => c.senderId !== user.id);

  return (
    <div className="space-y-5">
      <PwaInstallBanner />

      {/* Latest Incoming Cheer Banner */}
      {latestIncomingCheer && (
        <div className="bg-[#2DAAE1]/15 border border-[#2DAAE1]/35 rounded-2xl px-4 py-3 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#2DAAE1]/25 text-[#1B7EA8] dark:text-[#7AD2F6] flex items-center justify-center shrink-0">
            <Heart className="w-4 h-4 fill-current" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-[#1B7EA8] dark:text-[#7AD2F6]">
              تشجيع من {latestIncomingCheer.senderName}
            </p>
            <p className="text-xs text-[#3C4850] dark:text-[#D3DDE5] truncate">
              {latestIncomingCheer.message}
            </p>
          </div>
        </div>
      )}

      {/* Dual Progress Cards: You vs Partner (FR-UI-02, SRS 6.1.1) */}
      <div className="grid grid-cols-2 gap-3">
        {/* You Card */}
        <div className="bg-white dark:bg-[#1B2430] rounded-2xl p-4 shadow-sm border border-[#E8DCE3] dark:border-[#263241]">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#5C6B73] dark:text-[#9BA8B4]">أنت</span>
            <span className="text-base font-bold text-[#A2185B] dark:text-[#F279B2]">
              {myProgress.percentage}%
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-[#F1EBF0] dark:bg-[#121820] overflow-hidden mb-2.5">
            <div
              className="h-full rounded-full bg-[#A2185B] transition-all duration-500"
              style={{ width: `${myProgress.percentage}%` }}
            />
          </div>
          <p className="text-xs text-[#5C6B73] dark:text-[#9BA8B4]">
            {myProgress.completed} / {myProgress.total} أهداف اليوم
          </p>
        </div>

        {/* Partner Card */}
        <div className="bg-white dark:bg-[#1B2430] rounded-2xl p-4 shadow-sm border border-[#E8DCE3] dark:border-[#263241] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[#5C6B73] dark:text-[#9BA8B4] truncate">
                {partner?.fullName ?? 'شريكك'}
              </span>
              <span className="text-base font-bold text-[#2DAAE1]">
                {partnerProgress.percentage}%
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-[#F1EBF0] dark:bg-[#121820] overflow-hidden mb-2.5">
              <div
                className="h-full rounded-full bg-[#2DAAE1] transition-all duration-500"
                style={{ width: `${partnerProgress.percentage}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenCheerModal}
            className="w-full min-h-[36px] rounded-xl bg-[#A2185B]/10 hover:bg-[#A2185B]/20 text-[#A2185B] dark:text-[#F279B2] text-xs font-bold flex items-center justify-center gap-1.5 transition"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>إرسال تشجيع</span>
          </button>
        </div>
      </div>

      {/* Daily Worship Section */}
      <section>
        <div className="flex items-center justify-between mb-2.5 px-1">
          <h2 className="text-sm font-bold text-[#1C252C] dark:text-white">العبادات اليومية</h2>
          <span className="text-[11px] text-[#5C6B73] dark:text-[#9BA8B4]">نقرة واحدة للبدء</span>
        </div>

        <div className="bg-white dark:bg-[#1B2430] rounded-2xl shadow-sm border border-[#E8DCE3] dark:border-[#263241] divide-y divide-[#EFE5EB] dark:divide-[#263241]">
          {worshipHabits.map((habit) => {
            const done = isDoneToday(habit.id);
            const isAdhkar =
              habit.linkedAdhkar === 'morning' ||
              habit.linkedAdhkar === 'evening' ||
              habit.linkedAdhkar === 'sleep';
            const isQuran = habit.linkedAdhkar === 'quran';

            return (
              <div key={habit.id} className="p-3.5 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void toggleHabitToday(habit.id)}
                  className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 transition ${
                    done
                      ? 'bg-[#A2185B] text-white'
                      : 'bg-[#FAF7F9] dark:bg-[#121820] text-[#5C6B73] border border-[#E8DCE3] dark:border-[#2A3747]'
                  }`}
                  aria-label={`تبديل حالة ${habit.title}`}
                >
                  {done ? (
                    <Check className="w-5 h-5" />
                  ) : habit.linkedAdhkar === 'morning' ? (
                    <Sun className="w-5 h-5 text-[#2DAAE1]" />
                  ) : habit.linkedAdhkar === 'evening' ? (
                    <Sunset className="w-5 h-5 text-[#2DAAE1]" />
                  ) : habit.linkedAdhkar === 'sleep' ? (
                    <Moon className="w-5 h-5 text-[#A2185B]" />
                  ) : (
                    <BookOpen className="w-5 h-5 text-[#A2185B]" />
                  )}
                </button>

                <div className="flex-1 min-w-0">
                  <p
                    className={`text-sm font-semibold truncate ${
                      done ? 'line-through text-[#8C98A0]' : ''
                    }`}
                  >
                    {habit.title}
                  </p>
                  <p className="text-xs text-[#5C6B73] dark:text-[#9BA8B4] mt-0.5">
                    {isQuran
                      ? `صفحة ${quranWird.currentPage} • قرأت ${quranWird.pagesReadToday}/${quranWird.dailyGoalPages} اليوم`
                      : done
                        ? 'مكتمل بحمد الله ✨'
                        : `سلسلة ${habit.currentStreak} يوم`}
                  </p>
                </div>

                {isAdhkar && (
                  <button
                    type="button"
                    onClick={() => onJumpToAdhkar(habit.linkedAdhkar as AdhkarGroupId)}
                    className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F9] dark:bg-[#121820] text-xs font-semibold text-[#A2185B] dark:text-[#F279B2] flex items-center gap-1"
                  >
                    <span>اقرأ</span>
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                )}

                {isQuran && (
                  <button
                    type="button"
                    onClick={() =>
                      void updateQuranWird({
                        currentPage: Math.min(604, quranWird.currentPage + 1),
                        pagesReadToday: quranWird.pagesReadToday + 1,
                      })
                    }
                    className="min-h-[40px] px-3 rounded-xl bg-[#A2185B]/10 text-xs font-bold text-[#A2185B] dark:text-[#F279B2]"
                  >
                    +1 صفحة
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Personal & Shared Habits Section */}
      <section>
        <div className="flex items-center justify-between mb-2.5 px-1">
          <h2 className="text-sm font-bold text-[#1C252C] dark:text-white">عاداتي وأهدافي</h2>
          <span className="text-[11px] text-[#5C6B73] dark:text-[#9BA8B4]">مؤشر 21 / 66 يوماً</span>
        </div>

        <div className="space-y-2.5">
          {otherHabits.map((habit) => {
            const done = isDoneToday(habit.id);
            const stage = calculateHabitStage(habit.currentStreak);

            return (
              <div
                key={habit.id}
                className="bg-white dark:bg-[#1B2430] rounded-2xl p-4 shadow-sm border border-[#E8DCE3] dark:border-[#263241]"
              >
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void toggleHabitToday(habit.id)}
                    className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 transition ${
                      done
                        ? 'bg-[#A2185B] text-white'
                        : 'bg-[#FAF7F9] dark:bg-[#121820] border border-[#E8DCE3] dark:border-[#2A3747]'
                    }`}
                    aria-label={`إتمام ${habit.title}`}
                  >
                    {done && <Check className="w-5 h-5" />}
                  </button>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className={`text-sm font-semibold truncate ${done ? 'line-through text-[#8C98A0]' : ''}`}>
                        {habit.title}
                      </p>
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#2DAAE1] shrink-0">
                        <Flame className="w-3.5 h-3.5 fill-current" />
                        <span>
                          {habit.currentStreak}/{stage.nextMilestone} يوم
                        </span>
                      </span>
                    </div>

                    <div className="mt-2 flex items-center gap-2">
                      <div className="flex-1 h-2 rounded-full bg-[#F1EBF0] dark:bg-[#121820] overflow-hidden relative">
                        <div
                          className="h-full rounded-full bg-[#A2185B] transition-all duration-500"
                          style={{ width: `${stage.progressPercent}%` }}
                        />
                        {/* 21-day milestone tick (~32%) */}
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-[#2DAAE1]"
                          style={{ right: '31.8%' }}
                          title="محطة 21 يوماً"
                        />
                      </div>
                      <span className="text-[11px] font-medium text-[#5C6B73] dark:text-[#9BA8B4] shrink-0">
                        {stage.stageLabel}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
