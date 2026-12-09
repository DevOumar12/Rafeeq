import { useMemo, useState } from 'react';
import { ArrowLeft, Minus, Moon, Plus, RotateCcw, Sun, X } from 'lucide-react';
import { useRafeekStore } from '../store/useRafeekStore';

function formatHijriHeader(): { weekday: string; hijriDate: string } {
  const now = new Date();
  try {
    const weekday = new Intl.DateTimeFormat('ar-SA', { weekday: 'long' }).format(now);
    const hijriDate = new Intl.DateTimeFormat('ar-SA-u-ca-islamic', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(now);
    return { weekday, hijriDate };
  } catch {
    return {
      weekday: 'اليوم',
      hijriDate: now.toLocaleDateString('ar-SA'),
    };
  }
}

function formatLastUsed(iso?: string): string {
  if (!iso) return 'جاهز للبدء';
  const diffMs = Date.now() - new Date(iso).getTime();
  if (diffMs < 60_000) return 'منذ قليل';
  if (diffMs < 3_600_000) return `منذ ${Math.floor(diffMs / 60_000)} د`;
  const d = new Date(iso);
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

export function TasbihView() {
  const {
    tasbihPresets,
    activeTasbihId,
    setActiveTasbih,
    incrementTasbih,
    decrementTasbih,
    resetTasbihRound,
    addTasbihPreset,
    theme,
    setTheme,
  } = useRafeekStore();

  const [mode, setMode] = useState<'list' | 'counter'>('list');
  const [showAddModal, setShowAddModal] = useState(false);
  const [newPhrase, setNewPhrase] = useState('');
  const [newTarget, setNewTarget] = useState(33);

  const { weekday, hijriDate } = useMemo(() => formatHijriHeader(), []);

  const activeIndex = Math.max(
    0,
    tasbihPresets.findIndex((p) => p.id === activeTasbihId)
  );
  const active = tasbihPresets[activeIndex] ?? tasbihPresets[0];

  const handleOpenPreset = (id: string) => {
    setActiveTasbih(id);
    setMode('counter');
  };

  const handlePrevPreset = () => {
    const prevIdx = (activeIndex - 1 + tasbihPresets.length) % tasbihPresets.length;
    setActiveTasbih(tasbihPresets[prevIdx].id);
  };

  const handleNextPreset = () => {
    const nextIdx = (activeIndex + 1) % tasbihPresets.length;
    setActiveTasbih(tasbihPresets[nextIdx].id);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPhrase.trim().length < 2) return;
    await addTasbihPreset(newPhrase, newTarget);
    setNewPhrase('');
    setNewTarget(33);
    setShowAddModal(false);
  };

  // --- VIEW 2: Focused Full-Screen Ring Counter (Reference Screenshot 4) ---
  if (mode === 'counter' && active) {
    const rounds = Math.floor(active.count / Math.max(1, active.target));
    const isDark =
      theme === 'dark' ||
      (theme === 'system' &&
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches);

    return (
      <div className="-mx-4 -mt-4 min-h-[calc(100vh-8rem)] flex flex-col justify-between bg-[#FAF7F9] dark:bg-[#0F1423]">
        {/* Top Accent Action Bar (Reference Screenshot 4) */}
        <div className="bg-[#A2185B] text-white px-4 py-3 flex items-center justify-between">
          {/* Pill Controls Group */}
          <div className="flex items-center bg-white/15 rounded-full px-1.5 py-1 divide-x divide-x-reverse divide-white/20">
            <button
              type="button"
              onClick={() => void resetTasbihRound(active.id)}
              className="w-10 h-9 flex items-center justify-center hover:bg-white/15 rounded-full transition"
              title="تصفير الدورة"
              aria-label="تصفير الدورة"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => void decrementTasbih(active.id)}
              className="w-10 h-9 flex items-center justify-center hover:bg-white/15 rounded-full transition"
              title="إنقاص 1"
              aria-label="إنقاص 1"
            >
              <Minus className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
              className="w-10 h-9 flex items-center justify-center hover:bg-white/15 rounded-full transition"
              title="تبديل المظهر"
              aria-label="تبديل المظهر"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMode('list')}
            className="w-10 h-10 rounded-full hover:bg-white/15 flex items-center justify-center transition"
            aria-label="العودة لقائمة التسبيحات"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        </div>

        {/* Center Content: Phrase + Stats + Giant Minimal Ring */}
        <div className="flex-1 flex flex-col items-center justify-center px-6 py-6">
          <h2 className="text-2xl sm:text-3xl font-bold text-center text-[#1C252C] dark:text-white leading-relaxed mb-6">
            {active.phrase}
          </h2>

          {/* Stats Row: Rounds & Total */}
          <div className="w-full max-w-xs grid grid-cols-2 gap-4 text-center mb-8">
            <div>
              <p className="text-xs text-[#6C7A82] dark:text-[#96A2BC] mb-1">عدد الدورات</p>
              <p className="text-lg font-bold tabular-nums text-[#1C252C] dark:text-white">
                {rounds}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#6C7A82] dark:text-[#96A2BC] mb-1">العدد الكلي</p>
              <p className="text-lg font-bold tabular-nums text-[#1C252C] dark:text-white">
                {active.totalLifetime.toLocaleString('en-US')}
              </p>
            </div>
          </div>

          {/* Giant Minimal Circular Counter Button */}
          <button
            type="button"
            onClick={() => void incrementTasbih(active.id)}
            className="w-60 h-60 sm:w-64 sm:h-64 rounded-full border-[6px] border-[#A2185B] dark:border-white bg-white dark:bg-[#060911] shadow-xl flex flex-col items-center justify-center select-none active:scale-95 transition-transform focus:outline-none"
            aria-label="تسبيحة واحدة"
          >
            <span className="text-7xl font-light tabular-nums text-[#1C252C] dark:text-white">
              {active.count}
            </span>
            <span className="text-[11px] text-[#6C7A82] dark:text-[#7D8AA6] mt-2">
              الهدف: {active.target}
            </span>
          </button>
        </div>

        {/* Bottom Prev / Next Pill Buttons (Reference Screenshot 4) */}
        <div className="px-6 pb-6 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={handleNextPreset}
            className="min-h-[48px] rounded-full bg-white dark:bg-[#181F33] border border-[#E8DCE3] dark:border-[#2C3757] text-sm font-bold text-[#1C252C] dark:text-white active:scale-[0.98] transition"
          >
            التالي
          </button>
          <button
            type="button"
            onClick={handlePrevPreset}
            className="min-h-[48px] rounded-full bg-white dark:bg-[#181F33] border border-[#E8DCE3] dark:border-[#2C3757] text-sm font-bold text-[#1C252C] dark:text-white active:scale-[0.98] transition"
          >
            السابق
          </button>
        </div>
      </div>
    );
  }

  // --- VIEW 1: Tasbih Phrase List with Hijri Header & Floating '+' Button (Reference Screenshot 5) ---
  return (
    <div className="space-y-3.5 relative pb-16">
      {/* Hijri Date Banner */}
      <div className="-mx-4 -mt-4 px-5 py-4 bg-gradient-to-l from-[#A2185B] to-[#87134B] text-white flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold text-white/85">{weekday}</p>
          <p className="text-base font-bold mt-0.5">{hijriDate}</p>
        </div>
        <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-white/15">
          {tasbihPresets.length} أذكار
        </span>
      </div>

      {/* Vertical Stack of Sleek Tasbih Cards */}
      <div className="space-y-3 pt-1">
        {tasbihPresets.map((preset) => (
          <div
            key={preset.id}
            onClick={() => handleOpenPreset(preset.id)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') handleOpenPreset(preset.id);
            }}
            className="w-full text-right rounded-2xl p-4 sm:p-5 bg-white dark:bg-[#141A2B] border border-[#E8DCE3] dark:border-[#232D47] shadow-sm active:scale-[0.99] transition cursor-pointer flex items-center justify-between gap-4"
          >
            <div className="flex-1 min-w-0">
              <p className="text-lg sm:text-xl font-bold text-[#1C252C] dark:text-white leading-relaxed">
                {preset.phrase}
              </p>
              <p className="text-sm font-semibold tabular-nums text-[#6C7A82] dark:text-[#96A2BC] mt-1.5">
                {preset.totalLifetime.toLocaleString('en-US')}
              </p>
            </div>

            <div className="flex flex-col items-end justify-between gap-3 shrink-0">
              <span className="text-[11px] text-[#6C7A82] dark:text-[#7D8AA6] tabular-nums">
                {formatLastUsed(preset.lastUsedAt)}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void resetTasbihRound(preset.id);
                }}
                className="w-9 h-9 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-[#6C7A82] dark:text-[#96A2BC] flex items-center justify-center transition"
                title="تصفير الدورة الحالية"
                aria-label="تصفير الدورة"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Floating Add Button (Reference Screenshot 5) */}
      <button
        type="button"
        onClick={() => setShowAddModal(true)}
        className="fixed bottom-24 left-5 z-30 w-14 h-14 rounded-2xl bg-[#A2185B] hover:bg-[#87134B] text-white shadow-lg shadow-[#A2185B]/30 flex items-center justify-center active:scale-95 transition"
        aria-label="إضافة ذكر جديد"
      >
        <Plus className="w-6 h-6" />
      </button>

      {/* Add Custom Tasbih Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
          <form
            onSubmit={handleAdd}
            className="w-full max-w-md bg-white dark:bg-[#181F33] rounded-3xl p-5 border border-[#E8DCE3] dark:border-[#232D47] space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">إضافة ذكر جديد للمسبحة</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="w-8 h-8 rounded-xl bg-[#FAF7F9] dark:bg-[#0F1423] flex items-center justify-center"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              type="text"
              required
              value={newPhrase}
              onChange={(e) => setNewPhrase(e.target.value)}
              placeholder="اكتب الذكر (مثال: لا حول ولا قوة إلا بالله)"
              className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#FAF7F9] dark:bg-[#0F1423] border border-[#E8DCE3] dark:border-[#2A3554] text-sm focus:outline-none focus:border-[#A2185B]"
            />

            <div className="flex items-center gap-2">
              <div className="flex-1">
                <label className="text-[11px] text-[#6C7A82] dark:text-[#8E9BB5] block mb-1">
                  عدد التسبيحات في الدورة
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={newTarget}
                  onChange={(e) => setNewTarget(Number(e.target.value))}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#FAF7F9] dark:bg-[#0F1423] border border-[#E8DCE3] dark:border-[#2A3554] text-sm text-center font-bold"
                />
              </div>
              <button
                type="submit"
                className="self-end min-h-[44px] px-6 rounded-xl bg-[#A2185B] text-white text-sm font-bold"
              >
                إضافة
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
