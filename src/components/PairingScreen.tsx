import { useState } from 'react';
import { Check, Copy, KeyRound, LogOut, Sparkles } from 'lucide-react';
import { useRafeekStore } from '../store/useRafeekStore';

export function PairingScreen() {
  const { user, couple, createCoupleInvite, joinCoupleByCode, signOut } = useRafeekStore();
  const [inputCode, setInputCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleGenerate = async () => {
    setBusy(true);
    setError(null);
    await createCoupleInvite();
    setBusy(false);
  };

  const handleCopy = async () => {
    if (!couple?.inviteCode) return;
    try {
      await navigator.clipboard.writeText(couple.inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const err = await joinCoupleByCode(inputCode);
    if (err) setError(err);
    setBusy(false);
  };

  return (
    <div className="min-h-screen flex flex-col justify-center px-5 py-10 max-w-md mx-auto">
      <div className="text-center mb-7">
        <div className="inline-flex items-center justify-center mb-3 dark:bg-[#F7F5F0]/95 dark:px-4 dark:py-2 dark:rounded-2xl">
          <img
            src="/logo.png"
            alt="شعار رفيق — Rafeeq"
            className="h-14 w-auto object-contain mx-auto"
          />
        </div>
        <h1 className="text-xl font-bold">ربط الحساب مع شريك حياتك</h1>
        <p className="text-sm text-[#5C6B73] dark:text-[#9BA8B4] mt-1">
          أهلاً {user?.fullName}، أنشئ رمز دعوة خاص لمرة واحدة أو أدخل الرمز الذي وصلك من شريكك.
        </p>
      </div>

      {/* Create Invite Card */}
      <div className="bg-white dark:bg-[#1B2430] rounded-2xl p-5 shadow-sm border border-[#E5E0D5] dark:border-[#263241] mb-4">
        <h2 className="text-sm font-bold mb-1 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#D4A373]" />
          <span>إنشاء رمز دعوة جديد</span>
        </h2>
        <p className="text-xs text-[#5C6B73] dark:text-[#9BA8B4] mb-4">
          صالح لمدة 24 ساعة ويُستخدم مرة واحدة فقط لضمان الخصوصية الكاملة.
        </p>

        {couple?.inviteCode ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between bg-[#F7F5F0] dark:bg-[#121820] border border-dashed border-[#2E7D6B] rounded-xl px-4 py-3">
              <span className="text-2xl font-bold tracking-[0.25em] text-[#2E7D6B] dark:text-[#7CD4BE] select-all">
                {couple.inviteCode}
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="min-w-[48px] min-h-[48px] rounded-xl bg-[#2E7D6B] text-white flex items-center justify-center"
                aria-label="نسخ رمز الدعوة"
              >
                {copied ? <Check className="w-5 h-5" /> : <Copy className="w-5 h-5" />}
              </button>
            </div>
            <p className="text-xs text-[#5C6B73] dark:text-[#9BA8B4] text-center">
              شارك هذا الرمز مع شريكك ليتم تفعيل لوحة التقدم المشترك تلقائياً.
            </p>
          </div>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={handleGenerate}
            className="w-full min-h-[48px] rounded-xl bg-[#2E7D6B] hover:bg-[#256758] text-white text-sm font-semibold transition"
          >
            توليد رمز الدعوة (6 خانات)
          </button>
        )}
      </div>

      {/* Join by Code Card */}
      <form
        onSubmit={handleJoin}
        className="bg-white dark:bg-[#1B2430] rounded-2xl p-5 shadow-sm border border-[#E5E0D5] dark:border-[#263241] space-y-3"
      >
        <h2 className="text-sm font-bold flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#2E7D6B]" />
          <span>لديك رمز دعوة من شريكك؟</span>
        </h2>

        <input
          type="text"
          maxLength={8}
          value={inputCode}
          onChange={(e) => setInputCode(e.target.value.toUpperCase())}
          placeholder="أدخل الرمز (مثال: K7M4P9)"
          className="w-full min-h-[48px] px-4 rounded-xl bg-[#F7F5F0] dark:bg-[#121820] border border-[#E5E0D5] dark:border-[#2A3747] text-center text-base font-bold tracking-[0.2em] uppercase focus:outline-none focus:border-[#2E7D6B]"
        />

        {error && (
          <p className="text-xs text-[#B55447] dark:text-[#F09A8E] bg-[#B55447]/10 p-2.5 rounded-xl">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy || inputCode.trim().length < 6}
          className="w-full min-h-[48px] rounded-xl bg-[#D4A373] hover:bg-[#c59362] disabled:opacity-50 text-[#1C252C] text-sm font-bold transition"
        >
          ربط الحسابين الآن
        </button>
      </form>

      <button
        type="button"
        onClick={() => void signOut()}
        className="mt-6 min-h-[44px] text-xs text-[#5C6B73] dark:text-[#9BA8B4] flex items-center justify-center gap-1.5 hover:text-[#2E7D6B]"
      >
        <LogOut className="w-4 h-4" />
        <span>تسجيل الخروج</span>
      </button>
    </div>
  );
}
