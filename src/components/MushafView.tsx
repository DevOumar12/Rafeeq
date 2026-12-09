import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Menu,
  Search,
  X,
} from 'lucide-react';
import { releaseWakeLock, requestWakeLock, triggerHaptic } from '../lib/hardware';
import { useRafeekStore } from '../store/useRafeekStore';

interface MushafBlock {
  type: 'surah' | 'basmala' | 'text';
  surahNumber?: number;
  text: string;
}

interface MushafPage {
  page: number;
  surahNumber: number;
  blocks: MushafBlock[];
}

interface MushafSurah {
  number: number;
  title: string;
  search: string;
  page: number;
}

interface MushafData {
  riwaya: string;
  font: string;
  totalPages: number;
  surahs: MushafSurah[];
  pages: MushafPage[];
}

let cachedMushafPromise: Promise<MushafData> | null = null;

function loadMushafData(): Promise<MushafData> {
  if (!cachedMushafPromise) {
    cachedMushafPromise = fetch('/data/mushaf-warsh.json').then((res) => {
      if (!res.ok) {
        cachedMushafPromise = null;
        throw new Error('تعذر تحميل بيانات المصحف');
      }
      return res.json() as Promise<MushafData>;
    });
  }
  return cachedMushafPromise;
}

function getJuzFromPage(page: number): number {
  if (page <= 1) return 1;
  return Math.min(30, Math.floor((page - 2) / 20) + 1);
}

function normalizeArabicQuery(input: string): string {
  return input
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .trim();
}

const FONT_SIZE_KEY = 'rafeek_mushaf_font_size';
const FONT_STEPS = [21, 24, 28, 32] as const;

