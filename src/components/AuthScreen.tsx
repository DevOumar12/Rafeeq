import { useState } from 'react';
import { HeartHandshake, Lock, Mail, Sparkles, User, ArrowLeft } from 'lucide-react';
import { isSupabaseConfigured } from '../lib/supabase';
import { useRafeekStore } from '../store/useRafeekStore';

export function AuthScreen() {
  const { loginDemo, signInWithEmail, signUpWithEmail, signInWithGoogle } = useRafeekStore();

  const [mode, setMode] = useState<'demo' | 'login' | 'signup'>(
    isSupabaseConfigured ? 'login' : 'demo'
  );
  const [fullName, setFullName] = useState('أحمد');
  const [partnerName, setPartnerName] = useState('سارة');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleDemoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    await loginDemo(fullName, partnerName, true);
    setLoading(false);
  };

  const handleCloudSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const err =
      mode === 'signup'
        ? await signUpWithEmail(fullName, email, password)
        : await signInWithEmail(email, password);
    if (err) setError(err);
    setLoading(false);
  };

  return (
    <div className="min-h-screen flex flex-col justify-center px-5 py-10 max-w-md mx-auto">
      {/* Brand Header */}
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center mb-3 dark:bg-[#FAF7F9]/95 dark:px-4 dark:py-2 dark:rounded-2xl">
          <img
            src="/logo.png"
            alt="شعار رفيق — Rafeeq"
            className="h-16 w-auto object-contain mx-auto"
          />
        </div>
        <p className="text-sm text-[#5C6B73] dark:text-[#9BA8B4] mt-1">
          مساحتكما الخاصة للأذكار، الورد القرآني، وبناء العادات الراسخة
        </p>
      </div>

      {/* Mode Switcher */}
      <div className="bg-white dark:bg-[#1B2430] rounded-2xl p-1.5 grid grid-cols-3 gap-1 mb-5 shadow-sm border border-[#E8DCE3] dark:border-[#263241]">
        <button
          type="button"
          onClick={() => {
            setMode('demo');
            setError(null);
          }}
          className={`min-h-[44px] rounded-xl text-xs font-semibold transition ${
            mode === 'demo'
              ? 'bg-[#A2185B] text-white shadow-sm'
              : 'text-[#5C6B73] dark:text-[#9BA8B4]'
          }`}
        >
          دخول سريع
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setError(null);
          }}
          className={`min-h-[44px] rounded-xl text-xs font-semibold transition ${
            mode === 'login'
              ? 'bg-[#A2185B] text-white shadow-sm'
              : 'text-[#5C6B73] dark:text-[#9BA8B4]'
          }`}
        >
          تسجيل الدخول
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('signup');
            setError(null);
          }}
          className={`min-h-[44px] rounded-xl text-xs font-semibold transition ${
            mode === 'signup'
              ? 'bg-[#A2185B] text-white shadow-sm'
              : 'text-[#5C6B73] dark:text-[#9BA8B4]'
          }`}
        >
          حساب جديد
        </button>
      </div>

      {/* Card */}
      <div className="bg-white dark:bg-[#1B2430] rounded-2xl p-6 shadow-sm border border-[#E8DCE3] dark:border-[#263241]">
        {mode === 'demo' ? (
          <form onSubmit={handleDemoSubmit} className="space-y-4">
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[#A2185B]/10 text-[#A2185B] dark:text-[#F279B2] text-xs leading-relaxed">
              <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                جرّب جميع ميزات «رفيق» فوراً دون الحاجة لمفاتيح سحابية (يعمل بالكامل محلياً مع IndexedDB
                ووضع عدم الاتصال).
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5C6B73] dark:text-[#9BA8B4] mb-1.5">
                اسمك
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#8C98A0] absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full min-h-[48px] pr-10 pl-3 rounded-xl bg-[#FAF7F9] dark:bg-[#121820] border border-[#E8DCE3] dark:border-[#2A3747] text-sm focus:outline-none focus:border-[#A2185B]"
                  placeholder="مثال: أحمد"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5C6B73] dark:text-[#9BA8B4] mb-1.5">
                اسم شريك حياتك
              </label>
              <div className="relative">
                <HeartHandshake className="w-4 h-4 text-[#8C98A0] absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={partnerName}
                  onChange={(e) => setPartnerName(e.target.value)}
                  className="w-full min-h-[48px] pr-10 pl-3 rounded-xl bg-[#FAF7F9] dark:bg-[#121820] border border-[#E8DCE3] dark:border-[#2A3747] text-sm focus:outline-none focus:border-[#A2185B]"
                  placeholder="مثال: سارة"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] rounded-xl bg-[#A2185B] hover:bg-[#87134B] text-white font-semibold text-sm flex items-center justify-center gap-2 transition active:scale-[0.99]"
            >
              <span>ابدأ رحلتكما الآن</span>
              <ArrowLeft className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => void loginDemo(fullName, '', false)}
              className="w-full min-h-[44px] rounded-xl border border-[#E8DCE3] dark:border-[#2A3747] text-xs font-medium text-[#5C6B73] dark:text-[#9BA8B4] hover:bg-[#FAF7F9] dark:hover:bg-[#121820] transition"
            >
              الدخول لتجربة شاشة الربط الزوجي (كود الدعوة)
            </button>
          </form>
        ) : (
          <form onSubmit={handleCloudSubmit} className="space-y-4">
            {!isSupabaseConfigured && (
              <div className="p-3 rounded-xl bg-[#2DAAE1]/15 text-[#1B7EA8] dark:text-[#7AD2F6] text-xs leading-relaxed">
                للتسجيل السحابي، أضف <code>VITE_SUPABASE_URL</code> و{' '}
                <code>VITE_SUPABASE_ANON_KEY</code> في ملف <code>.env</code> ثم نفّذ{' '}
                <code>supabase/schema.sql</code>.
              </div>
            )}

            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold text-[#5C6B73] dark:text-[#9BA8B4] mb-1.5">
                  الاسم الكامل
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#8C98A0] absolute right-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full min-h-[48px] pr-10 pl-3 rounded-xl bg-[#FAF7F9] dark:bg-[#121820] border border-[#E8DCE3] dark:border-[#2A3747] text-sm focus:outline-none focus:border-[#A2185B]"
                    placeholder="الاسم المعروض للشريك"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#5C6B73] dark:text-[#9BA8B4] mb-1.5">
                البريد الإلكتروني
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#8C98A0] absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full min-h-[48px] pr-10 pl-3 rounded-xl bg-[#FAF7F9] dark:bg-[#121820] border border-[#E8DCE3] dark:border-[#2A3747] text-sm focus:outline-none focus:border-[#A2185B]"
                  placeholder="name@example.com"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5C6B73] dark:text-[#9BA8B4] mb-1.5">
                كلمة المرور
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#8C98A0] absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[48px] pr-10 pl-3 rounded-xl bg-[#FAF7F9] dark:bg-[#121820] border border-[#E8DCE3] dark:border-[#2A3747] text-sm focus:outline-none focus:border-[#A2185B]"
                  placeholder="••••••••"
                />
              </div>
            </div>

            {error && (
              <p className="text-xs text-[#B55447] dark:text-[#F09A8E] bg-[#B55447]/10 p-3 rounded-xl">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] rounded-xl bg-[#A2185B] hover:bg-[#87134B] text-white font-semibold text-sm transition"
            >
              {mode === 'signup' ? 'إنشاء حساب' : 'تسجيل الدخول'}
            </button>

            <button
              type="button"
              onClick={async () => {
                const err = await signInWithGoogle();
                if (err) setError(err);
              }}
              className="w-full min-h-[48px] rounded-xl border border-[#E8DCE3] dark:border-[#2A3747] text-sm font-medium hover:bg-[#FAF7F9] dark:hover:bg-[#121820] transition"
            >
              المتابعة باستخدام حساب Google
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
