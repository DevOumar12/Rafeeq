import { create } from 'zustand';
import { ADHKAR_DATA, DEFAULT_TASBIH_PRESETS } from '../data/adhkar';
import {
  calculateStreakFromLogs,
  generateInviteCode,
  getEffectiveDate,
  getPreviousDate,
  validateHabitInput,
} from '../lib/habitEngine';
import { triggerHaptic } from '../lib/hardware';
import { showLocalNotification } from '../lib/notifications';
import { offlineDb } from '../lib/offlineDb';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { triggerPartnerPush } from '../lib/webPush';
import type {
  AdhkarGroupId,
  CheerMessage,
  CoupleInfo,
  DailyLog,
  Habit,
  HabitCategory,
  QuranWird,
  TabId,
  TasbihPreset,
  ThemeMode,
  UserProfile,
} from '../types';

interface ToastMessage {
  id: string;
  text: string;
  tone?: 'success' | 'info' | 'warm';
}

interface RafeekState {
  // App & Connectivity
  initialized: boolean;
  isOnline: boolean;
  isDemoMode: boolean;
  activeTab: TabId;
  theme: ThemeMode;
  toast: ToastMessage | null;
  pendingSyncCount: number;

  // Auth & Couple
  user: UserProfile | null;
  partner: UserProfile | null;
  couple: CoupleInfo | null;

  // Core Data
  habits: Habit[];
  dailyLogs: DailyLog[];
  cheers: CheerMessage[];
  adhkarRemaining: Record<string, number>;
  tasbihPresets: TasbihPreset[];
  activeTasbihId: string;
  quranWird: QuranWird;

  // Actions
  initialize: () => Promise<void>;
  setActiveTab: (tab: TabId) => void;
  setTheme: (theme: ThemeMode) => void;
  setOnline: (online: boolean) => void;
  showToast: (text: string, tone?: ToastMessage['tone']) => void;
  clearToast: () => void;

  // Auth & Pairing
  loginDemo: (name: string, partnerName?: string, paired?: boolean) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<string | null>;
  signUpWithEmail: (fullName: string, email: string, password: string) => Promise<string | null>;
  signInWithGoogle: () => Promise<string | null>;
  signOut: () => Promise<void>;
  createCoupleInvite: () => Promise<string | null>;
  joinCoupleByCode: (code: string) => Promise<string | null>;

  // Habits & Logs
  toggleHabitToday: (habitId: string, asRestDay?: boolean) => Promise<void>;
  toggleHabitForDate: (habitId: string, logDate: string, asRestDay?: boolean) => Promise<void>;
  addHabit: (input: {
    title: string;
    category: HabitCategory;
    targetDays: number;
    isShared: boolean;
    allowRestDay: boolean;
  }) => Promise<string | null>;
  updateHabit: (
    habitId: string,
    patch: Partial<Pick<Habit, 'title' | 'category' | 'targetDays' | 'allowRestDay'>> & {
      isShared?: boolean;
    }
  ) => Promise<string | null>;
  deleteHabit: (habitId: string) => Promise<void>;

  // Adhkar & Quran & Tasbih
  tapDhikr: (dhikrId: string) => Promise<{ completedGroup: AdhkarGroupId | null }>;
  resetAdhkarGroup: (group: AdhkarGroupId) => Promise<void>;
  updateQuranWird: (patch: Partial<QuranWird>) => Promise<void>;
  incrementTasbih: (presetId?: string) => Promise<void>;
  decrementTasbih: (presetId?: string) => Promise<void>;
  resetTasbihRound: (presetId?: string) => Promise<void>;
  setActiveTasbih: (presetId: string) => void;
  addTasbihPreset: (phrase: string, target: number) => Promise<void>;

  // Cheers & Sync
  sendCheer: (message: string) => Promise<void>;
  flushSyncQueue: () => Promise<void>;
  refreshCloudData: () => Promise<void>;
}

const STORAGE_KEY = 'rafeek_local_state_v1';

