import { useEffect, useState } from 'react';
import {
  BookHeart,
  BookOpen,
  CalendarCheck2,
  CircleDot,
  Gamepad2,
  RefreshCw,
  Settings,
  Target,
  WifiOff,
} from 'lucide-react';
import { AdhkarView } from './components/AdhkarView';
import { AuthScreen } from './components/AuthScreen';
import { CheerModal } from './components/CheerModal';
import { GamesView } from './components/GamesView';
import { HabitsView } from './components/HabitsView';
import { MushafView } from './components/MushafView';
import { PairingScreen } from './components/PairingScreen';
import { SettingsModal } from './components/SettingsModal';
import { TasbihView } from './components/TasbihView';
import { TodayView } from './components/TodayView';
import { useRafeekStore } from './store/useRafeekStore';
import type { AdhkarGroupId, TabId } from './types';

export function App() {
  const {
    initialized,
    initialize,
    user,
    couple,
    activeTab,
    setActiveTab,
    isOnline,
    setOnline,
    pendingSyncCount,
    flushSyncQueue,
    refreshCloudData,
    toast,
    showToast,
  } = useRafeekStore();

  const [cheerOpen, setCheerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [adhkarGroup, setAdhkarGroup] = useState<AdhkarGroupId>('morning');

  useEffect(() => {
    void initialize();

    // Detect WhatsApp game invite deep link (?joinGame=XXXXXX)
    try {
      const params = new URLSearchParams(window.location.search);
      const joinCode = params.get('joinGame')?.trim().toUpperCase();
      if (joinCode && joinCode.length >= 4) {
        sessionStorage.setItem('rafeek_pending_join_code', joinCode);
        setActiveTab('games');
        params.delete('joinGame');
        const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {
      // ignore URL parsing errors
    }

    const onOnline = () => {
      setOnline(true);
      void refreshCloudData();
    };
    const onOffline = () => setOnline(false);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshCloudData();
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [initialize, setOnline, setActiveTab, refreshCloudData]);

  if (!initialized) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="inline-flex items-center justify-center dark:bg-[#FAF7F9]/95 dark:px-4 dark:py-2 dark:rounded-2xl animate-pulse">
            <img src="/logo.png" alt="رفيق" className="h-14 w-auto object-contain" />
          </div>
          <p className="text-sm font-semibold text-[#5C6B73] dark:text-[#9BA8B4]">
            جاري تهيئة رفيق...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  if (!couple || !couple.partner2Id) {
    return <PairingScreen />;
  }

  const handleJumpToAdhkar = (group: AdhkarGroupId) => {
    setAdhkarGroup(group);
    setActiveTab('adhkar');
  };

  const navItems: { id: TabId; label: string; icon: typeof CalendarCheck2 }[] = [
    { id: 'today', label: 'اليوم', icon: CalendarCheck2 },
    { id: 'adhkar', label: 'الأذكار', icon: BookHeart },
    { id: 'mushaf', label: 'المصحف', icon: BookOpen },
    { id: 'tasbih', label: 'المسبحة', icon: CircleDot },
    { id: 'habits', label: 'عاداتنا', icon: Target },
    { id: 'games', label: 'الألعاب', icon: Gamepad2 },
  ];

  return (
    <div className="min-h-screen max-w-lg mx-auto flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[#F5F7FA]/92 dark:bg-[#0D121C]/92 backdrop-blur-md px-4 pt-3.5 pb-3 border-b border-[#E7ECF2]/80 dark:border-[#1E273B]/80">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="shrink-0 dark:bg-[#FAF7F9]/95 dark:px-1.5 dark:py-1 dark:rounded-xl">
              <img
                src="/logo.png"
                alt="شعار رفيق"
                className="h-8 w-auto object-contain"
              />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-bold truncate">السلام عليكم، {user.fullName}</h1>
              <p className="text-[11px] text-[#5C6B73] dark:text-[#9BA8B4] truncate">
                خطوة يومية نحو العادة الراسخة
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {!isOnline && (
              <span className="px-2.5 py-1 rounded-full bg-[#2DAAE1]/20 text-[#1B7EA8] dark:text-[#7AD2F6] text-[11px] font-bold inline-flex items-center gap-1">
                <WifiOff className="w-3.5 h-3.5" />
                <span>دون إنترنت</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => {
                void flushSyncQueue();
                void refreshCloudData();
                showToast('تم تحديث إنجازاتك وإنجازات شريكك ✨', 'info');
              }}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-white dark:bg-[#1B2430] border border-[#E8DCE3] dark:border-[#263241] flex items-center justify-center text-[#5C6B73] dark:text-[#9BA8B4] relative"
              aria-label="تحديث ومزامنة"
            >
              <RefreshCw className="w-4 h-4" />
              {pendingSyncCount > 0 && (
                <span className="absolute -top-1 -left-1 w-4 h-4 rounded-full bg-[#2DAAE1] text-[10px] font-bold text-[#1C252C] flex items-center justify-center">
                  {pendingSyncCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-white dark:bg-[#1B2430] border border-[#E8DCE3] dark:border-[#263241] flex items-center justify-center text-[#5C6B73] dark:text-[#9BA8B4]"
              aria-label="الإعدادات"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 pt-4 pb-28">
        {activeTab === 'today' && (
          <TodayView
            onOpenCheerModal={() => setCheerOpen(true)}
            onJumpToAdhkar={handleJumpToAdhkar}
            onOpenMushaf={() => setActiveTab('mushaf')}
            onOpenGames={() => setActiveTab('games')}
          />
        )}
        {activeTab === 'adhkar' && (
          <AdhkarView
            initialGroup={adhkarGroup}
            onOpenMushaf={() => setActiveTab('mushaf')}
          />
        )}
        {activeTab === 'mushaf' && <MushafView />}
        {activeTab === 'tasbih' && <TasbihView />}
        {activeTab === 'habits' && <HabitsView />}
        {activeTab === 'games' && <GamesView />}
      </main>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-md pointer-events-none">
          <div
            className={`px-4 py-3 rounded-2xl shadow-lg text-xs font-bold text-center ${
              toast.tone === 'warm'
                ? 'bg-[#2DAAE1] text-white'
                : toast.tone === 'info'
                  ? 'bg-[#1C252C] text-white dark:bg-[#263241]'
                  : 'bg-[#A2185B] text-white'
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}

      {/* Floating Pill Bottom Navigation Dock */}
      <nav
        aria-label="التنقل الرئيسي"
        className="fixed bottom-0 left-0 right-0 z-30 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1 pointer-events-none"
      >
        <div className="max-w-lg mx-auto pointer-events-auto rounded-[28px] bg-white/96 dark:bg-[#171E2E]/96 backdrop-blur-md border border-[#ECEFF4] dark:border-[#232D47] shadow-[0_8px_30px_rgba(15,23,42,0.10)] dark:shadow-[0_10px_30px_rgba(0,0,0,0.45)] px-1.5 py-1.5">
          <div className="grid grid-cols-6 gap-0.5">
            {navItems.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`min-h-[50px] rounded-2xl flex flex-col items-center justify-center gap-1 transition ${
                    active
                      ? 'bg-[#A2185B]/10 text-[#A2185B] dark:text-[#F279B2] font-bold'
                      : 'text-[#6C7A82] dark:text-[#8E9BA8] hover:text-[#1C252C] dark:hover:text-white'
                  }`}
                >
                  <Icon className={`w-5 h-5 ${active ? 'stroke-[2.4]' : ''}`} />
                  <span className="text-[10px] leading-none">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Modals */}
      <CheerModal open={cheerOpen} onClose={() => setCheerOpen(false)} />
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}

export default App;
