import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  List,
  Minus,
  Plus,
  Search,
  Sparkles,
  Target,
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

export function MushafView() {
  const { quranWird, updateQuranWird, showToast } = useRafeekStore();

  const [data, setData] = useState<MushafData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [viewingPage, setViewingPage] = useState<number>(
    Math.min(604, Math.max(1, quranWird.currentPage || 1))
  );
  const [fontSize, setFontSize] = useState<number>(() => {
    const saved = Number(localStorage.getItem(FONT_SIZE_KEY));
    return saved >= 19 && saved <= 34 ? saved : 24;
  });
  const [wakeLockActive, setWakeLockActive] = useState(false);

  // Modals & Popovers
  const [surahModalOpen, setSurahModalOpen] = useState(false);
  const [surahQuery, setSurahQuery] = useState('');
  const [pageJumpOpen, setPageJumpOpen] = useState(false);
  const [pageJumpInput, setPageJumpInput] = useState(String(viewingPage));
  const [goalModalOpen, setGoalModalOpen] = useState(false);

  // Swipe tracking
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const pageCardRef = useRef<HTMLDivElement | null>(null);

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

  // Keep screen awake while reading the Mushaf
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

  useEffect(() => {
    localStorage.setItem(FONT_SIZE_KEY, String(fontSize));
  }, [fontSize]);

  useEffect(() => {
    setPageJumpInput(String(viewingPage));
  }, [viewingPage]);

  const totalPages = data?.totalPages ?? 604;
  const currentPageObj = data?.pages[viewingPage - 1] ?? null;

  const currentSurah = useMemo(() => {
    if (!data || !currentPageObj) return null;
    return data.surahs.find((s) => s.number === currentPageObj.surahNumber) ?? data.surahs[0] ?? null;
  }, [data, currentPageObj]);

  const filteredSurahs = useMemo(() => {
    if (!data) return [];
    const q = normalizeArabicQuery(surahQuery);
    if (!q) return data.surahs;
    return data.surahs.filter(
      (s) => s.search.includes(q) || String(s.number) === q || String(s.page) === q
    );
  }, [data, surahQuery]);

  const wirdPercent = Math.min(
    100,
    Math.round((quranWird.pagesReadToday / Math.max(1, quranWird.dailyGoalPages)) * 100)
  );
  const wirdCompleted = quranWird.pagesReadToday >= quranWird.dailyGoalPages;
  const isBookmarkedHere = quranWird.currentPage === viewingPage;

  const goToPage = (target: number) => {
    const clamped = Math.min(totalPages, Math.max(1, target));
    setViewingPage(clamped);
    pageCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCompleteCurrentPage = async () => {
    const nextPage = Math.min(totalPages, viewingPage + 1);
    const nextReadCount = quranWird.pagesReadToday + 1;

    if (nextReadCount >= quranWird.dailyGoalPages) {
      triggerHaptic([20, 40, 25]);
    } else {
      triggerHaptic(15);
    }

    await updateQuranWird({
      currentPage: nextPage,
      pagesReadToday: nextReadCount,
    });
    setViewingPage(nextPage);
    pageCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSaveBookmark = async () => {
    triggerHaptic(15);
    await updateQuranWird({ currentPage: viewingPage });
    showToast(`تم حفظ علامة الوقف عند صفحة ${viewingPage} 🔖`, 'info');
  };

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseInt(pageJumpInput, 10);
    if (!Number.isNaN(num) && num >= 1 && num <= totalPages) {
      goToPage(num);
      setPageJumpOpen(false);
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    const dy = e.changedTouches[0].clientY - touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;

    // Horizontal swipe only (ignore vertical scrolling)
    if (Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy) * 1.4) return;

    // RTL book feel: swipe right -> next page, swipe left -> previous page
    if (dx > 0 && viewingPage < totalPages) {
      triggerHaptic(15);
      goToPage(viewingPage + 1);
    } else if (dx < 0 && viewingPage > 1) {
      triggerHaptic(15);
      goToPage(viewingPage - 1);
    }
  };

  if (loading) {
    return (
      <div className="bg-white dark:bg-[#1B2430] rounded-2xl p-10 border border-[#E8DCE3] dark:border-[#263241] text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-[#A2185B]/10 text-[#A2185B] dark:text-[#F279B2] mx-auto flex items-center justify-center animate-pulse">
          <BookOpen className="w-6 h-6" />
        </div>
        <p className="text-sm font-bold">جاري فتح المصحف الشريف...</p>
        <p className="text-xs text-[#5C6B73] dark:text-[#9BA8B4]">
          برواية ورش عن نافع • يُحفظ تلقائياً للقراءة دون إنترنت
        </p>
      </div>
    );
  }

  if (error || !data || !currentPageObj) {
    return (
      <div className="bg-white dark:bg-[#1B2430] rounded-2xl p-8 border border-[#E8DCE3] dark:border-[#263241] text-center space-y-3">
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
    <div className="space-y-3.5" ref={pageCardRef}>
      {/* Daily Wird Compact Progress Header */}
      <div className="bg-white dark:bg-[#1B2430] rounded-2xl p-3.5 shadow-sm border border-[#E8DCE3] dark:border-[#263241]">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#A2185B]/10 text-[#A2185B] dark:text-[#F279B2] flex items-center justify-center shrink-0">
              {wirdCompleted ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : (
                <BookOpen className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-xs font-bold truncate">الورد القرآني اليومي</h2>
                {wirdCompleted && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#2DAAE1]/15 text-[#1B7EA8] dark:text-[#7AD2F6]">
                    مكتمل ✨
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#5C6B73] dark:text-[#9BA8B4]">
                قرأت {quranWird.pagesReadToday} من {quranWird.dailyGoalPages} صفحات • علامة الوقف: ص{' '}
                {quranWird.currentPage}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setGoalModalOpen(true)}
            className="min-h-[36px] px-2.5 rounded-xl bg-[#FAF7F9] dark:bg-[#121820] border border-[#E8DCE3] dark:border-[#2A3747] text-[11px] font-semibold text-[#5C6B73] dark:text-[#9BA8B4] inline-flex items-center gap-1 shrink-0"
          >
            <Target className="w-3.5 h-3.5 text-[#A2185B]" />
            <span>الهدف</span>
          </button>
        </div>

        <div className="h-2 w-full rounded-full bg-[#F1EBF0] dark:bg-[#121820] overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-l from-[#A2185B] to-[#2DAAE1] transition-all duration-500"
            style={{ width: `${wirdPercent}%` }}
          />
        </div>
      </div>

      {/* Mushaf Controls Bar */}
      <div className="flex items-center justify-between gap-2 bg-white dark:bg-[#1B2430] p-2 rounded-2xl border border-[#E8DCE3] dark:border-[#263241]">
        {/* Surah Index Button */}
        <button
          type="button"
          onClick={() => setSurahModalOpen(true)}
          className="min-h-[42px] px-3 rounded-xl bg-[#A2185B]/10 hover:bg-[#A2185B]/15 text-[#A2185B] dark:text-[#F279B2] text-xs font-bold inline-flex items-center gap-1.5 transition"
        >
          <List className="w-4 h-4" />
          <span>الفهرس</span>
        </button>

        {/* Page Jump Pill */}
        <button
          type="button"
          onClick={() => setPageJumpOpen((v) => !v)}
          className="min-h-[42px] px-3 rounded-xl bg-[#FAF7F9] dark:bg-[#121820] border border-[#E8DCE3] dark:border-[#2A3747] text-xs font-bold text-[#1C252C] dark:text-white inline-flex items-center gap-1.5"
        >
          <span>صفحة {viewingPage}</span>
          <span className="text-[11px] text-[#5C6B73] dark:text-[#9BA8B4]">/ {totalPages}</span>
        </button>

        {/* Font Size & Bookmark Controls */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setFontSize((s) => Math.max(19, s - 2))}
            className="w-9 h-9 rounded-xl bg-[#FAF7F9] dark:bg-[#121820] border border-[#E8DCE3] dark:border-[#2A3747] flex items-center justify-center text-[#5C6B73] dark:text-[#9BA8B4]"
            aria-label="تصغير الخط"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setFontSize((s) => Math.min(34, s + 2))}
            className="w-9 h-9 rounded-xl bg-[#FAF7F9] dark:bg-[#121820] border border-[#E8DCE3] dark:border-[#2A3747] flex items-center justify-center text-[#5C6B73] dark:text-[#9BA8B4]"
            aria-label="تكبير الخط"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleSaveBookmark()}
            className={`w-9 h-9 rounded-xl border flex items-center justify-center transition ${
              isBookmarkedHere
                ? 'bg-[#2DAAE1]/15 border-[#2DAAE1]/40 text-[#1B7EA8] dark:text-[#7AD2F6]'
                : 'bg-[#FAF7F9] dark:bg-[#121820] border-[#E8DCE3] dark:border-[#2A3747] text-[#5C6B73] dark:text-[#9BA8B4]'
            }`}
            title="حفظ علامة الوقف في هذه الصفحة"
            aria-label="حفظ علامة الوقف"
          >
            {isBookmarkedHere ? (
              <BookmarkCheck className="w-4 h-4" />
            ) : (
              <Bookmark className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Quick Page Jump Drawer */}
      {pageJumpOpen && (
        <form
          onSubmit={handleJumpSubmit}
          className="bg-white dark:bg-[#1B2430] rounded-2xl p-3 border border-[#A2185B]/30 shadow-sm flex items-center gap-2"
        >
          <input
            type="number"
            min={1}
            max={totalPages}
            value={pageJumpInput}
            onChange={(e) => setPageJumpInput(e.target.value)}
            className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#FAF7F9] dark:bg-[#121820] border border-[#E8DCE3] dark:border-[#2A3747] text-sm font-bold text-center outline-none focus:border-[#A2185B]"
            placeholder={`1 - ${totalPages}`}
          />
          <button
            type="submit"
            className="min-h-[42px] px-4 rounded-xl bg-[#A2185B] text-white text-xs font-bold"
          >
            انتقال
          </button>
          {!isBookmarkedHere && (
            <button
              type="button"
              onClick={() => {
                goToPage(quranWird.currentPage);
                setPageJumpOpen(false);
              }}
              className="min-h-[42px] px-3 rounded-xl bg-[#2DAAE1]/15 text-[#1B7EA8] dark:text-[#7AD2F6] text-xs font-bold"
            >
              علامتي (ص {quranWird.currentPage})
            </button>
          )}
        </form>
      )}

      {/* Ornate Mushaf Page Frame */}
      <article
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative rounded-[24px] p-1.5 bg-gradient-to-br from-[#A2185B]/25 via-[#E8DCE3] to-[#2DAAE1]/30 dark:from-[#A2185B]/35 dark:via-[#263241] dark:to-[#2DAAE1]/35 shadow-md"
      >
        <div className="rounded-[20px] bg-[#FFFDF7] dark:bg-[#151D27] border border-[#E8DCE3]/90 dark:border-[#2A3747] px-4 py-4 sm:px-6 sm:py-5 min-h-[460px] flex flex-col justify-between">
          {/* Page Top Metadata */}
          <div className="flex items-center justify-between text-[11px] pb-3 mb-3 border-b border-[#EFE5EB] dark:border-[#263241]">
            <span className="font-mushaf text-sm text-[#A2185B] dark:text-[#F279B2]">
              {currentSurah?.title ?? ''}
            </span>
            <div className="flex items-center gap-2 text-[#5C6B73] dark:text-[#9BA8B4] font-semibold">
              <span>الجزء {getJuzFromPage(viewingPage)}</span>
              <span>•</span>
              <span className="text-[#1B7EA8] dark:text-[#7AD2F6]">ورش</span>
              {wakeLockActive && (
                <Eye className="w-3.5 h-3.5 text-[#A2185B] dark:text-[#F279B2]" />
              )}
            </div>
          </div>

          {/* Mushaf Page Blocks */}
          <div dir="rtl" className="flex-1 space-y-3">
            {currentPageObj.blocks.map((block, idx) => {
              if (block.type === 'surah') {
                return (
                  <div
                    key={`surah-${idx}`}
                    className="relative my-2 flex items-center justify-center py-2.5 select-none"
                  >
                    <img
                      src="/mushaf/surah-banner.png"
                      alt=""
                      aria-hidden="true"
                      className="w-full max-w-[340px] h-12 sm:h-14 object-contain opacity-90 dark:opacity-75 pointer-events-none"
                    />
                    <span className="font-mushaf absolute inset-0 flex items-center justify-center text-lg sm:text-xl text-[#1C252C] dark:text-[#FFFDF7] pt-0.5">
                      {block.text}
                    </span>
                  </div>
                );
              }

              if (block.type === 'basmala') {
                return (
                  <p
                    key={`basmala-${idx}`}
                    className="font-mushaf text-center text-[#A2185B] dark:text-[#F279B2] my-1.5"
                    style={{ fontSize: `${Math.max(20, fontSize - 1)}px`, lineHeight: 1.9 }}
                  >
                    {block.text}
                  </p>
                );
              }

              return (
                <p
                  key={`text-${idx}`}
                  className="font-mushaf text-[#1C252C] dark:text-[#F2F5F8] text-justify [text-align-last:center] selection:bg-[#A2185B]/20"
                  style={{
                    fontSize: `${fontSize}px`,
                    lineHeight: viewingPage <= 2 ? 2.35 : 2.1,
                  }}
                >
                  {block.text}
                </p>
              );
            })}
          </div>

          {/* Page Footer Medallion */}
          <div className="mt-5 pt-3 border-t border-[#EFE5EB] dark:border-[#263241] flex items-center justify-between text-[11px] text-[#5C6B73] dark:text-[#9BA8B4]">
            <span>اسحب يميناً للتالي</span>
            <span className="inline-flex items-center justify-center min-w-[44px] h-7 px-3 rounded-full bg-[#A2185B]/10 text-[#A2185B] dark:text-[#F279B2] font-bold text-xs">
              {viewingPage}
            </span>
            <span>ويساراً للسابق</span>
          </div>
        </div>
      </article>

      {/* Page Flip + Complete Page for Wird Action Bar */}
      <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2">
        <button
          type="button"
          disabled={viewingPage <= 1}
          onClick={() => {
            triggerHaptic(15);
            goToPage(viewingPage - 1);
          }}
          className="min-h-[48px] px-3.5 rounded-2xl bg-white dark:bg-[#1B2430] border border-[#E8DCE3] dark:border-[#263241] text-xs font-bold flex items-center gap-1 disabled:opacity-40"
          aria-label="الصفحة السابقة"
        >
          <ChevronRight className="w-4 h-4" />
          <span>السابق</span>
        </button>

        <button
          type="button"
          onClick={() => void handleCompleteCurrentPage()}
          className="min-h-[48px] px-4 rounded-2xl bg-[#A2185B] hover:bg-[#87134B] active:scale-[0.98] text-white text-xs font-bold shadow-sm flex items-center justify-center gap-1.5 transition"
        >
          <Sparkles className="w-4 h-4" />
          <span>أتممت الصفحة (+1 للورد)</span>
        </button>

        <button
          type="button"
          disabled={viewingPage >= totalPages}
          onClick={() => {
            triggerHaptic(15);
            goToPage(viewingPage + 1);
          }}
          className="min-h-[48px] px-3.5 rounded-2xl bg-white dark:bg-[#1B2430] border border-[#E8DCE3] dark:border-[#263241] text-xs font-bold flex items-center gap-1 disabled:opacity-40"
          aria-label="الصفحة التالية"
        >
          <span>التالي</span>
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>

      {/* Surah Index Modal */}
      {surahModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md max-h-[82vh] bg-white dark:bg-[#1B2430] rounded-t-3xl sm:rounded-3xl border border-[#E8DCE3] dark:border-[#263241] flex flex-col overflow-hidden shadow-xl">
            <div className="p-4 border-b border-[#EFE5EB] dark:border-[#263241] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">فهرس السور</h3>
                <p className="text-[11px] text-[#5C6B73] dark:text-[#9BA8B4]">
                  114 سورة • برواية ورش عن نافع
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSurahModalOpen(false)}
                className="w-9 h-9 rounded-xl bg-[#FAF7F9] dark:bg-[#121820] flex items-center justify-center"
                aria-label="إغلاق الفهرس"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 border-b border-[#EFE5EB] dark:border-[#263241]">
              <div className="relative">
                <Search className="w-4 h-4 text-[#8C98A0] absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={surahQuery}
                  onChange={(e) => setSurahQuery(e.target.value)}
                  placeholder="ابحث باسم السورة أو رقمها أو رقم الصفحة..."
                  className="w-full min-h-[42px] pr-9 pl-3 rounded-xl bg-[#FAF7F9] dark:bg-[#121820] border border-[#E8DCE3] dark:border-[#2A3747] text-xs outline-none focus:border-[#A2185B]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#EFE5EB] dark:divide-[#263241]">
              {filteredSurahs.map((surah) => {
                const isCurrent = currentSurah?.number === surah.number;
                return (
                  <button
                    key={surah.number}
                    type="button"
                    onClick={() => {
                      goToPage(surah.page);
                      setSurahModalOpen(false);
                      setSurahQuery('');
                    }}
                    className={`w-full px-4 py-3 flex items-center justify-between text-right transition ${
                      isCurrent
                        ? 'bg-[#A2185B]/10'
                        : 'hover:bg-[#FAF7F9] dark:hover:bg-[#121820]/60'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`w-8 h-8 rounded-xl text-xs font-bold flex items-center justify-center ${
                          isCurrent
                            ? 'bg-[#A2185B] text-white'
                            : 'bg-[#FAF7F9] dark:bg-[#121820] text-[#5C6B73] dark:text-[#9BA8B4] border border-[#E8DCE3] dark:border-[#2A3747]'
                        }`}
                      >
                        {surah.number}
                      </span>
                      <span className="font-mushaf text-lg text-[#1C252C] dark:text-white">
                        {surah.title}
                      </span>
                    </div>
                    <span className="text-xs font-semibold text-[#2DAAE1]">ص {surah.page}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Daily Wird Goal Modal */}
      {goalModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#1B2430] rounded-3xl p-5 border border-[#E8DCE3] dark:border-[#263241] space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">هدف الورد القرآني اليومي</h3>
              <button
                type="button"
                onClick={() => setGoalModalOpen(false)}
                className="w-8 h-8 rounded-xl bg-[#FAF7F9] dark:bg-[#121820] flex items-center justify-center"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#5C6B73] dark:text-[#9BA8B4]">
              اختر عدد الصفحات اليومية؛ عند إتمامها يُسجل وردك اليومي كمكتمل تلقائياً ويُحدَّث شريط التقدم لدى شريكك.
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
                      showToast(`تم ضبط هدفك اليومي على ${goal} صفحات ✨`, 'success');
                      setGoalModalOpen(false);
                    }}
                    className={`min-h-[48px] rounded-xl text-xs font-bold transition ${
                      active
                        ? 'bg-[#A2185B] text-white'
                        : 'bg-[#FAF7F9] dark:bg-[#121820] border border-[#E8DCE3] dark:border-[#2A3747]'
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