function buildDefaultHabits(coupleId: string, userId: string): Habit[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'h-morning',
      coupleId,
      ownerId: null,
      title: 'أذكار الصباح',
      category: 'worship',
      targetDays: 21,
      currentStreak: 14,
      allowRestDay: false,
      linkedAdhkar: 'morning',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'h-quran',
      coupleId,
      ownerId: null,
      title: 'الورد القرآني اليومي',
      category: 'worship',
      targetDays: 66,
      currentStreak: 24,
      allowRestDay: false,
      linkedAdhkar: 'quran',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'h-evening',
      coupleId,
      ownerId: null,
      title: 'أذكار المساء',
      category: 'worship',
      targetDays: 21,
      currentStreak: 11,
      allowRestDay: false,
      linkedAdhkar: 'evening',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'h-sleep',
      coupleId,
      ownerId: null,
      title: 'أذكار النوم',
      category: 'worship',
      targetDays: 21,
      currentStreak: 8,
      allowRestDay: false,
      linkedAdhkar: 'sleep',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'h-early-sleep',
      coupleId,
      ownerId: userId,
      title: 'النوم المبكر قبل 11 مساءً',
      category: 'health',
      targetDays: 21,
      currentStreak: 18,
      allowRestDay: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'h-english',
      coupleId,
      ownerId: userId,
      title: 'تعلم اللغة الإنجليزية (20 دقيقة)',
      category: 'learning',
      targetDays: 66,
      currentStreak: 40,
      allowRestDay: true,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function buildSeedLogs(habits: Habit[], userId: string, partnerId: string | null): DailyLog[] {
  const today = getEffectiveDate();
  const logs: DailyLog[] = [];
  const nowIso = new Date().toISOString();

  // Seed realistic streak history for each habit for user
  for (const h of habits) {
    const days = h.currentStreak;
    // Mark morning adhkar and early sleep as completed today in demo
    const includeToday = h.id === 'h-morning' || h.id === 'h-early-sleep';
    const startOffset = includeToday ? 0 : 1;
    for (let i = startOffset; i < days + startOffset; i++) {
      const logDate = getPreviousDate(today, i);
      logs.push({
        id: `log-${h.id}-${userId}-${logDate}`,
        habitId: h.id,
        userId,
        logDate,
        isCompleted: true,
        completedAt: nowIso,
      });
    }
  }

  // Seed partner progress today (e.g., 3 out of 4 shared habits done today)
  if (partnerId) {
    const partnerDoneToday = ['h-morning', 'h-quran', 'h-evening'];
    for (const hid of partnerDoneToday) {
      logs.push({
        id: `log-${hid}-${partnerId}-${today}`,
        habitId: hid,
        userId: partnerId,
        logDate: today,
        isCompleted: true,
        completedAt: nowIso,
      });
    }
  }

  return logs;
}

function defaultAdhkarRemaining(): Record<string, number> {
  const map: Record<string, number> = {};
  for (const item of ADHKAR_DATA) {
    map[item.id] = item.count;
  }
  return map;
}

function applyThemeToDocument(theme: ThemeMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const prefersDark =
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
  root.classList.toggle('dark', isDark);
}

let realtimeCleanup: (() => void) | null = null;
let activeCoupleChannel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
const recentNotifiedLogs = new Map<string, number>();

function formatClockTimeAr(iso: string): string {
  try {
    return new Intl.DateTimeFormat('ar-SA', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export const useRafeekStore = create<RafeekState>((set, get) => {
  const persistSnapshot = async () => {
    const s = get();
    await offlineDb.setKV(STORAGE_KEY, {
      isDemoMode: s.isDemoMode,
      theme: s.theme,
      user: s.user,
      partner: s.partner,
      couple: s.couple,
      habits: s.habits,
      dailyLogs: s.dailyLogs,
      cheers: s.cheers,
      quranWird: s.quranWird,
      activeTasbihId: s.activeTasbihId,
    });
  };

  const fetchCloudCoupleAndPartner = async (
    authUserId: string,
    coupleId: string | null
  ): Promise<{ coupleInfo: CoupleInfo | null; partnerProfile: UserProfile | null }> => {
    if (!supabase || !coupleId) {
      return { coupleInfo: null, partnerProfile: null };
    }

    const { data: cRow } = await supabase
      .from('couples')
      .select('id, invite_code, partner_1_id, partner_2_id, invite_expires_at, created_at')
      .eq('id', coupleId)
      .maybeSingle();

    if (!cRow) {
      return { coupleInfo: null, partnerProfile: null };
    }

    const coupleInfo: CoupleInfo = {
      id: cRow.id,
      inviteCode: cRow.invite_code,
      partner1Id: cRow.partner_1_id,
      partner2Id: cRow.partner_2_id,
      inviteExpiresAt: cRow.invite_expires_at,
      createdAt: cRow.created_at,
    };

    const partnerId =
      cRow.partner_1_id === authUserId ? cRow.partner_2_id : cRow.partner_1_id;
    let partnerProfile: UserProfile | null = null;

    if (partnerId) {
      const { data: pRow } = await supabase
        .from('users')
        .select('id, full_name, email, couple_id')
        .eq('id', partnerId)
        .maybeSingle();
      if (pRow) {
        partnerProfile = {
          id: pRow.id,
          fullName: pRow.full_name,
          email: pRow.email,
          coupleId: pRow.couple_id,
        };
      }
    }

    return { coupleInfo, partnerProfile };
  };

  const syncCloudHabitsAndLogs = async (coupleId: string, userId: string): Promise<void> => {
    if (!supabase || !coupleId) return;

    const { data: hRows } = await supabase
      .from('habits')
      .select('id, couple_id, owner_id, title, category, target_days, current_streak, allow_rest_day, created_at, updated_at')
      .eq('couple_id', coupleId)
      .eq('is_archived', false)
      .order('created_at', { ascending: true });

    if (!hRows) return;

    const habitIds = hRows.map((r) => String(r.id));
    let fetchedLogs: DailyLog[] = [];

    if (habitIds.length > 0) {
      const { data: lRows } = await supabase
        .from('daily_logs')
        .select('id, habit_id, user_id, log_date, is_completed, is_rest_day, completed_at')
        .in('habit_id', habitIds)
        .order('log_date', { ascending: false })
        .limit(5000);

      if (lRows) {
        fetchedLogs = lRows.map((row) => ({
          id: String(row.id),
          habitId: String(row.habit_id),
          userId: String(row.user_id),
          logDate: String(row.log_date),
          isCompleted: Boolean(row.is_completed),
          isRestDay: Boolean(row.is_rest_day),
          completedAt: String(row.completed_at ?? new Date().toISOString()),
        }));
      }
    }

    const today = getEffectiveDate();
    const mappedHabits: Habit[] = hRows.map((r) => {
      const id = String(r.id);
      const streak = calculateStreakFromLogs(id, userId, fetchedLogs, today);
      return {
        id,
        coupleId: String(r.couple_id),
        ownerId: r.owner_id ? String(r.owner_id) : null,
        title: String(r.title),
        category: r.category as HabitCategory,
        targetDays: Number(r.target_days ?? 21),
        currentStreak: streak,
        allowRestDay: Boolean(r.allow_rest_day),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      };
    });

    set({ habits: mappedHabits, dailyLogs: fetchedLogs });
    await persistSnapshot();
  };

  const subscribeSupabaseRealtime = (coupleId: string) => {
    const client = supabase;
    if (!client) return;
    if (realtimeCleanup) {
      realtimeCleanup();
      realtimeCleanup = null;
    }

    const applyIncomingLog = (incoming: DailyLog, habitTitleHint?: string) => {
      set((state) => {
        const exists = state.dailyLogs.some(
          (l) =>
            l.habitId === incoming.habitId &&
            l.userId === incoming.userId &&
            l.logDate === incoming.logDate
        );
        const nextLogs = exists
          ? state.dailyLogs.map((l) =>
              l.habitId === incoming.habitId &&
              l.userId === incoming.userId &&
              l.logDate === incoming.logDate
                ? incoming
                : l
            )
          : [...state.dailyLogs, incoming];
        return { dailyLogs: nextLogs };
      });
      void persistSnapshot();

      const { user, partner, habits } = get();
      if (user && incoming.userId !== user.id && incoming.isCompleted) {
        const dedupeKey = `${incoming.habitId}|${incoming.userId}|${incoming.logDate}|${incoming.completedAt.slice(0, 16)}`;
        const lastAt = recentNotifiedLogs.get(dedupeKey) ?? 0;
        if (Date.now() - lastAt < 8000) return;
        recentNotifiedLogs.set(dedupeKey, Date.now());

        const habit = habits.find((h) => h.id === incoming.habitId);
        const partnerLabel = partner?.fullName ?? 'شريكك';
        const timeStr = formatClockTimeAr(incoming.completedAt);
        const titleText = habit?.title ?? habitTitleHint ?? 'عادة يومية';
        const msg = `${partnerLabel} أتمّ "${titleText}"${timeStr ? ` الساعة ${timeStr}` : ''} 🌿`;
        get().showToast(msg, 'warm');
        showLocalNotification('إنجاز جديد في رفيق ✨', msg);
      }
    };

    const channel = client
      .channel(`rafeek-couple-${coupleId}`, {
        config: {
          broadcast: { self: false },
        },
      })
      .on('broadcast', { event: 'habit_log' }, ({ payload }) => {
        const p = payload as {
          habitId?: string;
          userId?: string;
          logDate?: string;
          isCompleted?: boolean;
          isRestDay?: boolean;
          completedAt?: string;
          habitTitle?: string;
        } | null;
        if (!p?.habitId || !p.userId || !p.logDate) return;
        applyIncomingLog(
          {
            id: `log-${p.habitId}-${p.userId}-${p.logDate}`,
            habitId: p.habitId,
            userId: p.userId,
            logDate: p.logDate,
            isCompleted: Boolean(p.isCompleted),
            isRestDay: Boolean(p.isRestDay),
            completedAt: p.completedAt ?? new Date().toISOString(),
          },
          p.habitTitle
        );
      })
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'couples', filter: `id=eq.${coupleId}` },
        async () => {
          const currentUser = get().user;
          if (!currentUser) return;
          const { coupleInfo, partnerProfile } = await fetchCloudCoupleAndPartner(
            currentUser.id,
            coupleId
          );
          if (coupleInfo) {
            set({ couple: coupleInfo, partner: partnerProfile });
            await persistSnapshot();
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'habits', filter: `couple_id=eq.${coupleId}` },
        () => {
          const currentUser = get().user;
          if (!currentUser) return;
          void syncCloudHabitsAndLogs(coupleId, currentUser.id);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'daily_logs' },
        (payload) => {
          const row = payload.new as Record<string, unknown> | null;
          if (!row || !row.habit_id) return;
          applyIncomingLog({
            id: String(row.id),
            habitId: String(row.habit_id),
            userId: String(row.user_id),
            logDate: String(row.log_date),
            isCompleted: Boolean(row.is_completed),
            isRestDay: Boolean(row.is_rest_day),
            completedAt: String(row.completed_at ?? new Date().toISOString()),
          });
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'cheers', filter: `couple_id=eq.${coupleId}` },
        (payload) => {
          const row = payload.new as Record<string, unknown> | null;
          if (!row) return;
          const { user, partner } = get();
          const msg: CheerMessage = {
            id: String(row.id),
            coupleId: String(row.couple_id),
            senderId: String(row.sender_id),
            senderName: row.sender_id === user?.id ? user?.fullName ?? 'أنت' : partner?.fullName ?? 'شريكك',
            receiverId: String(row.receiver_id),
            message: String(row.message),
            createdAt: String(row.created_at ?? new Date().toISOString()),
          };
          set((state) => ({
            cheers: [msg, ...state.cheers.filter((c) => c.id !== msg.id)].slice(0, 30),
          }));
          if (user && msg.senderId !== user.id) {
            get().showToast(`رسالة تشجيع من ${msg.senderName}: ${msg.message}`, 'warm');
            showLocalNotification(`تشجيع من ${msg.senderName} 💛`, msg.message);
          }
        }
      )
      .subscribe();

    activeCoupleChannel = channel;
    realtimeCleanup = () => {
      if (activeCoupleChannel === channel) {
        activeCoupleChannel = null;
      }
      void client.removeChannel(channel);
    };
  };

  return {
    initialized: false,
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    isDemoMode: !isSupabaseConfigured,
    activeTab: 'today',
    theme: 'system',
    toast: null,
    pendingSyncCount: 0,

    user: null,
    partner: null,
    couple: null,

    habits: [],
    dailyLogs: [],
    cheers: [],
    adhkarRemaining: defaultAdhkarRemaining(),
    tasbihPresets: DEFAULT_TASBIH_PRESETS,
    activeTasbihId: DEFAULT_TASBIH_PRESETS[0].id,
    quranWird: {
      currentPage: 42,
      dailyGoalPages: 4,
      pagesReadToday: 0,
      lastUpdatedDate: getEffectiveDate(),
    },

    initialize: async () => {
      const today = getEffectiveDate();

      // Load saved state from IndexedDB
      const saved = await offlineDb.getKV<Record<string, unknown>>(STORAGE_KEY);
      const savedAdhkar = await offlineDb.getAdhkarProgressForDate(today);
      const savedTasbih = await offlineDb.getTasbihPresets();
      const queue = await offlineDb.getSyncQueue();

      const mergedAdhkar = { ...defaultAdhkarRemaining(), ...savedAdhkar };
      const mergedTasbih = savedTasbih.length > 0 ? savedTasbih : DEFAULT_TASBIH_PRESETS;

      const theme = (saved?.theme as ThemeMode) ?? 'system';
      applyThemeToDocument(theme);

      let quranWird = (saved?.quranWird as QuranWird | undefined) ?? get().quranWird;
      if (quranWird.lastUpdatedDate !== today) {
        quranWird = { ...quranWird, pagesReadToday: 0, lastUpdatedDate: today };
      }

      if (saved?.user) {
        const cachedIsDemo = Boolean(saved.isDemoMode ?? !isSupabaseConfigured);
        const cachedUser = saved.user as UserProfile;
        const cachedCouple = (saved.couple as CoupleInfo | null) ?? null;

        set({
          initialized: true,
          theme,
          isDemoMode: cachedIsDemo,
          user: cachedUser,
          partner: (saved.partner as UserProfile | null) ?? null,
          couple: cachedCouple,
          habits: (saved.habits as Habit[]) ?? [],
          dailyLogs: (saved.dailyLogs as DailyLog[]) ?? [],
          cheers: (saved.cheers as CheerMessage[]) ?? [],
          adhkarRemaining: mergedAdhkar,
          tasbihPresets: mergedTasbih,
          activeTasbihId: (saved.activeTasbihId as string) ?? mergedTasbih[0].id,
          quranWird,
          pendingSyncCount: queue.length,
        });

        if (supabase && !cachedIsDemo) {
          if (cachedCouple?.id) {
            subscribeSupabaseRealtime(cachedCouple.id);
          }

          // Background cloud refresh: heals stale/placeholder couple.partner1Id or missing partner profile
          void (async () => {
            const { data: sessionData } = await supabase.auth.getSession();
            const authUser = sessionData.session?.user;
            if (!authUser) return;

            const { data: uRow } = await supabase
              .from('users')
              .select('id, full_name, email, couple_id')
              .eq('id', authUser.id)
              .maybeSingle();

            const liveCoupleId = uRow?.couple_id ?? cachedCouple?.id ?? null;
            const refreshedUser: UserProfile = {
              id: authUser.id,
              fullName: uRow?.full_name || cachedUser.fullName,
              email: uRow?.email || authUser.email || cachedUser.email,
              coupleId: liveCoupleId,
            };

            const { coupleInfo, partnerProfile } = await fetchCloudCoupleAndPartner(
              authUser.id,
              liveCoupleId
            );

            set({
              user: refreshedUser,
              couple: coupleInfo ?? get().couple,
              partner: partnerProfile ?? get().partner,
            });

            if (coupleInfo?.id && coupleInfo.id !== cachedCouple?.id) {
              subscribeSupabaseRealtime(coupleInfo.id);
            }
            if (coupleInfo?.id) {
              await syncCloudHabitsAndLogs(coupleInfo.id, authUser.id);
            }
            await persistSnapshot();
          })();
        }
        return;
      }

      // Check active Supabase session if configured (including Google OAuth redirect)
      if (supabase) {
        const { data } = await supabase.auth.getSession();
        if (data.session?.user) {
          const authUser = data.session.user;
          const fallbackName =
            (authUser.user_metadata?.full_name as string) ||
            (authUser.user_metadata?.name as string) ||
            authUser.email?.split('@')[0] ||
            'مستخدم رفيق';

          // Ensure row exists in public.users and check existing couple_id
          let coupleId: string | null = null;
          let fullName = fallbackName;

          const { data: existingUser } = await supabase
            .from('users')
            .select('id, full_name, email, couple_id')
            .eq('id', authUser.id)
            .maybeSingle();

          if (existingUser) {
            fullName = existingUser.full_name || fallbackName;
            coupleId = existingUser.couple_id ?? null;
          } else {
            await supabase.from('users').insert({
              id: authUser.id,
              full_name: fallbackName,
              email: authUser.email ?? '',
            });
          }

          const profile: UserProfile = {
            id: authUser.id,
            fullName,
            email: authUser.email ?? '',
            coupleId,
          };

          const { coupleInfo, partnerProfile } = await fetchCloudCoupleAndPartner(
            authUser.id,
            coupleId
          );

          if (coupleInfo?.id) {
            subscribeSupabaseRealtime(coupleInfo.id);
          }

          set({
            initialized: true,
            theme,
            isDemoMode: false,
            user: profile,
            partner: partnerProfile,
            couple: coupleInfo,
            adhkarRemaining: mergedAdhkar,
            tasbihPresets: mergedTasbih,
            quranWird,
            pendingSyncCount: queue.length,
          });
          if (coupleInfo?.id) {
            await syncCloudHabitsAndLogs(coupleInfo.id, authUser.id);
          }
          await persistSnapshot();
          return;
        }
      }

      set({
        initialized: true,
        theme,
        adhkarRemaining: mergedAdhkar,
        tasbihPresets: mergedTasbih,
        quranWird,
        pendingSyncCount: queue.length,
      });
    },

    setActiveTab: (tab) => set({ activeTab: tab }),

    setTheme: (theme) => {
      applyThemeToDocument(theme);
      set({ theme });
      void persistSnapshot();
    },

    setOnline: (online) => {
      set({ isOnline: online });
      if (online) {
        void get().flushSyncQueue();
      }
    },

    showToast: (text, tone = 'success') => {
      const id = String(Date.now());
      set({ toast: { id, text, tone } });
      setTimeout(() => {
        if (get().toast?.id === id) {
          set({ toast: null });
        }
      }, 3600);
    },

    clearToast: () => set({ toast: null }),

    loginDemo: async (name, partnerName = 'سارة', paired = true) => {
      const userId = 'demo-user-1';
      const partnerId = paired ? 'demo-user-2' : null;
      const coupleId = paired ? 'demo-couple-1' : null;
      const now = new Date();
      const expires = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

      const user: UserProfile = {
        id: userId,
        fullName: name.trim() || 'أحمد',
        email: 'ahmed@rafeek.app',
        coupleId,
      };

      const partner: UserProfile | null = paired
        ? {
            id: partnerId!,
            fullName: partnerName.trim() || 'سارة',
            email: 'sara@rafeek.app',
            coupleId,
          }
        : null;

      const couple: CoupleInfo | null = paired
        ? {
            id: coupleId!,
            inviteCode: generateInviteCode(),
            partner1Id: userId,
            partner2Id: partnerId,
            inviteExpiresAt: expires,
            createdAt: now.toISOString(),
          }
        : null;

      const habits = paired ? buildDefaultHabits(coupleId!, userId) : [];
      const dailyLogs = paired ? buildSeedLogs(habits, userId, partnerId) : [];
      const cheers: CheerMessage[] = paired
        ? [
            {
              id: 'cheer-seed-1',
              coupleId: coupleId!,
              senderId: partnerId!,
              senderName: partner!.fullName,
              receiverId: userId,
              message: 'تقبل الله طاعتك، صباحك عامر بذكر الله 🌿',
              createdAt: new Date(Date.now() - 1000 * 60 * 35).toISOString(),
            },
          ]
        : [];

      set({
        isDemoMode: true,
        user,
        partner,
        couple,
        habits,
        dailyLogs,
        cheers,
      });

      await persistSnapshot();
      get().showToast(`مرحباً بك يا ${user.fullName} في رفيق 🌿`, 'success');
    },

    signInWithEmail: async (email, password) => {
      if (!supabase) return 'لم يتم إعداد مفاتيح Supabase بعد — يمكنك الدخول بالوضع التجريبي المحلي.';
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error || !data.user) return error?.message ?? 'تعذر تسجيل الدخول.';

      const { data: existingUser } = await supabase
        .from('users')
        .select('id, full_name, email, couple_id')
        .eq('id', data.user.id)
        .maybeSingle();

      const coupleId = existingUser?.couple_id ?? null;
      const profile: UserProfile = {
        id: data.user.id,
        fullName:
          existingUser?.full_name ||
          (data.user.user_metadata?.full_name as string) ||
          email.split('@')[0],
        email: existingUser?.email || data.user.email || email,
        coupleId,
      };

      const { coupleInfo, partnerProfile } = await fetchCloudCoupleAndPartner(
        data.user.id,
        coupleId
      );

      set({
        isDemoMode: false,
        user: profile,
        couple: coupleInfo,
        partner: partnerProfile,
      });

      if (coupleInfo?.id) {
        subscribeSupabaseRealtime(coupleInfo.id);
        await syncCloudHabitsAndLogs(coupleInfo.id, data.user.id);
      }
      await persistSnapshot();
      return null;
    },

    signUpWithEmail: async (fullName, email, password) => {
      if (!supabase) return 'لم يتم إعداد مفاتيح Supabase بعد — يمكنك الدخول بالوضع التجريبي المحلي.';
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName } },
      });
      if (error || !data.user) return error?.message ?? 'تعذر إنشاء الحساب.';

      const profile: UserProfile = {
        id: data.user.id,
        fullName,
        email,
        coupleId: null,
      };
      await supabase.from('users').upsert({
        id: profile.id,
        full_name: profile.fullName,
        email: profile.email,
      });

      set({ isDemoMode: false, user: profile });
      await persistSnapshot();
      return null;
    },

    signInWithGoogle: async () => {
      if (!supabase) return 'تسجيل الدخول بـ Google يتطلب ربط Supabase في ملف .env.';
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      });
      return error ? error.message : null;
    },

    signOut: async () => {
      if (realtimeCleanup) {
        realtimeCleanup();
        realtimeCleanup = null;
      }
      if (supabase && !get().isDemoMode) {
        await supabase.auth.signOut();
      }
      set({
        user: null,
        partner: null,
        couple: null,
        habits: [],
        dailyLogs: [],
        cheers: [],
        activeTab: 'today',
      });
      await persistSnapshot();
    },

    createCoupleInvite: async () => {
      const { user, isDemoMode } = get();
      if (!user) return null;
      const code = generateInviteCode();
      const now = new Date();
      const expires = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

      if (supabase && !isDemoMode) {
        const { data, error } = await supabase
          .from('couples')
          .insert({
            invite_code: code,
            partner_1_id: user.id,
            invite_expires_at: expires,
          })
          .select()
          .single();
        if (error || !data) {
          get().showToast('تعذر إنشاء رمز الدعوة السحابي.', 'info');
          return null;
        }
        await supabase.from('users').update({ couple_id: data.id }).eq('id', user.id);
        const couple: CoupleInfo = {
          id: data.id,
          inviteCode: data.invite_code,
          partner1Id: data.partner_1_id,
          partner2Id: data.partner_2_id,
          inviteExpiresAt: data.invite_expires_at,
          createdAt: data.created_at,
        };
        set({
          couple,
          user: { ...user, coupleId: couple.id },
        });
        subscribeSupabaseRealtime(couple.id);
        await persistSnapshot();
        return couple.inviteCode;
      }

      const couple: CoupleInfo = {
        id: `couple-${Date.now()}`,
        inviteCode: code,
        partner1Id: user.id,
        partner2Id: null,
        inviteExpiresAt: expires,
        createdAt: now.toISOString(),
      };
      set({ couple, user: { ...user, coupleId: couple.id } });
      await persistSnapshot();
      return code;
    },

    joinCoupleByCode: async (rawCode) => {
      const code = rawCode.trim().toUpperCase();
      if (code.length < 6) return 'الرجاء إدخال رمز دعوة مكون من 6 أحرف أو أرقام.';
      const { user, isDemoMode } = get();
      if (!user) return 'الرجاء تسجيل الدخول أولاً.';

      if (supabase && !isDemoMode) {
        const { data, error } = await supabase.rpc('link_partner_by_code', { p_code: code });
        if (error || !data) {
          return error?.message ?? 'رمز الدعوة غير صالح أو منتهي الصلاحية.';
        }
        const coupleId = String(data);
        const { coupleInfo, partnerProfile } = await fetchCloudCoupleAndPartner(
          user.id,
          coupleId
        );
        const habits = buildDefaultHabits(coupleId, user.id);
        set({
          user: { ...user, coupleId },
          partner: partnerProfile,
          couple: coupleInfo ?? {
            id: coupleId,
            inviteCode: code,
            partner1Id: partnerProfile?.id ?? user.id,
            partner2Id: user.id,
            inviteExpiresAt: new Date().toISOString(),
            createdAt: new Date().toISOString(),
          },
          habits: get().habits.length ? get().habits : habits,
        });
        subscribeSupabaseRealtime(coupleId);
        await persistSnapshot();
        get().showToast('تم الربط بنجاح! مرحباً بكما في مساحتكما الخاصة 🌿', 'success');
        return null;
      }

      // Local Demo linking
      const coupleId = `couple-${Date.now()}`;
      const partnerId = 'demo-partner-linked';
      const partner: UserProfile = {
        id: partnerId,
        fullName: 'شريك حياتك',
        email: 'partner@rafeek.app',
        coupleId,
      };
      const habits = buildDefaultHabits(coupleId, user.id);
      const dailyLogs = buildSeedLogs(habits, user.id, partnerId);

      set({
        user: { ...user, coupleId },
        partner,
        couple: {
          id: coupleId,
          inviteCode: code,
          partner1Id: partnerId,
          partner2Id: user.id,
          inviteExpiresAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        },
        habits,
        dailyLogs,
      });
      await persistSnapshot();
      get().showToast('تم الربط بنجاح! مرحباً بكما في مساحتكما الخاصة 🌿', 'success');
      return null;
    },

    toggleHabitToday: async (habitId, asRestDay = false) => {
      await get().toggleHabitForDate(habitId, getEffectiveDate(), asRestDay);
    },

    toggleHabitForDate: async (habitId, logDate, asRestDay = false) => {
      const { user, dailyLogs, habits, isOnline, isDemoMode } = get();
      if (!user) return;
      const today = getEffectiveDate();

      const existing = dailyLogs.find(
        (l) => l.habitId === habitId && l.userId === user.id && l.logDate === logDate
      );

      let nextLogs: DailyLog[];
      let nowCompleted = false;

      if (existing && (existing.isCompleted || existing.isRestDay)) {
        // Toggle off
        nextLogs = dailyLogs.filter((l) => l.id !== existing.id);
      } else {
        nowCompleted = true;
        const newLog: DailyLog = {
          id: `log-${habitId}-${user.id}-${logDate}`,
          habitId,
          userId: user.id,
          logDate,
          isCompleted: !asRestDay,
          isRestDay: asRestDay,
          completedAt: new Date().toISOString(),
        };
        nextLogs = [...dailyLogs.filter((l) => l.id !== newLog.id), newLog];
      }

      const nextHabits = habits.map((h) => {
        if (h.id !== habitId) return h;
        const nextStreak = calculateStreakFromLogs(h.id, user.id, nextLogs, today);
        return { ...h, currentStreak: nextStreak, updatedAt: new Date().toISOString() };
      });

      if (nowCompleted) {
        triggerHaptic([15, 30, 15]);
        const targetHabit = nextHabits.find((h) => h.id === habitId);
        if (targetHabit && logDate === today) {
          const msg = asRestDay
            ? `تم تسجيل يوم راحة مرن لـ "${targetHabit.title}" دون فقدان السلسلة.`
            : `أحسنت! أتممت "${targetHabit.title}" 🔥 (${targetHabit.currentStreak} يوم)`;
          get().showToast(msg, 'success');
        }
      }

      set({ dailyLogs: nextLogs, habits: nextHabits });
      await persistSnapshot();

      const completedAtIso = new Date().toISOString();
      const targetHabitObj = nextHabits.find((h) => h.id === habitId);

      // 1. Instant WebSocket Broadcast (<50ms live delivery to partner's screen with exact timestamp!)
      if (activeCoupleChannel && !isDemoMode) {
        void activeCoupleChannel.send({
          type: 'broadcast',
          event: 'habit_log',
          payload: {
            habitId,
            userId: user.id,
            logDate,
            isCompleted: nowCompleted && !asRestDay,
            isRestDay: nowCompleted && asRestDay,
            completedAt: completedAtIso,
            habitTitle: targetHabitObj?.title,
          },
        });
      }

      // 2. Durable DB persistence in Supabase daily_logs
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(habitId);
      if (supabase && !isDemoMode && isUuid) {
        const payload = {
          habit_id: habitId,
          user_id: user.id,
          log_date: logDate,
          is_completed: nowCompleted && !asRestDay,
          is_rest_day: nowCompleted && asRestDay,
          completed_at: completedAtIso,
        };
        if (isOnline) {
          const { error: upsertErr } = await supabase.from('daily_logs').upsert(payload, {
            onConflict: 'habit_id,user_id,log_date',
          });
          if (upsertErr) {
            console.warn('[Rafeek] daily_logs upsert error:', upsertErr.message);
          }
          if (nowCompleted && !asRestDay && logDate === today && get().partner) {
            void triggerPartnerPush({
              receiverId: get().partner!.id,
              title: `إنجاز جديد من ${user.fullName} 🌿`,
              body: `أتمّ "${targetHabitObj?.title ?? 'هدفاً يومياً'}" للتو!`,
            });
          }
        } else {
          await offlineDb.enqueueSync({
            id: `sync-log-${habitId}-${logDate}`,
            type: 'upsert_log',
            payload,
            timestamp: Date.now(),
          });
          set({ pendingSyncCount: (await offlineDb.getSyncQueue()).length });
        }
      }
    },

    addHabit: async ({ title, category, targetDays, isShared, allowRestDay }) => {
      const error = validateHabitInput(title, targetDays);
      if (error) return error;

      const { user, couple, habits, isOnline, isDemoMode } = get();
      if (!user || !couple) return 'الرجاء إتمام الربط أولاً.';

      const now = new Date().toISOString();
      const generatedId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `h-${Date.now()}`;
      const newHabit: Habit = {
        id: generatedId,
        coupleId: couple.id,
        ownerId: isShared ? null : user.id,
        title: title.trim(),
        category,
        targetDays,
        currentStreak: 0,
        allowRestDay,
        createdAt: now,
        updatedAt: now,
      };

      set({ habits: [...habits, newHabit] });
      await persistSnapshot();
      get().showToast(`تمت إضافة "${newHabit.title}" بنجاح ✨`, 'success');

      if (supabase && !isDemoMode) {
        const payload = {
          id: newHabit.id,
          couple_id: couple.id,
          owner_id: newHabit.ownerId,
          title: newHabit.title,
          category: newHabit.category,
          target_days: newHabit.targetDays,
          allow_rest_day: newHabit.allowRestDay,
        };
        if (isOnline) {
          await supabase.from('habits').insert(payload);
        } else {
          await offlineDb.enqueueSync({
            id: `sync-habit-${newHabit.id}`,
            type: 'upsert_habit',
            payload,
            timestamp: Date.now(),
          });
          set({ pendingSyncCount: (await offlineDb.getSyncQueue()).length });
        }
      }
      return null;
    },

    updateHabit: async (habitId, patch) => {
      const existing = get().habits.find((h) => h.id === habitId);
      if (!existing) return 'الهدف غير موجود.';

      const nextTitle = patch.title ?? existing.title;
      const nextTarget = patch.targetDays ?? existing.targetDays;
      const error = validateHabitInput(nextTitle, nextTarget);
      if (error) return error;

      const { user } = get();
      const updated: Habit = {
        ...existing,
        title: nextTitle.trim(),
        category: patch.category ?? existing.category,
        targetDays: nextTarget,
        allowRestDay: patch.allowRestDay ?? existing.allowRestDay,
        ownerId:
          patch.isShared === undefined
            ? existing.ownerId
            : patch.isShared
              ? null
              : user?.id ?? existing.ownerId,
        updatedAt: new Date().toISOString(),
      };

      set((state) => ({
        habits: state.habits.map((h) => (h.id === habitId ? updated : h)),
      }));
      await persistSnapshot();
      get().showToast('تم تحديث الهدف بنجاح.', 'info');
      return null;
    },

    deleteHabit: async (habitId) => {
      set((state) => ({
        habits: state.habits.filter((h) => h.id !== habitId),
        dailyLogs: state.dailyLogs.filter((l) => l.habitId !== habitId),
      }));
      await persistSnapshot();
      get().showToast('تم حذف الهدف.', 'info');

      if (supabase && !get().isDemoMode && get().isOnline) {
        await supabase.from('habits').delete().eq('id', habitId);
      }
    },

    tapDhikr: async (dhikrId) => {
      const item = ADHKAR_DATA.find((d) => d.id === dhikrId);
      if (!item) return { completedGroup: null };

      const current = get().adhkarRemaining[dhikrId] ?? item.count;
      if (current <= 0) return { completedGroup: null };

      const nextRemaining = current - 1;
      triggerHaptic(nextRemaining === 0 ? [20, 40, 20] : 12);

      const today = getEffectiveDate();
      const updatedMap = { ...get().adhkarRemaining, [dhikrId]: nextRemaining };
      set({ adhkarRemaining: updatedMap });
      await offlineDb.setDhikrRemaining(today, dhikrId, nextRemaining);

      // Check if entire group is now completed -> auto-complete linked habit (UC-02)
      const groupItems = ADHKAR_DATA.filter((d) => d.group === item.group);
      const allDone = groupItems.every((d) => (updatedMap[d.id] ?? d.count) === 0);
      if (allDone) {
        const linkedHabit = get().habits.find((h) => h.linkedAdhkar === item.group);
        if (linkedHabit && get().user) {
          const alreadyLogged = get().dailyLogs.some(
            (l) =>
              l.habitId === linkedHabit.id &&
              l.userId === get().user!.id &&
              l.logDate === today &&
              l.isCompleted
          );
          if (!alreadyLogged) {
            await get().toggleHabitToday(linkedHabit.id);
          }
        }
        return { completedGroup: item.group };
      }

      return { completedGroup: null };
    },

    resetAdhkarGroup: async (group) => {
      const today = getEffectiveDate();
      const updatedMap = { ...get().adhkarRemaining };
      for (const item of ADHKAR_DATA.filter((d) => d.group === group)) {
        updatedMap[item.id] = item.count;
        await offlineDb.setDhikrRemaining(today, item.id, item.count);
      }
      set({ adhkarRemaining: updatedMap });
    },

    updateQuranWird: async (patch) => {
      const today = getEffectiveDate();
      const prev = get().quranWird;
      const next: QuranWird = {
        ...prev,
        ...patch,
        lastUpdatedDate: today,
      };
      set({ quranWird: next });
      await persistSnapshot();

      // Auto-complete Quran habit if daily goal reached
      if (next.pagesReadToday >= next.dailyGoalPages && get().user) {
        const quranHabit = get().habits.find((h) => h.linkedAdhkar === 'quran');
        if (quranHabit) {
          const alreadyLogged = get().dailyLogs.some(
            (l) =>
              l.habitId === quranHabit.id &&
              l.userId === get().user!.id &&
              l.logDate === today &&
              l.isCompleted
          );
          if (!alreadyLogged) {
            await get().toggleHabitToday(quranHabit.id);
          }
        }
      }
    },

    incrementTasbih: async (presetId) => {
      const id = presetId ?? get().activeTasbihId;
      const list = get().tasbihPresets;
      const target = list.find((p) => p.id === id);
      if (!target) return;

      const nextCount = target.count + 1;
      const reachedTarget = nextCount === target.target;
      triggerHaptic(reachedTarget ? [25, 50, 25] : 14);

      const updated: TasbihPreset = {
        ...target,
        count: nextCount,
        totalLifetime: target.totalLifetime + 1,
        lastUsedAt: new Date().toISOString(),
      };

      set({
        tasbihPresets: list.map((p) => (p.id === id ? updated : p)),
      });
      await offlineDb.saveTasbihPreset(updated);

      if (reachedTarget) {
        get().showToast(`أتممت ${target.target} من "${target.phrase}" 🌿`, 'warm');
      }
    },

    decrementTasbih: async (presetId) => {
      const id = presetId ?? get().activeTasbihId;
      const list = get().tasbihPresets;
      const target = list.find((p) => p.id === id);
      if (!target || target.count <= 0) return;

      triggerHaptic(10);
      const updated: TasbihPreset = {
        ...target,
        count: Math.max(0, target.count - 1),
        totalLifetime: Math.max(0, target.totalLifetime - 1),
      };

      set({
        tasbihPresets: list.map((p) => (p.id === id ? updated : p)),
      });
      await offlineDb.saveTasbihPreset(updated);
    },

    resetTasbihRound: async (presetId) => {
      const id = presetId ?? get().activeTasbihId;
      const list = get().tasbihPresets;
      const target = list.find((p) => p.id === id);
      if (!target) return;

      const updated: TasbihPreset = { ...target, count: 0 };
      set({ tasbihPresets: list.map((p) => (p.id === id ? updated : p)) });
      await offlineDb.saveTasbihPreset(updated);
    },

    setActiveTasbih: (presetId) => {
      set({ activeTasbihId: presetId });
      void persistSnapshot();
    },

    addTasbihPreset: async (phrase, target) => {
      const clean = phrase.trim();
      if (clean.length < 2) return;
      const newPreset: TasbihPreset = {
        id: `t-custom-${Date.now()}`,
        phrase: clean,
        target: Math.max(1, Math.min(1000, target)),
        count: 0,
        totalLifetime: 0,
      };
      set((state) => ({
        tasbihPresets: [...state.tasbihPresets, newPreset],
        activeTasbihId: newPreset.id,
      }));
      await offlineDb.saveTasbihPreset(newPreset);
      await persistSnapshot();
    },

    sendCheer: async (message) => {
      const { user, partner, couple, isOnline, isDemoMode } = get();
      if (!user || !couple) return;

      const cheer: CheerMessage = {
        id: `cheer-${Date.now()}`,
        coupleId: couple.id,
        senderId: user.id,
        senderName: user.fullName,
        receiverId: partner?.id ?? 'partner',
        message,
        createdAt: new Date().toISOString(),
      };

      triggerHaptic(18);
      set((state) => ({ cheers: [cheer, ...state.cheers].slice(0, 30) }));
      await persistSnapshot();
      get().showToast(`تم إرسال رسالة التشجيع إلى ${partner?.fullName ?? 'شريكك'} 💛`, 'warm');

      if (supabase && !isDemoMode) {
        const payload = {
          couple_id: couple.id,
          sender_id: user.id,
          receiver_id: partner?.id ?? user.id,
          message,
        };
        if (isOnline) {
          await supabase.from('cheers').insert(payload);
          if (partner) {
            void triggerPartnerPush({
              receiverId: partner.id,
              title: `رسالة تشجيع من ${user.fullName} 💛`,
              body: message,
            });
          }
        } else {
          await offlineDb.enqueueSync({
            id: `sync-cheer-${cheer.id}`,
            type: 'send_cheer',
            payload,
            timestamp: Date.now(),
          });
          set({ pendingSyncCount: (await offlineDb.getSyncQueue()).length });
        }
      }
    },

    flushSyncQueue: async () => {
      if (!supabase || get().isDemoMode || !get().isOnline) return;
      const queue = await offlineDb.getSyncQueue();
      if (queue.length === 0) return;

      for (const item of queue) {
        try {
          if (item.type === 'upsert_log') {
            await supabase.from('daily_logs').upsert(item.payload, {
              onConflict: 'habit_id,user_id,log_date',
            });
          } else if (item.type === 'upsert_habit') {
            await supabase.from('habits').insert(item.payload);
          } else if (item.type === 'send_cheer') {
            await supabase.from('cheers').insert(item.payload);
          }
          await offlineDb.removeSyncItem(item.id);
        } catch {
          break;
        }
      }

      const remaining = await offlineDb.getSyncQueue();
      set({ pendingSyncCount: remaining.length });
      if (remaining.length === 0) {
        get().showToast('تمت مزامنة بياناتك المسجلة دون إنترنت بنجاح ☁️', 'info');
      }
    },

    refreshCloudData: async () => {
      const { user, couple, isDemoMode, isOnline } = get();
      if (!supabase || isDemoMode || !isOnline || !user || !couple?.id) return;
      await get().flushSyncQueue();
      await syncCloudHabitsAndLogs(couple.id, user.id);
    },
  };
});
