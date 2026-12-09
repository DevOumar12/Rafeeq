import { useState } from 'react';
import {
  Bell,
  BookOpen,
  ChevronRight,
  Cloud,
  Copy,
  Link2,
  LogOut,
  Palette,
  User,
  WifiOff,
} from 'lucide-react';
import {
  getNotificationPermission,
  requestNotificationPermission,
  showLocalNotification,
} from '../lib/notifications';
import { isSupabaseConfigured } from '../lib/supabase';
import { subscribeToWebPush } from '../lib/webPush';
import { useRafeekStore } from '../store/useRafeekStore';
import type { ThemeMode } from '../types';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const {
    user,
    partner,
    couple,
    theme,
    setTheme,
    quranWird,
    updateQuranWird,
    isOnline,
    isDemoMode,
    pendingSyncCount,
    signOut,
    showToast,
  } = useRafeekStore();

  const [notifPerm, setNotifPerm] = useState(getNotificationPermission());

  if (!open) return null;

  const notifEnabled = notifPerm === 'granted';

  const handleToggleNotifications = async () => {
    if (notifEnabled) {
      showToast('الإشعارات مفعّلة حالياً من إعدادات المتصفح 🔔', 'info');
      return;
    }
    const res = await requestNotificationPermission();
    setNotifPerm(res);
    if (res === 'granted') {
      if (user) {
        await subscribeToWebPush(user.id);
      }
      showLocalNotification('تم تفعيل إشعارات رفيق 🌿', 'ستصلك تنبيهات التشجيع وإنجازات شريكك فورياً.');
    }
  };

  const handleCopyInviteCode = async () => {
    if (!couple?.inviteCode) return;
    try {
      await navigator.clipboard.writeText(couple.inviteCode);
      showToast('تم نسخ رمز الربط الزوجي ✨', 'info');
    } catch {
      showToast(`رمز الربط: ${couple.inviteCode}`, 'info');
    }
  };

  const cycleWirdGoal = () => {
    const goals = [2, 4, 10, 20];
    const nextIdx = (goals.indexOf(quranWird.dailyGoalPages) + 1) % goals.length;
    const nextGoal = goals[nextIdx];
    void updateQuranWird({ dailyGoalPages: nextGoal });
    showToast(`تم ضبط هدف الورد اليومي على ${nextGoal} صفحات`, 'info');
  };

  const themeLabels: Record<ThemeMode, string> = {
    light: 'نهاري',
    dark: 'ليلي',
    system: 'تلقائي',
  };

  const cycleTheme = () => {
    const order: ThemeMode[] = ['dark', 'light', 'system'];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    setTheme(next);
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#FAF7F9] dark:bg-[#0F1423] overflow-y-auto">
      <div className="max-w-lg mx-auto min-h-screen flex flex-col">
        {/* Top Native Header (Reference Screenshot 2) */}
        <header className="sticky top-0 z-10 bg-[#FAF7F9]/95 dark:bg-[#0F1423]/95 backdrop-blur-md px-4 py-4 flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center text-[#1C252C] dark:text-white transition"
            aria-label="رجوع"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
          <h2 className="text-lg font-bold text-[#1C252C] dark:text-white">الإعدادات</h2>
        </header>

        <div className="px-4 pb-10 space-y-5">
          {/* Group 1: Account, Appearance & Wird */}
          <div className="rounded-2xl bg-white dark:bg-[#181F33] border border-[#E8DCE3] dark:border-[#232D47] divide-y divide-[#EFE5EB] dark:divide-[#232D47] overflow-hidden shadow-sm">
            {/* Account Row */}
            <div className="px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <span className="w-9 h-9 rounded-full bg-[#34C759] text-white flex items-center justify-center shrink-0">
                  <User className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#1C252C] dark:text-white truncate">
                    {user?.fullName ?? 'المستخدم'}
                  </p>
                  <p className="text-[11px] text-[#6C7A82] dark:text-[#8E9BB5] truncate">
                    مرتبط مع: {partner?.fullName ?? 'في انتظار الشريك'}
                  </p>
                </div>
              </div>
            </div>

            {/* Couple Invite Code Row */}
            {couple?.inviteCode && (
              <button
                type="button"
                onClick={() => void handleCopyInviteCode()}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-right hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition"
              >
                <div className="flex items-center gap-3.5">
                  <span className="w-9 h-9 rounded-full bg-[#A2185B] text-white flex items-center justify-center shrink-0">
                    <Link2 className="w-4 h-4" />
                  </span>
                  <span className="text-sm font-semibold text-[#1C252C] dark:text-white">
                    رمز الغرفة الزوجية
                  </span>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2DAAE1]">
                  <span>{couple.inviteCode}</span>
                  <Copy className="w-3.5 h-3.5" />
                </span>
              </button>
            )}

            {/* Theme Row */}
            <button
              type="button"
              onClick={cycleTheme}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-right hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition"
            >
              <div className="flex items-center gap-3.5">
                <span className="w-9 h-9 rounded-full bg-[#F59E0B] text-white flex items-center justify-center shrink-0">
                  <Palette className="w-4 h-4" />
                </span>
                <span className="text-sm font-semibold text-[#1C252C] dark:text-white">المظهر</span>
              </div>
              <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#FAF7F9] dark:bg-[#0F1423] text-[#5C6B73] dark:text-[#9AA7C2]">
                {themeLabels[theme]}
              </span>
            </button>

            {/* Daily Quran Wird Goal Row */}
            <button
              type="button"
              onClick={cycleWirdGoal}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-right hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition"
            >
              <div className="flex items-center gap-3.5">
                <span className="w-9 h-9 rounded-full bg-[#2DAAE1] text-white flex items-center justify-center shrink-0">
                  <BookOpen className="w-4 h-4" />
                </span>
                <span className="text-sm font-semibold text-[#1C252C] dark:text-white">
                  هدف الورد القرآني
                </span>
              </div>
              <span className="text-xs font-bold text-[#2DAAE1]">
                {quranWird.dailyGoalPages} صفحات / يوم
              </span>
            </button>

            {/* Cloud Sync Status Row */}
            <div className="px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <span className="w-9 h-9 rounded-full bg-[#8E8E93] text-white flex items-center justify-center shrink-0">
                  {isOnline ? <Cloud className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
                </span>
                <span className="text-sm font-semibold text-[#1C252C] dark:text-white">
                  المزامنة السحابية
                </span>
              </div>
              <span className="text-[11px] font-semibold text-[#6C7A82] dark:text-[#8E9BB5]">
                {isDemoMode
                  ? 'محلي'
                  : isSupabaseConfigured
                    ? isOnline
                      ? 'متصل (Supabase)'
                      : `غير متصل (${pendingSyncCount})`
                    : 'محلي'}
              </span>
            </div>
          </div>

          {/* Group 2: Notifications & Account Actions (Reference Screenshot 2) */}
          <div className="rounded-2xl bg-white dark:bg-[#181F33] border border-[#E8DCE3] dark:border-[#232D47] divide-y divide-[#EFE5EB] dark:divide-[#232D47] overflow-hidden shadow-sm">
            {/* Native Toggle Switch Row */}
            <div className="px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <span className="w-9 h-9 rounded-full bg-[#EF4444] text-white flex items-center justify-center shrink-0">
                  <Bell className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#1C252C] dark:text-white">
                    تفعيل التنبيهات
                  </p>
                  <p className="text-[11px] text-[#6C7A82] dark:text-[#8E9BB5]">
                    {notifEnabled
                      ? 'مفعّلة وجاهزة لإشعارات شريكك'
                      : notifPerm === 'denied'
                        ? 'مرفوضة من إعدادات المتصفح'
                        : 'إشعارات التشجيع والإنجاز الفورية'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={notifEnabled}
                onClick={() => void handleToggleNotifications()}
                className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
                  notifEnabled ? 'bg-[#34C759]' : 'bg-[#D4DCE6] dark:bg-[#2C3757]'
                }`}
              >
                <span
                  className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow-sm transition-transform ${
                    notifEnabled ? 'left-0.5' : 'right-0.5'
                  }`}
                />
              </button>
            </div>

            {/* Sign Out Row */}
            <button
              type="button"
              onClick={() => {
                onClose();
                void signOut();
              }}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-right hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition"
            >
              <div className="flex items-center gap-3.5">
                <span className="w-9 h-9 rounded-full bg-[#E11D48] text-white flex items-center justify-center shrink-0">
                  <LogOut className="w-4 h-4" />
                </span>
                <span className="text-sm font-semibold text-[#E11D48] dark:text-[#FB7185]">
                  تسجيل الخروج
                </span>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
