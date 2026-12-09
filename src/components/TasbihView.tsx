import { useState } from 'react';
import { Plus, RotateCcw, Sparkles } from 'lucide-react';
import { useRafeekStore } from '../store/useRafeekStore';

export function TasbihView() {
  const {
    tasbihPresets,
    activeTasbihId,
    setActiveTasbih,
    incrementTasbih,
    resetTasbihRound,
    addTasbihPreset,
  } = useRafeekStore();

  const [showAdd, setShowAdd] = useState(false);
  const [newPhrase, setNewPhrase] = useState('');
  const [newTarget, setNewTarget] = useState(33);

  const active = tasbihPresets.find((p) => p.id === activeTasbihId) ?? tasbihPresets[0];
  const progress = Math.min((active.count / active.target) * 100, 100);
  const radius = 92;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (progress / 100) * circumference;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPhrase.trim().length < 2) return;
    await addTasbihPreset(newPhrase, newTarget);
    setNewPhrase('');
    setNewTarget(33);
    setShowAdd(false);
  };

  return (
    <div className="space-y-5">
      {/* Preset Chips */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {tasbihPresets.map((preset) => {
          const isCurrent = preset.id === active.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => setActiveTasbih(preset.id)}
              className={`min-h-[44px] px-4 rounded-xl text-xs font-bold whitespace-nowrap transition shrink-0 ${
                isCurrent
                  ? 'bg-[#A2185B] text-white shadow-sm'
                  : 'bg-white dark:bg-[#1B2430] text-[#5C6B73] dark:text-[#9BA8B4] border border-[#E8DCE3] dark:border-[#263241]'
              }`}
            >
              {preset.phrase}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setShowAdd((s) => !s)}
          className="min-w-[44px] min-h-[44px] rounded-xl bg-[#2DAAE1]/20 text-[#1B7EA8] dark:text-[#7AD2F6] flex items-center justify-center shrink-0"
          aria-label="إضافة ذكر مخصص"
        >
          <Plus className="w-5 h-5" />
        </button>
      </div>

      {/* Add Custom Tasbih Form */}
      {showAdd && (
        <form
          onSubmit={handleAdd}
          className="bg-white dark:bg-[#1B2430] rounded-2xl p-4 border border-[#E8DCE3] dark:border-[#263241] space-y-3"
        >
          <input
            type="text"
            required
            value={newPhrase}
            onChange={(e) => setNewPhrase(e.target.value)}
            placeholder="اكتب الذكر (مثال: لا حول ولا قوة إلا بالله)"
            className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#FAF7F9] dark:bg-[#121820] border border-[#E8DCE3] dark:border-[#2A3747] text-sm focus:outline-none focus:border-[#A2185B]"
          />
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={1000}
              value={newTarget}
              onChange={(e) => setNewTarget(Number(e.target.value))}
              className="w-24 min-h-[48px] px-3 rounded-xl bg-[#FAF7F9] dark:bg-[#121820] border border-[#E8DCE3] dark:border-[#2A3747] text-sm text-center font-bold"
            />
            <button
              type="submit"
              className="flex-1 min-h-[48px] rounded-xl bg-[#A2185B] text-white text-sm font-bold"
            >
              إضافة للمسبحة
            </button>
          </div>
        </form>
      )}

      {/* Main Interactive Tasbih Circle */}
      <div className="bg-white dark:bg-[#1B2430] rounded-3xl p-6 shadow-sm border border-[#E8DCE3] dark:border-[#263241] flex flex-col items-center">
        <p className="text-lg font-bold text-center text-[#1C252C] dark:text-white mb-1">
          {active.phrase}
        </p>
        <p className="text-xs text-[#5C6B73] dark:text-[#9BA8B4] mb-6">
          الهدف: {active.target} تسبيحة • الإجمالي الكلي: {active.totalLifetime}
        </p>

        {/* Big Tap Button with Progress Ring (NFR-PF-03: <50ms response) */}
        <button
          type="button"
          onClick={() => void incrementTasbih(active.id)}
          className="relative w-56 h-56 rounded-full flex items-center justify-center select-none active:scale-95 transition-transform focus:outline-none"
          aria-label="تسبيحة واحدة"
        >
          <svg className="w-56 h-56 -rotate-90" viewBox="0 0 220 220">
            <circle
              cx="110"
              cy="110"
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth="12"
              className="text-[#F1EBF0] dark:text-[#121820]"
            />
            <circle
              cx="110"
              cy="110"
              r={radius}
              fill="none"
              stroke={active.count >= active.target ? '#2DAAE1' : '#A2185B'}
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              className="transition-all duration-150"
            />
          </svg>

          <div className="absolute inset-4 rounded-full bg-[#FAF7F9] dark:bg-[#121820] flex flex-col items-center justify-center shadow-inner">
            <span className="text-5xl font-bold text-[#A2185B] dark:text-[#F279B2] tabular-nums">
              {active.count}
            </span>
            <span className="text-xs text-[#5C6B73] dark:text-[#9BA8B4] mt-1">
              من {active.target}
            </span>
          </div>
        </button>

        {/* Actions under counter */}
        <div className="mt-6 flex items-center gap-3 w-full">
          <button
            type="button"
            onClick={() => void resetTasbihRound(active.id)}
            className="flex-1 min-h-[48px] rounded-xl bg-[#FAF7F9] dark:bg-[#121820] border border-[#E8DCE3] dark:border-[#2A3747] text-xs font-bold flex items-center justify-center gap-2 text-[#5C6B73] dark:text-[#9BA8B4]"
          >
            <RotateCcw className="w-4 h-4" />
            <span>تصفير الدورة</span>
          </button>

          <div className="flex-1 min-h-[48px] rounded-xl bg-[#A2185B]/10 text-[#A2185B] dark:text-[#F279B2] text-xs font-bold flex items-center justify-center gap-1.5">
            <Sparkles className="w-4 h-4" />
            <span>محفوظ محلياً</span>
          </div>
        </div>
      </div>
    </div>
  );
}