export function MushafView() {
  const { quranWird, updateQuranWird, showToast } = useRafeekStore();

  const [data, setData] = useState<MushafData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const initialPage = Math.min(604, Math.max(1, quranWird.currentPage || 1));
  const [startPage, setStartPage] = useState<number>(initialPage);
  const [visibleCount, setVisibleCount] = useState<number>(4);
  const [completedSessionPages, setCompletedSessionPages] = useState<number[]>([]);

  const [fontSize, setFontSize] = useState<number>(() => {
    const saved = Number(localStorage.getItem(FONT_SIZE_KEY));
    return FONT_STEPS.includes(saved as (typeof FONT_STEPS)[number]) ? saved : 24;
  });

  // Modals
  const [surahModalOpen, setSurahModalOpen] = useState(false);
  const [surahQuery, setSurahQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [pageJumpInput, setPageJumpInput] = useState(String(initialPage));
  const [goalModalOpen, setGoalModalOpen] = useState(false);

  const topAnchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    loadMushafData()
      .then((mushaf) => {
        if (active) {
          setData(mushaf);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'حدث خطأ أثناء تحميل المصحف');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    void requestWakeLock();
    return () => {
      void releaseWakeLock();
    };
  }, []);

  useEffect(() => {
    localStorage.setItem(FONT_SIZE_KEY, String(fontSize));
  }, [fontSize]);

  const totalPages = data?.totalPages ?? 604;

  const surahMap = useMemo(() => {
    const map = new Map<number, MushafSurah>();
    data?.surahs.forEach((s) => map.set(s.number, s));
    return map;
  }, [data]);

  const filteredSurahs = useMemo(() => {
    if (!data) return [];
    const q = normalizeArabicQuery(surahQuery);
    if (!q) return data.surahs;
    return data.surahs.filter(
      (s) => s.search.includes(q) || String(s.number) === q || String(s.page) === q
    );
  }, [data, surahQuery]);

  const visiblePages = useMemo(() => {
    if (!data) return [];
    const end = Math.min(totalPages, startPage + visibleCount - 1);
    return data.pages.slice(startPage - 1, end);
  }, [data, startPage, visibleCount, totalPages]);

  const endPage = Math.min(totalPages, startPage + visibleCount - 1);
  const wirdCompleted = quranWird.pagesReadToday >= quranWird.dailyGoalPages;

  const jumpToPage = (target: number) => {
    const clamped = Math.min(totalPages, Math.max(1, target));
    setStartPage(clamped);
    setVisibleCount(4);
    setPageJumpInput(String(clamped));
    topAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const cycleFontSize = () => {
    const idx = FONT_STEPS.indexOf(fontSize as (typeof FONT_STEPS)[number]);
    const next = FONT_STEPS[(idx + 1) % FONT_STEPS.length];
    setFontSize(next);
    triggerHaptic(10);
  };

  const handleMarkPageRead = async (pageNum: number) => {
    const nextRead = quranWird.pagesReadToday + 1;
    const nextBookmark = Math.min(totalPages, pageNum + 1);

    if (nextRead >= quranWird.dailyGoalPages) {
      triggerHaptic([20, 40, 25]);
    } else {
      triggerHaptic(15);
    }

    setCompletedSessionPages((prev) => (prev.includes(pageNum) ? prev : [...prev, pageNum]));
    await updateQuranWird({
      currentPage: nextBookmark,
      pagesReadToday: nextRead,
    });
  };

  const handleSaveBookmark = async (pageNum: number) => {
    triggerHaptic(12);
    await updateQuranWird({ currentPage: pageNum });
    showToast(`تم حفظ علامة الوقف عند صفحة ${pageNum} 🔖`, 'info');
  };

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseInt(pageJumpInput, 10);
    if (!Number.isNaN(num) && num >= 1 && num <= totalPages) {
      jumpToPage(num);
      setSearchOpen(false);
    }
  };

  if (loading) {
    return (
      <div className="py-20 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-[#A2185B]/10 text-[#A2185B] dark:text-[#C9A978] mx-auto flex items-center justify-center animate-pulse">
          <BookOpen className="w-6 h-6" />
        </div>
        <p className="text-sm font-bold">جاري فتح المصحف الشريف...</p>
        <p className="text-xs text-[#5C6B73] dark:text-[#8E9BB5]">برواية الإمام ورش عن نافع</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="py-16 text-center space-y-3">
        <p className="text-sm font-bold text-[#A2185B]">{error ?? 'تعذر تحميل المصحف'}</p>
        <button
          type="button"
          onClick={() => {
            cachedMushafPromise = null;
            setLoading(true);
            void loadMushafData()
              .then(setData)
              .catch(() => setError('تعذر الاتصال لتحميل المصحف'))
              .finally(() => setLoading(false));
          }}
          className="min-h-[44px] px-5 rounded-xl bg-[#A2185B] text-white text-xs font-bold"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  return (
    <div ref={topAnchorRef} className="-mx-4 -mt-4 min-h-[calc(100vh-8rem)] bg-[#FFFDF8] dark:bg-[#0F1423]">
      {/* Minimalist Top Bar (Reference Screenshot 3) */}
      <div className="sticky top-[62px] z-20 bg-[#FFFDF8]/95 dark:bg-[#0F1423]/95 backdrop-blur-md border-b border-[#EFE5EB] dark:border-[#1E2740] px-4 py-2.5 flex items-center justify-between gap-2">
        {/* Right controls: Surah Menu + Search/Jump */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSurahModalOpen(true)}
            className="w-10 h-10 rounded-xl text-[#1C252C] dark:text-white hover:bg-black/5 dark:hover:bg-white/5 flex items-center justify-center transition"
            aria-label="فهرس السور"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            className="w-10 h-10 rounded-xl text-[#1C252C] dark:text-white hover:bg-black/5 dark:hover:bg-white/5 flex items-center justify-center transition"
            aria-label="الانتقال إلى صفحة"
          >
            <Search className="w-5 h-5" />
          </button>
        </div>

        {/* Center Daily Wird Pill */}
        <button
          type="button"
          onClick={() => setGoalModalOpen(true)}
          className={`px-3 py-1.5 rounded-full text-xs font-bold tabular-nums transition ${
            wirdCompleted
              ? 'bg-[#2DAAE1]/15 text-[#1B7EA8] dark:text-[#7AD2F6]'
              : 'bg-[#A2185B]/10 text-[#A2185B] dark:text-[#C9A978]'
          }`}
        >
          الورد: {quranWird.pagesReadToday} / {quranWird.dailyGoalPages} ص
        </button>

        {/* Left controls: Font Size (عع) + Bookmark */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={cycleFontSize}
            className="h-10 px-2.5 rounded-xl text-[#1C252C] dark:text-white hover:bg-black/5 dark:hover:bg-white/5 font-bold text-base tracking-tight transition"
            title="تغيير حجم الخط"
            aria-label="تغيير حجم الخط"
          >
            عع
          </button>
          <button
            type="button"
            onClick={() => void handleSaveBookmark(startPage)}
            className="w-10 h-10 rounded-xl text-[#A2185B] dark:text-white hover:bg-black/5 dark:hover:bg-white/5 flex items-center justify-center transition"
            title="حفظ علامة الوقف"
            aria-label="حفظ علامة الوقف"
          >
            {quranWird.currentPage === startPage ? (
              <BookmarkCheck className="w-5 h-5 fill-current" />
            ) : (
              <Bookmark className="w-5 h-5" />
            )}
          </button>
        </div>
      </div>

      {/* Quick Page Jump Bar */}
      {searchOpen && (
        <form
          onSubmit={handleJumpSubmit}
          className="px-4 py-3 bg-[#FAF7F9] dark:bg-[#181F33] border-b border-[#EFE5EB] dark:border-[#232D47] flex items-center gap-2"
        >
          <input
            type="number"
            min={1}
            max={totalPages}
            value={pageJumpInput}
            onChange={(e) => setPageJumpInput(e.target.value)}
            className="flex-1 min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#0F1423] border border-[#E8DCE3] dark:border-[#2A3554] text-sm font-bold text-center outline-none focus:border-[#2DAAE1]"
            placeholder={`رقم الصفحة (1 - ${totalPages})`}
          />
          <button
            type="submit"
            className="min-h-[42px] px-4 rounded-xl bg-[#2DAAE1] text-white text-xs font-bold"
          >
            انتقال
          </button>
          {quranWird.currentPage !== startPage && (
            <button
              type="button"
              onClick={() => {
                jumpToPage(quranWird.currentPage);
                setSearchOpen(false);
              }}
              className="min-h-[42px] px-3 rounded-xl bg-[#A2185B]/15 text-[#A2185B] dark:text-[#F279B2] text-xs font-bold"
            >
              علامتي ({quranWird.currentPage})
            </button>
          )}
        </form>
      )}

      {/* Mushaf Riwaya Header */}
      <div className="pt-5 pb-2 text-center">
        <p className="text-sm font-semibold text-[#5C6B73] dark:text-[#D3DCF0]">
          القرآن الكريم برواية الإمام ورش
        </p>
      </div>

      {/* Load Previous Page Button if startPage > 1 */}
      {startPage > 1 && (
        <div className="px-4 pb-3 flex justify-center">
          <button
            type="button"
            onClick={() => {
              const prev = Math.max(1, startPage - 2);
              setStartPage(prev);
              setVisibleCount((c) => c + (startPage - prev));
            }}
            className="min-h-[38px] px-4 rounded-full bg-black/5 dark:bg-white/5 text-xs font-semibold text-[#5C6B73] dark:text-[#9AA7C2] inline-flex items-center gap-1.5"
          >
            <ChevronUp className="w-4 h-4" />
            <span>عرض الصفحات السابقة (ص {startPage - 1})</span>
          </button>
        </div>
      )}

      {/* Continuous Vertical Mushaf Pages (Reference Screenshot 3) */}
      <div className="px-4 sm:px-6 pb-8">
        {visiblePages.map((pageObj) => {
          const surahMeta = surahMap.get(pageObj.surahNumber);
          const isMarkedDone = completedSessionPages.includes(pageObj.page);
          const isBookmarked = quranWird.currentPage === pageObj.page;

          return (
            <section key={pageObj.page} dir="rtl" className="pt-4 pb-2">
              <div className="space-y-3">
                {pageObj.blocks.map((block, idx) => {
                  if (block.type === 'surah') {
                    return (
                      <h3
                        key={`s-${pageObj.page}-${idx}`}
                        className="font-mushaf text-center text-2xl sm:text-[26px] text-[#A2185B] dark:text-[#C9A978] pt-3 pb-1"
                      >
                        {block.text}
                      </h3>
                    );
                  }

                  if (block.type === 'basmala') {
                    return (
                      <p
                        key={`b-${pageObj.page}-${idx}`}
                        className="font-mushaf text-center text-[#1C252C] dark:text-[#E8EDF7] pb-1"
                        style={{ fontSize: `${Math.max(20, fontSize - 1)}px`, lineHeight: 1.9 }}
                      >
                        {block.text}
                      </p>
                    );
                  }

                  return (
                    <p
                      key={`t-${pageObj.page}-${idx}`}
                      className="font-mushaf text-[#1C252C] dark:text-[#F0F4FC] text-justify [text-align-last:center] selection:bg-[#2DAAE1]/20"
                      style={{
                        fontSize: `${fontSize}px`,
                        lineHeight: pageObj.page <= 2 ? 2.3 : 2.08,
                      }}
                    >
                      {block.text}
                    </p>
                  );
                })}
              </div>

              {/* Minimalist 3-Column Page Separator (Surah | Page Number | Juz) */}
              <div className="mt-5 pb-3 border-b border-[#E8DCE3] dark:border-[#232D47]">
                <div className="grid grid-cols-3 items-center text-xs text-[#A2185B] dark:text-[#C9A978]">
                  <span className="font-mushaf text-sm text-right truncate">
                    {surahMeta?.title ?? ''}
                  </span>
                  <span className="text-center font-bold tabular-nums text-sm">
                    {pageObj.page}
                  </span>
                  <span className="text-left font-semibold">
                    الجزء {getJuzFromPage(pageObj.page)}
                  </span>
                </div>

                {/* Subtle Wird & Bookmark Quick Actions */}
                <div className="mt-2.5 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleMarkPageRead(pageObj.page)}
                    className={`min-h-[32px] px-3 rounded-full text-[11px] font-bold inline-flex items-center gap-1 transition ${
                      isMarkedDone
                        ? 'bg-[#34C759]/15 text-[#249A42] dark:text-[#4ADE80]'
                        : 'bg-[#A2185B]/10 hover:bg-[#A2185B]/15 text-[#A2185B] dark:text-[#F279B2]'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{isMarkedDone ? 'تم احتساب الصفحة للورد' : 'أتممت هذه الصفحة (+1 للورد)'}</span>
                  </button>

                  {!isBookmarked && (
                    <button
                      type="button"
                      onClick={() => void handleSaveBookmark(pageObj.page)}
                      className="min-h-[32px] px-2.5 rounded-full bg-black/5 dark:bg-white/5 text-[11px] font-semibold text-[#5C6B73] dark:text-[#8E9BB5] inline-flex items-center gap-1"
                    >
                      <Bookmark className="w-3 h-3" />
                      <span>وقف</span>
                    </button>
                  )}
                </div>
              </div>
            </section>
          );
        })}

        {/* Load More Pages Seamlessly */}
        {endPage < totalPages && (
          <div className="pt-5 flex justify-center">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                setVisibleCount((c) => Math.min(totalPages - startPage + 1, c + 4));
              }}
              className="min-h-[44px] px-6 rounded-full bg-[#181F33] dark:bg-[#181F33] text-white dark:text-[#E8EDF7] border border-[#232D47] text-xs font-bold inline-flex items-center gap-2 shadow-sm"
            >
              <span>متابعة القراءة (صفحة {endPage + 1})</span>
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Surah Index Modal */}
      {surahModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md max-h-[82vh] bg-white dark:bg-[#181F33] rounded-t-3xl sm:rounded-3xl border border-[#E8DCE3] dark:border-[#232D47] flex flex-col overflow-hidden shadow-xl">
            <div className="p-4 border-b border-[#EFE5EB] dark:border-[#232D47] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">فهرس السور</h3>
                <p className="text-[11px] text-[#5C6B73] dark:text-[#8E9BB5]">
                  114 سورة • برواية الإمام ورش
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSurahModalOpen(false)}
                className="w-9 h-9 rounded-xl bg-[#FAF7F9] dark:bg-[#0F1423] flex items-center justify-center"
                aria-label="إغلاق الفهرس"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 border-b border-[#EFE5EB] dark:border-[#232D47]">
              <div className="relative">
                <Search className="w-4 h-4 text-[#8C98A0] absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={surahQuery}
                  onChange={(e) => setSurahQuery(e.target.value)}
                  placeholder="ابحث باسم السورة أو رقمها أو رقم الصفحة..."
                  className="w-full min-h-[42px] pr-9 pl-3 rounded-xl bg-[#FAF7F9] dark:bg-[#0F1423] border border-[#E8DCE3] dark:border-[#2A3554] text-xs outline-none focus:border-[#2DAAE1]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#EFE5EB] dark:divide-[#232D47]">
              {filteredSurahs.map((surah) => (
                <button
                  key={surah.number}
                  type="button"
                  onClick={() => {
                    jumpToPage(surah.page);
                    setSurahModalOpen(false);
                    setSurahQuery('');
                  }}
                  className="w-full px-4 py-3 flex items-center justify-between text-right hover:bg-[#FAF7F9] dark:hover:bg-[#0F1423]/60 transition"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-8 h-8 rounded-full bg-[#FAF7F9] dark:bg-[#0F1423] text-[#5C6B73] dark:text-[#9AA7C2] border border-[#E8DCE3] dark:border-[#2A3554] text-xs font-bold flex items-center justify-center">
                      {surah.number}
                    </span>
                    <span className="font-mushaf text-lg text-[#1C252C] dark:text-white">
                      {surah.title}
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-[#C9A978]">ص {surah.page}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Daily Wird Goal Modal */}
      {goalModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#181F33] rounded-3xl p-5 border border-[#E8DCE3] dark:border-[#232D47] space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">هدف الورد القرآني اليومي</h3>
              <button
                type="button"
                onClick={() => setGoalModalOpen(false)}
                className="w-8 h-8 rounded-xl bg-[#FAF7F9] dark:bg-[#0F1423] flex items-center justify-center"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#5C6B73] dark:text-[#8E9BB5]">
              عند إتمام هدفك اليومي يُسجل الورد كمكتمل تلقائياً ويظهر لشريكك فوراً.
            </p>
            <div className="grid grid-cols-4 gap-2">
              {[2, 4, 10, 20].map((goal) => {
                const active = quranWird.dailyGoalPages === goal;
                return (
                  <button
                    key={goal}
                    type="button"
                    onClick={() => {
                      void updateQuranWird({ dailyGoalPages: goal });
                      showToast(`تم ضبط هدف الورد على ${goal} صفحات ✨`, 'success');
                      setGoalModalOpen(false);
                    }}
                    className={`min-h-[48px] rounded-xl text-xs font-bold transition ${
                      active
                        ? 'bg-[#A2185B] text-white'
                        : 'bg-[#FAF7F9] dark:bg-[#0F1423] border border-[#E8DCE3] dark:border-[#2A3554]'
                    }`}
                  >
                    {goal} ص
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
