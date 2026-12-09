import { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, Eye, Moon, RotateCcw, Sun, Sunset } from 'lucide-react';
import { ADHKAR_DATA, ADHKAR_GROUP_META } from '../data/adhkar';
import { releaseWakeLock, requestWakeLock } from '../lib/hardware';
import { useRafeekStore } from '../store/useRafeekStore';
import type { AdhkarGroupId } from '../types';

interface AdhkarViewProps {
  initialGroup?: AdhkarGroupId;
  onOpenMushaf?: () => void;
}

export function AdhkarView({ initialGroup = 'morning', onOpenMushaf }: AdhkarViewProps) {
  const { adhkarRemaining, quranWird, tapDhikr, resetAdhkarGroup, updateQuranWird } =
    useRafeekStore();

  const [group, setGroup] = useState<AdhkarGroupId>(initialGroup);
  const [activeIndex, setActiveIndex] = useState(0);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  useEffect(() => {
    setGroup(initialGroup);
    setActiveIndex(0);
  }, [initialGroup]);

  // Keep screen awake while reading Adhkar (SRS Section 9.2)
  useEffect(() => {
    let mounted = true;
    void requestWakeLock().then((ok) => {
      if (mounted) setWakeLockActive(ok);
    });
    return () => {
      mounted = false;
      void releaseWakeLock();
    };
  }, []);

  const items = ADHKAR_DATA.filter((d) => d.group === group);
  const completedCount = items.filter((d) => (adhkarRemaining[d.id] ?? d.count) === 0).length;
  const allCompleted = completedCount === items.length;
  const currentItem = items[Math.min(activeIndex, items.length - 1)];
  const remaining = currentItem ? (adhkarRemaining[currentItem.id] ?? currentItem.count) : 0;

  const handleCardTap = async () => {
    if (!currentItem) return;
    const prevRem = adhkarRemaining[currentItem.id] ?? currentItem.count;
    if (prevRem <= 0) {
      // Advance to next incomplete item
      const nextIdx = items.findIndex((d, idx) => idx > activeIndex && (adhkarRemaining[d.id] ?? d.count) > 0);
      if (nextIdx !== -1) setActiveIndex(nextIdx);
      return;
    }

    await tapDhikr(currentItem.id);

    // Auto-advance when reaching 0 (SRS FR-UI-04)
    if (prevRem - 1 === 0) {
      setTimeout(() => {
        const nextIncomplete = items.findIndex(
          (d, idx) => idx > activeIndex && (useRafeekStore.getState().adhkarRemaining[d.id] ?? d.count) > 0
        );
        if (nextIncomplete !== -1) {
          setActiveIndex(nextIncomplete);
        }
      }, 220);
    }
  };

  return (
    <div className="space-y-4">
      {/* Group Selector */}
      <div className="grid grid-cols-3 gap-2 bg-white dark:bg-[#1B2430] p-1.5 rounded-2xl border border-[#E8DCE3] dark:border-[#263241]">
        {(['morning', 'evening', 'sleep'] as AdhkarGroupId[]).map((g) => {
          const meta = ADHKAR_GROUP_META[g];
          const active = group === g;
          return (
            <button
              key={g}
              type="button"
              onClick={() => {
                setGroup(g);
                setActiveIndex(0);
              }}
              className={`min-h-[48px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                active
                  ? 'bg-[#A2185B] text-white shadow-sm'
                  : 'text-[#5C6B73] dark:text-[#9BA8B4]'
              }`}
            >
              {meta.icon === 'sun' && <Sun className="w-4 h-4" />}
              {meta.icon === 'sunset' && <Sunset className="w-4 h-4" />}
              {meta.icon === 'moon' && <Moon className="w-4 h-4" />}
              <span>{meta.title.replace('أذكار ', '')}</span>
            </button>
          );
        })}
      </div>

      {/* Progress & Controls Bar */}
      <div className="flex items-center justify-between px-1">
        <div>
          <h2 className="text-sm font-bold">{ADHKAR_GROUP_META[group].title}</h2>
          <p className="text-xs text-[#5C6B73] dark:text-[#9BA8B4]">
            أنجزت {completedCount} من {items.length} أذكار
          </p>
        </div>

        <div className="flex items-center gap-2">
          {wakeLockActive && (
            <span className="text-[11px] px-2.5 py-1 rounded-full bg-[#A2185B]/10 text-[#A2185B] dark:text-[#F279B2] inline-flex items-center gap-1">
              <Eye className="w-3 h-3" />
              <span>الشاشة نشطة</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              void resetAdhkarGroup(group);
              setActiveIndex(0);
            }}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-white dark:bg-[#1B2430] border border-[#E8DCE3] dark:border-[#263241] flex items-center justify-center text-[#5C6B73]"
            title="إعادة ضبط العداد"
            aria-label="إعادة ضبط الأذكار"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Interactive Full-Card Tap Reader (FR-UI-04) */}
      {allCompleted ? (
        <div className="bg-white dark:bg-[#1B2430] rounded-2xl p-8 text-center border border-[#A2185B]/30 shadow-sm space-y-3">
          <div className="w-16 h-16 rounded-full bg-[#A2185B]/15 text-[#A2185B] dark:text-[#F279B2] mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <h3 className="text-lg font-bold">تقبل الله طاعتك 🌿</h3>
          <p className="text-sm text-[#5C6B73] dark:text-[#9BA8B4]">
            أتممت {ADHKAR_GROUP_META[group].title} بالكامل وتم تحديث نسبة إنجازك اليومية تلقائياً.
          </p>
          <button
            type="button"
            onClick={() => {
              void resetAdhkarGroup(group);
              setActiveIndex(0);
            }}
            className="mt-2 min-h-[48px] px-6 rounded-xl bg-[#A2185B] text-white text-sm font-bold"
          >
            قراءة مرة أخرى
          </button>
        </div>
      ) : (
        currentItem && (
          <button
            type="button"
            onClick={() => void handleCardTap()}
            className="w-full text-right bg-white dark:bg-[#1B2430] rounded-2xl p-6 shadow-sm border-2 border-[#A2185B]/25 active:scale-[0.99] transition select-none"
          >
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-semibold text-[#5C6B73] dark:text-[#9BA8B4]">
                ذكر {activeIndex + 1} من {items.length}
              </span>
              <span
                className={`min-w-[56px] h-10 px-3 rounded-xl font-bold text-base inline-flex items-center justify-center ${
                  remaining === 0
                    ? 'bg-[#A2185B] text-white'
                    : 'bg-[#2DAAE1]/20 text-[#1B7EA8] dark:text-[#7AD2F6]'
                }`}
              >
                {remaining === 0 ? 'تم ✓' : remaining}
              </span>
            </div>

            <p className="text-lg leading-[2.1] font-medium text-[#1C252C] dark:text-[#F3F6F8]">
              {currentItem.text}
            </p>

            {currentItem.fadl && (
              <p className="mt-4 pt-3 border-t border-[#EFE5EB] dark:border-[#263241] text-xs text-[#5C6B73] dark:text-[#9BA8B4]">
                {currentItem.fadl}
              </p>
            )}

            <p className="mt-4 text-center text-[11px] font-semibold text-[#A2185B] dark:text-[#F279B2]">
              اضغط في أي مكان على البطاقة للتقليل والانتقال التلقائي
            </p>
          </button>
        )
      )}

      {/* Quick Item Dots */}
      <div className="flex items-center justify-center gap-1.5 flex-wrap py-1">
        {items.map((item, idx) => {
          const rem = adhkarRemaining[item.id] ?? item.count;
          const isCurrent = idx === activeIndex;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveIndex(idx)}
              className={`h-2.5 rounded-full transition-all ${
                isCurrent
                  ? 'w-7 bg-[#A2185B]'
                  : rem === 0
                    ? 'w-2.5 bg-[#2DAAE1]'
                    : 'w-2.5 bg-[#D8D3C7] dark:bg-[#2E3C4E]'
              }`}
              aria-label={`الذكر رقم ${idx + 1}`}
            />
          );
        })}
      </div>

      {/* Quran Wird Tracker Card */}
      <div className="bg-white dark:bg-[#1B2430] rounded-2xl p-4 shadow-sm border border-[#E8DCE3] dark:border-[#263241]">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[#A2185B]" />
            <div>
              <h3 className="text-sm font-bold">الورد القرآني اليومي</h3>
              <p className="text-xs text-[#5C6B73] dark:text-[#9BA8B4]">
                واصل عند صفحة {quranWird.currentPage} من 604
              </p>
            </div>
          </div>
          <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-[#A2185B]/10 text-[#A2185B] dark:text-[#F279B2]">
            {quranWird.pagesReadToday} / {quranWird.dailyGoalPages} صفحات
          </span>
        </div>

        <div className="space-y-2">
          {onOpenMushaf && (
            <button
              type="button"
              onClick={onOpenMushaf}
              className="w-full min-h-[48px] rounded-xl bg-[#A2185B] hover:bg-[#87134B] text-white text-xs font-bold flex items-center justify-center gap-2 transition"
            >
              <BookOpen className="w-4 h-4" />
              <span>فتح المصحف الشريف عند صفحة {quranWird.currentPage}</span>
            </button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() =>
                void updateQuranWird({
                  currentPage: Math.min(604, quranWird.currentPage + 1),
                  pagesReadToday: quranWird.pagesReadToday + 1,
                })
              }
              className="min-h-[44px] rounded-xl bg-[#A2185B]/10 hover:bg-[#A2185B]/15 text-[#A2185B] dark:text-[#F279B2] text-xs font-bold transition"
            >
              أتممت صفحة (+1)
            </button>
            <button
              type="button"
              onClick={() =>
                void updateQuranWird({
                  currentPage: Math.max(1, quranWird.currentPage - 1),
                  pagesReadToday: Math.max(0, quranWird.pagesReadToday - 1),
                })
              }
              className="min-h-[44px] rounded-xl bg-[#FAF7F9] dark:bg-[#121820] border border-[#E8DCE3] dark:border-[#2A3747] text-xs font-semibold"
            >
              تراجع صفحة (-1)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
