import { useState } from 'react';
import { Award, Check, Coffee, Flame, Plus, Trash2, Users, User, X } from 'lucide-react';
import { calculateHabitStage, getEffectiveDate } from '../lib/habitEngine';
import { useRafeekStore } from '../store/useRafeekStore';
import type { HabitCategory } from '../types';

const CATEGORY_LABELS: Record<HabitCategory, string> = {
  worship: 'عبادات',
  health: 'صحة ونوم',
  learning: 'تعلم وتطوير',
  personal: 'عادات شخصية',
};

export function HabitsView() {
  const { user, habits, dailyLogs, toggleHabitToday, addHabit, deleteHabit } = useRafeekStore();
  const [filter, setFilter] = useState<'all' | 'shared' | 'personal'>('all');
  const [showModal, setShowModal] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<HabitCategory>('health');
  const [targetDays, setTargetDays] = useState(21);
  const [isShared, setIsShared] = useState(true);
  const [allowRestDay, setAllowRestDay] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  if (!user) return null;
  const today = getEffectiveDate();

  const filteredHabits = habits.filter((h) => {
    if (filter === 'shared') return h.ownerId === null;
    if (filter === 'personal') return h.ownerId === user.id;
    return h.ownerId === null || h.ownerId === user.id;
  });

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

  return (
    <div className="space-y-4">
      {/* Header + Add Button */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold">عاداتنا وأهدافنا</h2>
          <p className="text-xs text-[#5C6B73] dark:text-[#9BA8B4]">
            مؤشر ترسيخ العادة: 21 يوماً للتأسيس • 66 يوماً للترسيخ
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="min-h-[48px] px-4 rounded-xl bg-[#A2185B] hover:bg-[#87134B] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>هدف جديد</span>
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="grid grid-cols-3 gap-1.5 bg-white dark:bg-[#1B2430] p-1 rounded-2xl border border-[#E8DCE3] dark:border-[#263241]">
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
            className={`min-h-[40px] rounded-xl text-xs font-bold transition ${
              filter === id
                ? 'bg-[#A2185B] text-white'
                : 'text-[#5C6B73] dark:text-[#9BA8B4]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Habit List */}
      <div className="space-y-3">
        {filteredHabits.map((habit) => {
          const stage = calculateHabitStage(habit.currentStreak);
          const todayLog = dailyLogs.find(
            (l) => l.habitId === habit.id && l.userId === user.id && l.logDate === today
          );
          const isDone = Boolean(todayLog?.isCompleted);
          const isRest = Boolean(todayLog?.isRestDay);

          return (
            <div
              key={habit.id}
              className="bg-white dark:bg-[#1B2430] rounded-2xl p-4 shadow-sm border border-[#E8DCE3] dark:border-[#263241] space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => void toggleHabitToday(habit.id)}
                    className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 transition ${
                      isDone
                        ? 'bg-[#A2185B] text-white'
                        : isRest
                          ? 'bg-[#2DAAE1]/25 text-[#1B7EA8]'
                          : 'bg-[#FAF7F9] dark:bg-[#121820] border border-[#E8DCE3] dark:border-[#2A3747]'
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
                      <span className="text-[11px] px-2 py-0.5 rounded-md bg-[#FAF7F9] dark:bg-[#121820] text-[#5C6B73] dark:text-[#9BA8B4]">
                        {CATEGORY_LABELS[habit.category]}
                      </span>
                      <span className="text-[11px] inline-flex items-center gap-1 text-[#5C6B73] dark:text-[#9BA8B4]">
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
                    className="p-2 text-[#8C98A0] hover:text-[#B55447]"
                    aria-label={`حذف ${habit.title}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* 21 / 66 Days Habit Formation Progress Bar (FR-DM-04) */}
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
                  <span className="text-[#5C6B73] dark:text-[#9BA8B4] font-semibold">
                    {habit.currentStreak} يوم ({stage.progressPercent}%)
                  </span>
                </div>

                <div className="h-2.5 w-full rounded-full bg-[#F1EBF0] dark:bg-[#121820] overflow-hidden relative">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      stage.reached66 ? 'bg-[#2DAAE1]' : 'bg-[#A2185B]'
                    }`}
                    style={{ width: `${stage.progressPercent}%` }}
                  />
                  {/* 21-day marker */}
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-[#2DAAE1]"
                    style={{ right: '31.8%' }}
                  />
                </div>

                <div className="flex items-center justify-between text-[10px] text-[#8C98A0]">
                  <span>البداية</span>
                  <span className={stage.reached21 ? 'text-[#A2185B] font-bold' : ''}>
                    21 يوم (مكتسبة)
                  </span>
                  <span className={stage.reached66 ? 'text-[#2DAAE1] font-bold' : ''}>
                    66 يوم (راسخة)
                  </span>
                </div>
              </div>

              {/* Flexible Rest Day Option (FR-DM-03) */}
              {habit.allowRestDay && !isDone && (
                <div className="pt-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => void toggleHabitToday(habit.id, true)}
                    className="text-[11px] font-semibold text-[#1B7EA8] dark:text-[#7AD2F6] bg-[#2DAAE1]/15 px-3 py-1.5 rounded-lg inline-flex items-center gap-1"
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

      {/* Create Habit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-md bg-white dark:bg-[#1B2430] rounded-3xl p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">إضافة هدف أو عادة جديدة</h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-2 text-[#8C98A0]"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5C6B73] dark:text-[#9BA8B4] mb-1.5">
                عنوان الهدف
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: المشي 30 دقيقة يومياً"
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#FAF7F9] dark:bg-[#121820] border border-[#E8DCE3] dark:border-[#2A3747] text-sm focus:outline-none focus:border-[#A2185B]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#5C6B73] dark:text-[#9BA8B4] mb-1.5">
                  التصنيف
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as HabitCategory)}
                  className="w-full min-h-[48px] px-3 rounded-xl bg-[#FAF7F9] dark:bg-[#121820] border border-[#E8DCE3] dark:border-[#2A3747] text-sm"
                >
                  <option value="worship">عبادات</option>
                  <option value="health">صحة ونوم</option>
                  <option value="learning">تعلم وتطوير</option>
                  <option value="personal">عادات شخصية</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5C6B73] dark:text-[#9BA8B4] mb-1.5">
                  هدف الترسيخ
                </label>
                <select
                  value={targetDays}
                  onChange={(e) => setTargetDays(Number(e.target.value))}
                  className="w-full min-h-[48px] px-3 rounded-xl bg-[#FAF7F9] dark:bg-[#121820] border border-[#E8DCE3] dark:border-[#2A3747] text-sm"
                >
                  <option value={21}>21 يوماً (تأسيس)</option>
                  <option value={66}>66 يوماً (ترسيخ)</option>
                  <option value={90}>90 يوماً (إتقان)</option>
                </select>
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <label className="flex items-center justify-between p-3 rounded-xl bg-[#FAF7F9] dark:bg-[#121820] cursor-pointer">
                <span className="text-xs font-semibold">هدف مشترك بين الزوجين</span>
                <input
                  type="checkbox"
                  checked={isShared}
                  onChange={(e) => setIsShared(e.target.checked)}
                  className="w-5 h-5 accent-[#A2185B]"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl bg-[#FAF7F9] dark:bg-[#121820] cursor-pointer">
                <span className="text-xs font-semibold">السماح بيوم راحة مرن دون تصفير السلسلة</span>
                <input
                  type="checkbox"
                  checked={allowRestDay}
                  onChange={(e) => setAllowRestDay(e.target.checked)}
                  className="w-5 h-5 accent-[#A2185B]"
                />
              </label>
            </div>

            {formError && (
              <p className="text-xs text-[#B55447] bg-[#B55447]/10 p-2.5 rounded-xl">{formError}</p>
            )}

            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-[#A2185B] hover:bg-[#87134B] text-white text-sm font-bold"
            >
              حفظ الهدف
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
