import { useState } from 'react';
import { Bell, Cloud, LogOut, Monitor, Moon, Sun, WifiOff, X } from 'lucide-react';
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
  const { user, partner, couple, theme, setTheme, isOnline, isDemoMode, pendingSyncCount, signOut } =
    useRafeekStore();
  const [notifPerm, setNotifPerm] = useState(getNotificationPermission());

  if (!open) return null;

  const handleEnableNotifications = async () => {
    const res = await requestNotificationPermission();
    setNotifPerm(res);
    if (res === 'granted') {
      if (user) {
        await subscribeToWebPush(user.id);
      }
      showLocalNotification('تم تفعيل إشعارات رفيق 🌿', 'ستصلك تنبيهات التشجيع وإنجازات شريكك فورياً.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-[#1B2430] rounded-3xl p-6 shadow-xl space-y-5">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold">الإعدادات</h3>
          <button type="button" onClick={onClose} className="p-2 text-[#8C98A0]" aria-label="إغلاق">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Account & Couple Info */}
        <div className="p-4 rounded-2xl bg-[#FAF7F9] dark:bg-[#121820] space-y-1">
          <p className="text-sm font-bold">{user?.fullName}</p>
          <p className="text-xs text-[#5C6B73] dark:text-[#9BA8B4]">
            مرتبط مع: {partner?.fullName ?? 'في انتظار الشريك'}
            {couple?.inviteCode ? ` • رمز الغرفة: ${couple.inviteCode}` : ''}
          </p>
          <div className="pt-1 flex items-center gap-2 text-[11px] text-[#A2185B] dark:text-[#F279B2]">
            {isOnline ? <Cloud className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            <span>
              {isDemoMode
                ? 'وضع محلي (IndexedDB Offline-First)'
                : isSupabaseConfigured
                  ? isOnline
                    ? 'متصل بسحابة Supabase Realtime'
                    : `وضع عدم الاتصال (${pendingSyncCount} عناصر بانتظار المزامنة)`
                  : 'وضع محلي'}
            </span>
          </div>
        </div>

        {/* Theme Switcher (FR-UI-03) */}
        <div>
          <p className="text-xs font-bold text-[#5C6B73] dark:text-[#9BA8B4] mb-2">المظهر</p>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['light', 'نهاري', Sun],
                ['dark', 'ليلي', Moon],
                ['system', 'تلقائي', Monitor],
              ] as [ThemeMode, string, typeof Sun][]
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTheme(id)}
                className={`min-h-[48px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition ${
                  theme === id
                    ? 'bg-[#A2185B] text-white border-[#A2185B]'
                    : 'bg-[#FAF7F9] dark:bg-[#121820] border-[#E8DCE3] dark:border-[#2A3747]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Notifications (FR-CM-02, FR-IN-02) */}
        <div className="flex items-center justify-between p-4 rounded-2xl bg-[#FAF7F9] dark:bg-[#121820]">
          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-[#A2185B]" />
            <div>
              <p className="text-xs font-bold">إشعارات التشجيع الفورية</p>
              <p className="text-[11px] text-[#5C6B73] dark:text-[#9BA8B4]">
                {notifPerm === 'granted'
                  ? 'مفعّلة وجاهزة'
                  : notifPerm === 'denied'
                    ? 'مرفوضة من إعدادات المتصفح'
                    : 'تفعيل تنبيهات إنجاز الشريك'}
              </p>
            </div>
          </div>
          {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
            <button
              type="button"
              onClick={() => void handleEnableNotifications()}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#A2185B] text-white text-xs font-bold"
            >
              تفعيل
            </button>
          )}
        </div>

        {/* Sign Out */}
        <button
          type="button"
          onClick={() => {
            onClose();
            void signOut();
          }}
          className="w-full min-h-[48px] rounded-xl border border-[#E8DCE3] dark:border-[#2A3747] text-[#B55447] dark:text-[#F09A8E] text-xs font-bold flex items-center justify-center gap-2"
        >
          <LogOut className="w-4 h-4" />
          <span>تسجيل الخروج</span>
        </button>
      </div>
    </div>
  );
}
