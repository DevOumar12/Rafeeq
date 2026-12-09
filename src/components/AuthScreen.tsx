import { useState } from 'react';
import { Lock, Mail, User } from 'lucide-react';
import { useRafeekStore } from '../store/useRafeekStore';

export function AuthScreen() {
  const { signInWithEmail, signUpWithEmail, signInWithGoogle } = useRafeekStore();

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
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
        <p className="text-sm text-[#5C6B73] dark:text-[#96A2BC] mt-1">
          مساحتكما الخاصة للأذكار، الورد القرآني، وبناء العادات الراسخة
        </p>
      </div>

      {/* Mode Switcher */}
      <div className="bg-white dark:bg-[#181F33] rounded-2xl p-1.5 grid grid-cols-2 gap-1 mb-5 shadow-sm border border-[#E8DCE3] dark:border-[#232D47]">
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setError(null);
          }}
          className={`min-h-[44px] rounded-xl text-xs font-semibold transition ${
            mode === 'login'
              ? 'bg-[#A2185B] text-white shadow-sm'
              : 'text-[#5C6B73] dark:text-[#96A2BC]'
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
              : 'text-[#5C6B73] dark:text-[#96A2BC]'
          }`}
        >
          حساب جديد
        </button>
      </div>

      {/* Card */}
      <div className="bg-white dark:bg-[#181F33] rounded-2xl p-6 shadow-sm border border-[#E8DCE3] dark:border-[#232D47]">
        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-semibold text-[#5C6B73] dark:text-[#96A2BC] mb-1.5">
                الاسم الكامل
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#8C98A0] absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full min-h-[48px] pr-10 pl-3 rounded-xl bg-[#FAF7F9] dark:bg-[#0F1423] border border-[#E8DCE3] dark:border-[#2A3554] text-sm focus:outline-none focus:border-[#A2185B]"
                  placeholder="الاسم المعروض للشريك"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#5C6B73] dark:text-[#96A2BC] mb-1.5">
              البريد الإلكتروني
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#8C98A0] absolute right-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[48px] pr-10 pl-3 rounded-xl bg-[#FAF7F9] dark:bg-[#0F1423] border border-[#E8DCE3] dark:border-[#2A3554] text-sm focus:outline-none focus:border-[#A2185B]"
                placeholder="name@example.com"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#5C6B73] dark:text-[#96A2BC] mb-1.5">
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
                className="w-full min-h-[48px] pr-10 pl-3 rounded-xl bg-[#FAF7F9] dark:bg-[#0F1423] border border-[#E8DCE3] dark:border-[#2A3554] text-sm focus:outline-none focus:border-[#A2185B]"
                placeholder="••••••••"
              />
            </div>
          </div>

          {error && (
            <p className="text-xs text-[#E11D48] dark:text-[#FB7185] bg-[#E11D48]/10 p-3 rounded-xl">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[48px] rounded-xl bg-[#A2185B] hover:bg-[#87134B] text-white font-semibold text-sm transition disabled:opacity-60"
          >
            {mode === 'signup' ? 'إنشاء حساب' : 'تسجيل الدخول'}
          </button>

          <button
            type="button"
            onClick={async () => {
              const err = await signInWithGoogle();
              if (err) setError(err);
            }}
            className="w-full min-h-[48px] rounded-xl border border-[#E8DCE3] dark:border-[#2A3554] text-sm font-medium hover:bg-[#FAF7F9] dark:hover:bg-[#0F1423] transition"
          >
            المتابعة باستخدام حساب Google
          </button>
        </form>
      </div>
    </div>
  );
}
