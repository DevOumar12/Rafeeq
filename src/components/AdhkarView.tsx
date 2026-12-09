import { useEffect, useState } from 'react';
import { Bed, BookOpen, Check, CheckCircle2, Moon, RotateCcw, Sunrise } from 'lucide-react';
import { ADHKAR_DATA, ADHKAR_GROUP_META } from '../data/adhkar';
import { releaseWakeLock, requestWakeLock } from '../lib/hardware';
import { useRafeekStore } from '../store/useRafeekStore';
import type { AdhkarGroupId } from '../types';

interface AdhkarViewProps {
  initialGroup?: AdhkarGroupId;
  onOpenMushaf?: () => void;
}

const FONT_SIZES = [18, 21, 24] as const;

function formatRepetitionLabel(total: number, remaining: number): string {
  if (remaining === 0) return 'تم بحمد الله ✓';
  if (remaining === total) {
    if (total === 1) return 'مرة واحدة';
    if (total === 2) return 'مرتان';
    if (total <= 10) return `${total} مرات`;
    return `${total} مرة`;
  }
  return `متبقي ${remaining} من ${total}`;
}

export function AdhkarView({ initialGroup = 'morning', onOpenMushaf }: AdhkarViewProps) {
  const { adhkarRemaining, tapDhikr, resetAdhkarGroup } = useRafeekStore();

  const [group, setGroup] = useState<AdhkarGroupId>(initialGroup);
  const [fontIdx, setFontIdx] = useState<number>(1);

  useEffect(() => {
    setGroup(initialGroup);
  }, [initialGroup]);

  // Keep screen awake while reading Adhkar
  useEffect(() => {
    void requestWakeLock();
    return () => {
      void releaseWakeLock();
    };
  }, []);

  const items = ADHKAR_DATA.filter((d) => d.group === group);
  const completedCount = items.filter((d) => (adhkarRemaining[d.id] ?? d.count) === 0).length;
  const allCompleted = completedCount === items.length;
  const fontSize = FONT_SIZES[fontIdx];

  const tabs: { id: AdhkarGroupId | 'mushaf'; label: string; icon: typeof Sunrise }[] = [
    { id: 'morning', label: 'الصباح', icon: Sunrise },
    { id: 'evening', label: 'المساء', icon: Moon },
    { id: 'sleep', label: 'النوم', icon: Bed },
    ...(onOpenMushaf ? [{ id: 'mushaf' as const, label: 'المصحف', icon: BookOpen }] : []),
  ];

  return (
    <div className="space-y-4">
      {/* Native Top Bar & Icon-Underline Category Tabs (Reference Style 1) */}
      <div className="-mx-4 -mt-4 bg-white dark:bg-[#0F1423] border-b border-[#E8DCE3] dark:border-[#232D47] px-4 pt-3">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-[#1C252C] dark:text-white">الأذكار</h2>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#2DAAE1]/15 text-[#1B7EA8] dark:text-[#7AD2F6]">
              {completedCount}/{items.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void resetAdhkarGroup(group)}
              className="w-9 h-9 rounded-xl text-[#5C6B73] dark:text-[#8E9BB5] hover:bg-[#FAF7F9] dark:hover:bg-[#181F33] flex items-center justify-center transition"
              title="إعادة ضبط العداد"
              aria-label="إعادة ضبط الأذكار"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setFontIdx((i) => (i + 1) % FONT_SIZES.length)}
              className="h-9 px-2.5 rounded-xl text-[#2DAAE1] font-bold text-base tracking-tight hover:bg-[#2DAAE1]/10 transition"
              title="تغيير حجم الخط"
              aria-label="تغيير حجم الخط"
            >
              عع
            </button>
          </div>
        </div>

        {/* Horizontal Icon + Label Tabs with Active Underline */}
        <div className={`grid ${tabs.length === 4 ? 'grid-cols-4' : 'grid-cols-3'} gap-1`}>
          {tabs.map(({ id, label, icon: Icon }) => {
            const active = id === group;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (id === 'mushaf') {
                    onOpenMushaf?.();
                  } else {
                    setGroup(id);
                  }
                }}
                className={`relative pb-3 pt-1 flex flex-col items-center gap-1.5 transition ${
                  active
                    ? 'text-[#2DAAE1] font-bold'
                    : 'text-[#6C7A82] dark:text-[#7D8AA6] hover:text-[#1C252C] dark:hover:text-white'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-xs">{label}</span>
                {active && (
                  <span className="absolute bottom-0 left-3 right-3 h-[3px] rounded-t-full bg-[#2DAAE1]" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Completion Banner if all Adhkar done */}
      {allCompleted && (
        <div className="bg-white dark:bg-[#181F33] rounded-2xl p-5 border border-[#2DAAE1]/30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-[#2DAAE1]/15 text-[#2DAAE1] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <p className="text-sm font-bold text-[#1C252C] dark:text-white">تقبل الله طاعتك 🌿</p>
              <p className="text-xs text-[#5C6B73] dark:text-[#8E9BB5]">
                أتممت {ADHKAR_GROUP_META[group].title} بالكامل
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void resetAdhkarGroup(group)}
            className="min-h-[38px] px-3.5 rounded-xl bg-[#A2185B] text-white text-xs font-bold shrink-0"
          >
            إعادة
          </button>
        </div>
      )}

      {/* Scrollable Stack of Spacious Dhikr Cards */}
      <div className="space-y-3.5">
        {items.map((item, idx) => {
          const remaining = adhkarRemaining[item.id] ?? item.count;
          const isDone = remaining === 0;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (!isDone) void tapDhikr(item.id);
              }}
              className={`w-full text-right rounded-2xl p-5 transition active:scale-[0.99] select-none border ${
                isDone
                  ? 'bg-white/60 dark:bg-[#181F33]/55 border-[#2DAAE1]/25 opacity-75'
                  : 'bg-white dark:bg-[#181F33] border-[#E8DCE3] dark:border-[#232D47] shadow-sm'
              }`}
            >
              {/* Group Title on first card (matching reference screenshot 1) */}
              {idx === 0 && (
                <p className="text-sm font-bold text-[#34C759] dark:text-[#4ADE80] mb-3">
                  {ADHKAR_GROUP_META[group].title}
                </p>
              )}

              {/* Large Readable Dhikr Text */}
              <p
                className="text-center font-medium text-[#1C252C] dark:text-[#F3F6FB] leading-[2.05]"
                style={{ fontSize: `${fontSize}px` }}
              >
                {item.text}
              </p>

              {/* Bottom Metadata Row: Count (Right) & Source/Fadl (Left) */}
              <div className="mt-5 pt-3 border-t border-[#EFE5EB]/70 dark:border-[#232D47]/80 flex items-center justify-between gap-3 text-xs">
                <span
                  className={`inline-flex items-center gap-1.5 font-semibold ${
                    isDone
                      ? 'text-[#34C759] dark:text-[#4ADE80]'
                      : remaining < item.count
                        ? 'text-[#2DAAE1]'
                        : 'text-[#6C7A82] dark:text-[#96A2BC]'
                  }`}
                >
                  {isDone && <Check className="w-3.5 h-3.5" />}
                  <span>{formatRepetitionLabel(item.count, remaining)}</span>
                </span>

                {item.fadl && (
                  <span className="text-[#6C7A82] dark:text-[#8491AB] truncate max-w-[60%] text-left">
                    {item.fadl}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
