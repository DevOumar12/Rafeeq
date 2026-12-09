import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  Dices,
  Gamepad2,
  Globe,
  Lock,
  Mic,
  RotateCcw,
  Sparkles,
  Star,
  Trophy,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { triggerHaptic } from '../lib/hardware';
import {
  applyThreeDiceRoll,
  applyTokenMove,
  chooseBestAiMove,
  createInitialLudoState,
  getMovableTokenIds,
  getMovableTokenIdsForDie,
  getTokenCoords,
  HOME_STRETCH_COORDS,
  MAIN_TRACK_COORDS,
  normalizeGameState,
  rollThreeDice,
  SAFE_TRACK_INDICES,
  selectDieIndex,
  type LudoGameState,
  type LudoMode,
  type LudoPlayer,
  type LudoVariant,
} from '../lib/ludoEngine';
import {
  fetchOnlineLudoMatch,
  subscribeOnlineLudoMatch,
  upsertOnlineLudoMatch,
} from '../lib/ludoRealtime';
import { offlineDb } from '../lib/offlineDb';
import { isSupabaseConfigured } from '../lib/supabase';
import { useRafeekStore } from '../store/useRafeekStore';
import { VoiceChatBar } from './VoiceChatBar';

const SIX_SCORE_KEY = 'rafeek_six_scores_v1';

interface SixScores {
  player0: number;
  player1: number;
}

const GAME_REACTIONS = [
  'سيس! 🔥',
  'يا سلام! 🎯',
  'انتظر دوري 😄',
  'بالتوفيق يا رفيقي 💛',
];

function DiceFace({
  value,
  selected,
  used,
  isSix,
  disabled,
  delayMs = 0,
  onClick,
}: {
  value: number;
  selected: boolean;
  used: boolean;
  isSix: boolean;
  disabled: boolean;
  delayMs?: number;
  onClick?: () => void;
}) {
  const pipMap: Record<number, number[]> = {
    1: [4],
    2: [2, 6],
    3: [2, 4, 6],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };
  const activePips = pipMap[value] ?? pipMap[6];

  return (
    <button
      type="button"
      disabled={disabled || used}
      onClick={onClick}
      style={{ animationDelay: `${delayMs}ms` }}
      className={`relative w-14 h-14 rounded-2xl p-2 grid grid-cols-3 grid-rows-3 gap-0.5 transition-all animate-dice-pop ${
        used
          ? 'bg-black/5 dark:bg-white/5 border border-[#E8DCE3] dark:border-[#232D47] opacity-40 scale-90 cursor-default'
          : selected
            ? 'bg-white dark:bg-[#0F1423] border-2 border-[#2DAAE1] ring-4 ring-[#2DAAE1]/25 scale-105 shadow-lg cursor-pointer'
            : isSix
              ? 'bg-white dark:bg-[#0F1423] border-2 border-[#A2185B] shadow-md hover:scale-105 cursor-pointer'
              : 'bg-white dark:bg-[#0F1423] border-2 border-[#E8DCE3] dark:border-[#2C3757] shadow-sm hover:scale-105 cursor-pointer'
      }`}
      aria-label={`نرد ${value}`}
    >
      {Array.from({ length: 9 }).map((_, idx) => (
        <span
          key={idx}
          className={`w-2 h-2 rounded-full m-auto transition-opacity ${
            activePips.includes(idx)
              ? isSix
                ? 'bg-[#A2185B] dark:bg-[#F279B2] opacity-100'
                : 'bg-[#1C252C] dark:bg-white opacity-100'
              : 'opacity-0'
          }`}
        />
      ))}

      {used && (
        <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/15 dark:bg-black/35">
          <Check className="w-6 h-6 text-[#34C759] stroke-[3]" />
        </span>
      )}

      {!used && isSix && (
        <span className="absolute -top-2 -right-2 px-1.5 py-0.5 rounded-full bg-[#A2185B] text-white text-[9px] font-bold shadow-xs">
          سيس
        </span>
      )}
    </button>
  );
}

/** Custom SVG Animated Dice Cup (كأس النرد) holding 3 dice */
function DiceCupIcon({ cupState }: { cupState: 'idle' | 'shaking' | 'tipping' }) {
  return (
    <div
      className={`relative w-16 h-16 flex items-center justify-center select-none ${
        cupState === 'shaking'
          ? 'animate-cup-shake'
          : cupState === 'tipping'
            ? 'animate-cup-tip'
            : ''
      }`}
    >
      <svg viewBox="0 0 64 64" className="w-15 h-15 drop-shadow-md">
        <defs>
          <linearGradient id="cupBody" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#C42573" />
            <stop offset="55%" stopColor="#A2185B" />
            <stop offset="100%" stopColor="#6D0E3D" />
          </linearGradient>
          <linearGradient id="cupRim" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#7AD2F6" />
            <stop offset="50%" stopColor="#2DAAE1" />
            <stop offset="100%" stopColor="#7AD2F6" />
          </linearGradient>
        </defs>

        {/* Cup Body */}
        <path
          d="M14 14 L50 14 L44 54 C43.5 57.5 40.5 59 32 59 C23.5 59 20.5 57.5 20 54 Z"
          fill="url(#cupBody)"
          stroke="#F279B2"
          strokeWidth="1.5"
        />
        {/* Ornamental Band */}
        <path d="M16.5 26 L47.5 26" stroke="url(#cupRim)" strokeWidth="2.5" strokeLinecap="round" />
        {/* Cup Rim Ellipse */}
        <ellipse cx="32" cy="14" rx="18" ry="5" fill="#181F33" stroke="url(#cupRim)" strokeWidth="2" />
        {/* 3 Mini Dice Peeking Inside Cup */}
        <rect x="21" y="10" width="7" height="7" rx="1.8" fill="#FFFFFF" transform="rotate(-12 24 13)" />
        <circle cx="24.5" cy="13.5" r="1" fill="#A2185B" />
        <rect x="29" y="9" width="7" height="7" rx="1.8" fill="#FFFFFF" transform="rotate(8 32 12)" />
        <circle cx="31" cy="11.5" r="0.9" fill="#1C252C" />
        <circle cx="34" cy="13.5" r="0.9" fill="#1C252C" />
        <rect x="36" y="10.5" width="7" height="7" rx="1.8" fill="#FFFFFF" transform="rotate(16 39 14)" />
        <circle cx="39.5" cy="14" r="1" fill="#2DAAE1" />
      </svg>
    </div>
  );
}

export function GamesView() {
  const { user, partner, couple, isDemoMode, sendCheer, showToast } = useRafeekStore();

  // Games Hub state: null = show Games List, 'six' = inside Six (سيس) game
  const [selectedGame, setSelectedGame] = useState<'six' | null>(null);

  const canUseCloudRealtime = isSupabaseConfigured && !isDemoMode && Boolean(couple?.id && user?.id);

  // Seat assignment for online mode: partner_1 is always Seat 0 (Berry), partner_2 is Seat 1 (Sky Blue)
  const myOnlineSeat: LudoPlayer = useMemo(() => {
    if (!couple || !user) return 0;
    return couple.partner1Id === user.id ? 0 : 1;
  }, [couple, user]);

  const [game, setGame] = useState<LudoGameState>(() =>
    createInitialLudoState(canUseCloudRealtime ? 'online' : 'pass_and_play', 'classic')
  );
  const [cupState, setCupState] = useState<'idle' | 'shaking' | 'tipping'>('idle');
  const [scores, setScores] = useState<SixScores>({ player0: 0, player1: 0 });
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [partnerOnline, setPartnerOnline] = useState(false);
  const [syncingOnline, setSyncingOnline] = useState(false);

  const aiTimerRef = useRef<number | null>(null);
  const holdStartRef = useRef<number>(0);
  const shakeHapticRef = useRef<number | null>(null);
  const lastRecordedWinnerRef = useRef<string | null>(null);

  const playerNames: [string, string] = useMemo(() => {
    const myName = user?.fullName ?? 'أنت';
    const partnerName = partner?.fullName ?? 'شريكك';

    if (game.mode === 'vs_ai') {
      return [myName, 'رفيق الذكي (AI)'];
    }
    if (game.mode === 'online') {
      return myOnlineSeat === 0 ? [myName, partnerName] : [partnerName, myName];
    }
    return [myName, partnerName];
  }, [user?.fullName, partner?.fullName, game.mode, myOnlineSeat]);

  useEffect(() => {
    void offlineDb.getKV<SixScores>(SIX_SCORE_KEY).then((saved) => {
      if (saved) setScores(saved);
    });
  }, []);

  const recordWin = useCallback((winner: LudoPlayer, signature: string) => {
    if (lastRecordedWinnerRef.current === signature) return;
    lastRecordedWinnerRef.current = signature;
    setScores((prev) => {
      const next: SixScores = {
        player0: winner === 0 ? prev.player0 + 1 : prev.player0,
        player1: winner === 1 ? prev.player1 + 1 : prev.player1,
      };
      void offlineDb.setKV(SIX_SCORE_KEY, next);
      return next;
    });
  }, []);

  const pushOnlineState = useCallback(
    async (nextState: LudoGameState) => {
      if (nextState.mode !== 'online' || !canUseCloudRealtime || !couple || !user) return;
      const p0 = couple.partner1Id;
      const p1 = couple.partner2Id ?? partner?.id ?? user.id;
      await upsertOnlineLudoMatch({
        coupleId: couple.id,
        player0Id: p0,
        player1Id: p1,
        state: nextState,
        updatedBy: user.id,
      });
    },
    [canUseCloudRealtime, couple, user, partner?.id]
  );

  // Subscribe to Supabase Realtime + Presence when inside Six (سيس) in Online mode
  useEffect(() => {
    if (selectedGame !== 'six' || game.mode !== 'online' || !canUseCloudRealtime || !couple || !user) {
      setRealtimeConnected(false);
      setPartnerOnline(false);
      return;
    }

    let active = true;
    setSyncingOnline(true);

    void fetchOnlineLudoMatch(couple.id).then((row) => {
      if (!active) return;
      setSyncingOnline(false);
      if (row?.state) {
        setGame(normalizeGameState(row.state, 'online'));
      } else {
        const fresh = createInitialLudoState('online', game.variant);
        setGame(fresh);
        void pushOnlineState(fresh);
      }
    });

    const unsubscribe = subscribeOnlineLudoMatch({
      coupleId: couple.id,
      userId: user.id,
      onStatusChange: (connected) => {
        if (active) setRealtimeConnected(connected);
      },
      onPresenceChange: (present) => {
        if (active) setPartnerOnline(present);
      },
      onRemoteState: (remoteState, updatedBy) => {
        if (!active) return;
        const normalized = normalizeGameState(remoteState, 'online');
        setGame(normalized);
        if (updatedBy && updatedBy !== user.id) {
          triggerHaptic(12);
          if (normalized.winner !== null) {
            recordWin(normalized.winner, `${normalized.winner}-${normalized.lastEvent}`);
            showToast(`🏆 فاز ${playerNames[normalized.winner]} في لعبة Six (سيس)!`, 'warm');
          }
        }
      },
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [
    selectedGame,
    game.mode,
    canUseCloudRealtime,
    couple,
    user,
    game.variant,
    pushOnlineState,
    recordWin,
    playerNames,
    showToast,
  ]);

  const movableIds = useMemo(() => getMovableTokenIds(game), [game]);

  const isMyTurn = useMemo(() => {
    if (game.winner !== null) return false;
    if (game.mode === 'pass_and_play') return true;
    if (game.mode === 'vs_ai') return game.currentTurn === 0;
    return game.currentTurn === myOnlineSeat;
  }, [game.winner, game.mode, game.currentTurn, myOnlineSeat]);

  const stopShakeHaptics = () => {
    if (shakeHapticRef.current !== null) {
      window.clearInterval(shakeHapticRef.current);
      shakeHapticRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopShakeHaptics();
  }, []);

  const executeCupSpill = () => {
    stopShakeHaptics();
    setCupState('tipping');
    triggerHaptic([18, 30, 22]);

    window.setTimeout(() => {
      const rolled = rollThreeDice();
      const { nextState } = applyThreeDiceRoll(game, rolled, playerNames);
      setCupState('idle');
      setGame(nextState);
      void pushOnlineState(nextState);
    }, 420);
  };

  // Hold-to-shake Dice Cup (or quick tap to shake & spill 3 dice!)
  const handleCupPointerDown = () => {
    if (cupState !== 'idle' || game.hasRolled || !isMyTurn) return;
    holdStartRef.current = Date.now();
    setCupState('shaking');
    triggerHaptic(15);
    stopShakeHaptics();
    shakeHapticRef.current = window.setInterval(() => {
      triggerHaptic(10);
    }, 150);
  };

  const handleCupPointerUp = () => {
    if (cupState !== 'shaking') return;
    const heldMs = Date.now() - holdStartRef.current;
    const minShakeMs = 380;
    if (heldMs < minShakeMs) {
      window.setTimeout(() => {
        executeCupSpill();
      }, minShakeMs - heldMs);
    } else {
      executeCupSpill();
    }
  };

  const handleSelectDie = (idx: number) => {
    if (!isMyTurn || !game.hasRolled) return;
    const next = selectDieIndex(game, idx);
    if (next !== game) {
      triggerHaptic(10);
      setGame(next);
      void pushOnlineState(next);
    }
  };

  const handleMoveToken = (tokenId: number) => {
    if (!isMyTurn) return;
    const { nextState, captured, reachedHome } = applyTokenMove(game, tokenId, playerNames);
    if (nextState === game) return;

    triggerHaptic(captured ? [30, 40, 30] : reachedHome ? [20, 30, 20] : 15);
    setGame(nextState);
    void pushOnlineState(nextState);

    if (nextState.winner !== null) {
      triggerHaptic([40, 50, 40, 50, 80]);
      recordWin(nextState.winner, `${nextState.winner}-${Date.now()}`);
      showToast(`🏆 فاز ${playerNames[nextState.winner]} في لعبة Six (سيس)!`, 'warm');
    }
  };

  // AI Turn Automation in vs_ai mode (handles 3 dice sequentially!)
  useEffect(() => {
    if (selectedGame !== 'six' || game.mode !== 'vs_ai' || game.currentTurn !== 1 || game.winner !== null) {
      return;
    }

    if (!game.hasRolled && cupState === 'idle') {
      aiTimerRef.current = window.setTimeout(() => {
        setCupState('shaking');
        window.setTimeout(() => {
          setCupState('tipping');
          window.setTimeout(() => {
            const rolled = rollThreeDice();
            setCupState('idle');
            setGame((curr) => {
              if (curr.currentTurn !== 1 || curr.hasRolled) return curr;
              return applyThreeDiceRoll(curr, rolled, playerNames).nextState;
            });
          }, 380);
        }, 420);
      }, 650);
    } else if (game.hasRolled) {
      aiTimerRef.current = window.setTimeout(() => {
        setGame((curr) => {
          const aiMove = chooseBestAiMove(curr);
          if (aiMove === null) return curr;
          const res = applyTokenMove(curr, aiMove, playerNames);
          if (res.nextState.winner !== null) {
            recordWin(res.nextState.winner, `${res.nextState.winner}-${Date.now()}`);
            showToast(`🏆 فاز ${playerNames[res.nextState.winner]} في لعبة Six (سيس)!`, 'warm');
          }
          return res.nextState;
        });
      }, 650);
    }

    return () => {
      if (aiTimerRef.current) window.clearTimeout(aiTimerRef.current);
    };
  }, [selectedGame, game, cupState, playerNames, showToast, recordWin]);

  const restartGame = (mode: LudoMode = game.mode, variant: LudoVariant = game.variant) => {
    if (aiTimerRef.current) window.clearTimeout(aiTimerRef.current);
    stopShakeHaptics();
    lastRecordedWinnerRef.current = null;
    setCupState('idle');
    const fresh = createInitialLudoState(mode, variant);
    setGame(fresh);
    if (mode === 'online') {
      void pushOnlineState(fresh);
    }
  };

  // Precompute lookup maps for 15x15 board
  const safeCoordSet = useMemo(() => {
    const s = new Set<string>();
    for (const idx of SAFE_TRACK_INDICES) {
      const [r, c] = MAIN_TRACK_COORDS[idx];
      s.add(`${r},${c}`);
    }
    return s;
  }, []);

  const homeStretchP0 = useMemo(() => {
    const map = new Map<string, number>();
    HOME_STRETCH_COORDS[0].forEach(([r, c], idx) => map.set(`${r},${c}`, idx + 1));
    return map;
  }, []);
  const homeStretchP1 = useMemo(() => {
    const map = new Map<string, number>();
    HOME_STRETCH_COORDS[1].forEach(([r, c], idx) => map.set(`${r},${c}`, idx + 1));
    return map;
  }, []);

  const tokensByCell = useMemo(() => {
    const map = new Map<string, typeof game.tokens>();
    for (const t of game.tokens) {
      const [r, c] = getTokenCoords(t);
      const key = `${r},${c}`;
      const list = map.get(key) ?? [];
      list.push(t);
      map.set(key, list);
    }
    return map;
  }, [game.tokens]);

  // ============================================================================
  // GAMES HUB LIST (Shown first when clicking "الألعاب")
  // ============================================================================
  if (selectedGame === null) {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#A2185B]/15 text-[#A2185B] dark:text-[#F279B2] flex items-center justify-center">
              <Gamepad2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold">قائمة الألعاب</h2>
              <p className="text-xs text-[#5C6B73] dark:text-[#8E9BB5]">
                اختر لعبة للاستمتاع مع شريكك
              </p>
            </div>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#2DAAE1]/15 text-[#1B7EA8] dark:text-[#7AD2F6]">
            1 لعبة متاحة
          </span>
        </div>

        {/* Featured Single Game Card: Six (سيس) */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic(12);
            setSelectedGame('six');
          }}
          className="w-full text-right rounded-3xl p-5 bg-white dark:bg-[#181F33] border border-[#E8DCE3] dark:border-[#232D47] shadow-md hover:border-[#A2185B]/50 active:scale-[0.99] transition space-y-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#A2185B]/15 to-[#2DAAE1]/15 border border-[#A2185B]/20 flex items-center justify-center shrink-0">
                <DiceCupIcon cupState="idle" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-[#1C252C] dark:text-white">Six (سيس)</h3>
                  <span className="px-2 py-0.5 rounded-full bg-[#A2185B] text-white text-[10px] font-bold">
                    3 نرد + كأس
                  </span>
                </div>
                <p className="text-xs text-[#5C6B73] dark:text-[#96A2BC] mt-1 leading-relaxed">
                  3 أحجار نرد داخل الكأس • الدخول بـ 1، الفوز بالتسلسل 1←6، و6 يمنحك رمية إضافية!
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-2 text-[11px]">
            <span className="px-2.5 py-1 rounded-full bg-[#FAF7F9] dark:bg-[#0F1423] text-[#5C6B73] dark:text-[#96A2BC] inline-flex items-center gap-1">
              <Globe className="w-3.5 h-3.5 text-[#2DAAE1]" />
              <span>أونلاين لحظي</span>
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[#FAF7F9] dark:bg-[#0F1423] text-[#5C6B73] dark:text-[#96A2BC] inline-flex items-center gap-1">
              <Mic className="w-3.5 h-3.5 text-[#A2185B]" />
              <span>مايك صوتي مباشر</span>
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[#FAF7F9] dark:bg-[#0F1423] text-[#5C6B73] dark:text-[#96A2BC] inline-flex items-center gap-1">
              <Dices className="w-3.5 h-3.5 text-[#34C759]" />
              <span>كأس بـ 3 أحجار نرد</span>
            </span>
          </div>

          <div className="pt-2 border-t border-[#EFE5EB] dark:border-[#232D47] flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5C6B73] dark:text-[#8E9BB5]">
              النتيجة: {scores.player0} — {scores.player1}
            </span>
            <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#A2185B] text-white text-xs font-bold">
              <span>العب الآن</span>
              <ChevronLeft className="w-4 h-4" />
            </span>
          </div>
        </button>
      </div>
    );
  }

  // ============================================================================
  // INSIDE GAME: Six (سيس)
  // ============================================================================
  const p0HomeCount = game.tokens.filter((t) => t.player === 0 && t.progress === 56).length;
  const p1HomeCount = game.tokens.filter((t) => t.player === 1 && t.progress === 56).length;
  const totalPerPlayer = game.variant === 'quick' ? 2 : 4;

  return (
    <div className="space-y-4">
      {/* Header with Back to Games List */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedGame(null)}
            className="w-10 h-10 rounded-xl bg-white dark:bg-[#181F33] border border-[#E8DCE3] dark:border-[#232D47] flex items-center justify-center text-[#1C252C] dark:text-white"
            aria-label="العودة لقائمة الألعاب"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
          <div>
            <h2 className="text-base font-bold">Six (سيس)</h2>
            <p className="text-[11px] text-[#5C6B73] dark:text-[#8E9BB5]">
              الدخول بـ 1 • النهاية 1←6 • قاتلة القطعة تُقفل لبقية الرمية
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => restartGame()}
          className="min-w-[42px] min-h-[42px] rounded-xl bg-white dark:bg-[#181F33] border border-[#E8DCE3] dark:border-[#232D47] flex items-center justify-center text-[#5C6B73] dark:text-[#96A2BC]"
          title="مباراة جديدة"
          aria-label="إعادة المباراة"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      {/* Mode Switcher */}
      <div className="bg-white dark:bg-[#181F33] p-1 rounded-2xl border border-[#E8DCE3] dark:border-[#232D47] grid grid-cols-3 gap-1">
        <button
          type="button"
          onClick={() => restartGame('online', game.variant)}
          className={`min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
            game.mode === 'online'
              ? 'bg-[#A2185B] text-white shadow-sm'
              : 'text-[#5C6B73] dark:text-[#96A2BC]'
          }`}
        >
          <Globe className="w-3.5 h-3.5" />
          <span>أونلاين</span>
        </button>
        <button
          type="button"
          onClick={() => restartGame('pass_and_play', game.variant)}
          className={`min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
            game.mode === 'pass_and_play'
              ? 'bg-[#A2185B] text-white shadow-sm'
              : 'text-[#5C6B73] dark:text-[#96A2BC]'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>نفس الجهاز</span>
        </button>
        <button
          type="button"
          onClick={() => restartGame('vs_ai', game.variant)}
          className={`min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
            game.mode === 'vs_ai'
              ? 'bg-[#A2185B] text-white shadow-sm'
              : 'text-[#5C6B73] dark:text-[#96A2BC]'
          }`}
        >
          <Bot className="w-3.5 h-3.5" />
          <span>ضد AI</span>
        </button>
      </div>

      {/* Variant Switcher */}
      <div className="bg-white dark:bg-[#181F33] p-1 rounded-xl border border-[#E8DCE3] dark:border-[#232D47] grid grid-cols-2 gap-1">
        <button
          type="button"
          onClick={() => restartGame(game.mode, 'classic')}
          className={`min-h-[36px] rounded-lg text-[11px] font-bold transition ${
            game.variant === 'classic'
              ? 'bg-[#2DAAE1] text-white'
              : 'text-[#5C6B73] dark:text-[#96A2BC]'
          }`}
        >
          سيس كلاسيك (4 قطع)
        </button>
        <button
          type="button"
          onClick={() => restartGame(game.mode, 'quick')}
          className={`min-h-[36px] rounded-lg text-[11px] font-bold transition ${
            game.variant === 'quick'
              ? 'bg-[#2DAAE1] text-white'
              : 'text-[#5C6B73] dark:text-[#96A2BC]'
          }`}
        >
          جولة سريعة (قطعتان)
        </button>
      </div>

      {/* Online Presence Banner */}
      {game.mode === 'online' && canUseCloudRealtime && (
        <div className="rounded-2xl px-4 py-3 bg-white dark:bg-[#181F33] border border-[#A2185B]/30 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            {realtimeConnected ? (
              <Wifi className="w-4 h-4 text-[#A2185B] shrink-0" />
            ) : (
              <WifiOff className="w-4 h-4 text-[#2DAAE1] shrink-0" />
            )}
            <span className="truncate font-semibold">
              {syncingOnline
                ? 'جاري مزامنة الغرفة...'
                : partnerOnline
                  ? `${partner?.fullName ?? 'شريكك'} متصل في الغرفة الآن 🟢`
                  : `في انتظار دخول ${partner?.fullName ?? 'شريكك'} إلى لعبة سيس...`}
            </span>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-[#A2185B]/10 text-[#A2185B] dark:text-[#F279B2] font-bold shrink-0">
            {myOnlineSeat === 0 ? 'لونك: العنابي' : 'لونك: الأزرق'}
          </span>
        </div>
      )}

      {/* Live Voice Chat Bar */}
      <VoiceChatBar />

      {/* Players & Scoreboard */}
      <div className="grid grid-cols-2 gap-2.5">
        <div
          className={`rounded-2xl p-3 border-2 transition ${
            game.currentTurn === 0 && game.winner === null
              ? 'bg-[#A2185B]/10 border-[#A2185B] shadow-sm'
              : 'bg-white dark:bg-[#181F33] border-[#E8DCE3] dark:border-[#232D47]'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-3.5 h-3.5 rounded-full bg-[#A2185B] shrink-0" />
              <span className="text-xs font-bold truncate">{playerNames[0]}</span>
            </div>
            <span className="text-[11px] font-bold text-[#A2185B] dark:text-[#F279B2] inline-flex items-center gap-0.5">
              <Trophy className="w-3 h-3" />
              {scores.player0}
            </span>
          </div>
          <p className="text-[11px] text-[#5C6B73] dark:text-[#8E9BB5] mt-1">
            في البيت: {p0HomeCount}/{totalPerPlayer}
          </p>
        </div>

        <div
          className={`rounded-2xl p-3 border-2 transition ${
            game.currentTurn === 1 && game.winner === null
              ? 'bg-[#2DAAE1]/15 border-[#2DAAE1] shadow-sm'
              : 'bg-white dark:bg-[#181F33] border-[#E8DCE3] dark:border-[#232D47]'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-3.5 h-3.5 rounded-full bg-[#2DAAE1] shrink-0" />
              <span className="text-xs font-bold truncate">{playerNames[1]}</span>
            </div>
            <span className="text-[11px] font-bold text-[#1B7EA8] dark:text-[#7AD2F6] inline-flex items-center gap-0.5">
              <Trophy className="w-3 h-3" />
              {scores.player1}
            </span>
          </div>
          <p className="text-[11px] text-[#5C6B73] dark:text-[#8E9BB5] mt-1">
            في البيت: {p1HomeCount}/{totalPerPlayer}
          </p>
        </div>
      </div>

      {/* 15x15 Interactive Six (سيس) Board */}
      <div
        dir="ltr"
        className="w-full max-w-[440px] mx-auto aspect-square bg-white dark:bg-[#141B2D] rounded-2xl p-1.5 shadow-md border-2 border-[#E8DCE3] dark:border-[#232D47] relative"
      >
        <div className="w-full h-full grid grid-cols-[repeat(15,minmax(0,1fr))] grid-rows-[repeat(15,minmax(0,1fr))] rounded-xl overflow-hidden border border-[#DCD6C8] dark:border-[#26324F]">
          {Array.from({ length: 15 * 15 }).map((_, idx) => {
            const r = Math.floor(idx / 15);
            const c = idx % 15;
            const key = `${r},${c}`;

            const inTopLeft = r < 6 && c < 6;
            const inTopRight = r < 6 && c > 8;
            const inBottomLeft = r > 8 && c < 6;
            const inBottomRight = r > 8 && c > 8;
            const inCenter = r >= 6 && r <= 8 && c >= 6 && c <= 8;

            const isP1Start = r === 6 && c === 1;
            const isP0Start = r === 8 && c === 13;
            const isSafe = safeCoordSet.has(key);
            const p0Step = homeStretchP0.get(key);
            const p1Step = homeStretchP1.get(key);
            const isP0Stretch = p0Step !== undefined;
            const isP1Stretch = p1Step !== undefined;
            const stretchStepNum = p0Step ?? p1Step;

            let cellBg = 'bg-[#FCFBF8] dark:bg-[#181F33]';
            if (inTopLeft) cellBg = 'bg-[#2DAAE1]/25 dark:bg-[#2DAAE1]/20';
            else if (inBottomRight) cellBg = 'bg-[#A2185B]/25 dark:bg-[#A2185B]/25';
            else if (inTopRight || inBottomLeft) cellBg = 'bg-[#F1EBF0]/70 dark:bg-[#0F1423]/80';
            else if (inCenter) cellBg = 'bg-[#A2185B]/15 dark:bg-[#A2185B]/25';
            else if (isP0Start || isP0Stretch) cellBg = 'bg-[#A2185B]/30 dark:bg-[#A2185B]/40';
            else if (isP1Start || isP1Stretch) cellBg = 'bg-[#2DAAE1]/35 dark:bg-[#2DAAE1]/40';

            const cellTokens = tokensByCell.get(key) ?? [];

            return (
              <div
                key={key}
                className={`relative flex items-center justify-center ${cellBg} ${
                  inTopLeft || inTopRight || inBottomLeft || inBottomRight || inCenter
                    ? ''
                    : 'border-[0.5px] border-[#E8DCE3] dark:border-[#232D47]'
                }`}
              >
                {isSafe && cellTokens.length === 0 && (
                  <Star className="w-3 h-3 text-[#8C98A0]/70 fill-current" />
                )}

                {stretchStepNum !== undefined && cellTokens.length === 0 && (
                  <span className="text-[9px] font-bold text-[#1C252C]/55 dark:text-white/55 select-none">
                    {stretchStepNum}
                  </span>
                )}

                {r === 7 && c === 7 && (
                  <div className="flex flex-col items-center justify-center leading-none">
                    <Crown className="w-3.5 h-3.5 text-[#2DAAE1] fill-[#2DAAE1]/30" />
                    <span className="text-[7px] font-bold text-[#A2185B] dark:text-[#F279B2]">6</span>
                  </div>
                )}

                {((r === 1 || r === 3) && (c === 1 || c === 3)) ||
                ((r === 10 || r === 12) && (c === 10 || c === 12)) ? (
                  <span className="w-[78%] h-[78%] rounded-full bg-white/80 dark:bg-[#0F1423]/70 border border-black/10 absolute" />
                ) : null}

                {cellTokens.map((token, tIdx) => {
                  const isLockedThisRoll =
                    game.hasRolled &&
                    token.player === game.currentTurn &&
                    game.lockedTokenIdsThisRoll.includes(token.id);

                  const isMovable =
                    isMyTurn &&
                    token.player === game.currentTurn &&
                    movableIds.includes(token.id);

                  const offsetClass =
                    cellTokens.length > 1
                      ? tIdx % 2 === 0
                        ? '-translate-x-[18%] -translate-y-[10%] scale-85'
                        : 'translate-x-[18%] translate-y-[10%] scale-85'
                      : '';

                  return (
                    <button
                      key={`${token.player}-${token.id}`}
                      type="button"
                      disabled={!isMovable}
                      onClick={() => handleMoveToken(token.id)}
                      className={`relative z-10 w-[82%] h-[82%] rounded-full border-2 border-white shadow-md flex items-center justify-center text-[9px] font-bold text-white transition-transform ${offsetClass} ${
                        token.player === 0 ? 'bg-[#A2185B]' : 'bg-[#2DAAE1]'
                      } ${
                        isLockedThisRoll
                          ? 'opacity-65 ring-2 ring-amber-400 cursor-not-allowed'
                          : isMovable
                            ? 'ring-2 ring-[#2DAAE1] scale-110 animate-bounce cursor-pointer z-20'
                            : 'cursor-default'
                      }`}
                      aria-label={`قطعة ${token.id + 1}`}
                      title={isLockedThisRoll ? 'مقفلة لبقية هذه الرمية بعد القتل' : undefined}
                    >
                      {isLockedThisRoll ? <Lock className="w-2.5 h-2.5" /> : token.id + 1}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>

        {/* Winner Overlay */}
        {game.winner !== null && (
          <div
            dir="rtl"
            className="absolute inset-0 bg-[#0F1423]/80 backdrop-blur-xs rounded-2xl flex flex-col items-center justify-center p-6 text-center text-white z-30"
          >
            <div className="w-16 h-16 rounded-full bg-[#2DAAE1] text-[#0F1423] flex items-center justify-center mb-3 shadow-lg">
              <Trophy className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-bold mb-1">مبروك {playerNames[game.winner]}! 🎉</h3>
            <p className="text-xs text-white/80 mb-5">فوز رائع في لعبة Six (سيس)</p>
            <button
              type="button"
              onClick={() => restartGame()}
              className="min-h-[48px] px-6 rounded-xl bg-[#A2185B] hover:bg-[#87134B] text-white text-sm font-bold"
            >
              العب جولة جديدة 🎲
            </button>
          </div>
        )}
      </div>

      {/* Interactive 3-Dice Cup & Rolled 3-Dice Tray */}
      <div className="bg-white dark:bg-[#181F33] rounded-2xl p-4 shadow-sm border border-[#E8DCE3] dark:border-[#232D47] space-y-3.5">
        {/* Turn Status */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#A2185B] dark:text-[#F279B2]">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>دور: {playerNames[game.currentTurn]}</span>
            </div>
            <p className="text-xs text-[#5C6B73] dark:text-[#96A2BC] mt-0.5 leading-relaxed">
              {game.lastEvent}
            </p>
          </div>

          {game.hasRolled && game.rollHadSix && (
            <span className="px-2.5 py-1 rounded-full bg-[#A2185B]/15 text-[#A2185B] dark:text-[#F279B2] text-[11px] font-bold shrink-0">
              رمية إضافية ✨
            </span>
          )}
        </div>

        {/* Dice Cup + 3 Dice Area */}
        <div className="flex items-center justify-between gap-3 pt-1">
          {/* Hold-to-Shake Dice Cup */}
          <button
            type="button"
            onPointerDown={handleCupPointerDown}
            onPointerUp={handleCupPointerUp}
            onPointerLeave={handleCupPointerUp}
            onPointerCancel={handleCupPointerUp}
            disabled={cupState === 'tipping' || game.hasRolled || !isMyTurn}
            className={`shrink-0 flex items-center gap-2.5 pl-4 pr-2.5 py-2 rounded-2xl border-2 transition select-none touch-none ${
              cupState === 'shaking'
                ? 'bg-[#A2185B] border-[#F279B2] text-white scale-[0.98] shadow-lg'
                : !game.hasRolled && isMyTurn
                  ? 'bg-gradient-to-l from-[#A2185B] to-[#87134B] border-[#A2185B] text-white shadow-md active:scale-95'
                  : 'bg-[#FAF7F9] dark:bg-[#0F1423] border-[#E8DCE3] dark:border-[#232D47] text-[#6C7A82] dark:text-[#7D8AA6] opacity-60'
            }`}
          >
            <DiceCupIcon cupState={cupState} />
            <div className="text-right">
              <span className="block text-sm font-bold">
                {cupState === 'shaking'
                  ? 'جاري الهزّ...'
                  : cupState === 'tipping'
                    ? 'تخرج الأحجار!'
                    : 'كأس النرد'}
              </span>
              <span className="text-[10px] opacity-85 block mt-0.5">
                {!isMyTurn
                  ? 'انتظر دورك'
                  : game.hasRolled
                    ? 'حرّك الأحجار الثلاثة'
                    : 'اضغط مطوّلاً أو انقر'}
              </span>
            </div>
          </button>

          {/* 3 Rolled Dice Display */}
          <div className="flex-1 flex items-center justify-end gap-2">
            {game.diceValues.length === 3 ? (
              game.diceValues.map((val, idx) => {
                const used = Boolean(game.usedDice[idx]);
                const playable =
                  !used &&
                  game.hasRolled &&
                  isMyTurn &&
                  getMovableTokenIdsForDie(
                    game.tokens,
                    game.currentTurn,
                    val,
                    game.lockedTokenIdsThisRoll
                  ).length > 0;

                return (
                  <DiceFace
                    key={`${idx}-${val}-${game.hasRolled}`}
                    value={val}
                    selected={game.selectedDieIndex === idx && !used}
                    used={used}
                    isSix={val === 6}
                    disabled={!playable}
                    delayMs={idx * 70}
                    onClick={() => handleSelectDie(idx)}
                  />
                );
              })
            ) : (
              <div className="text-left text-[11px] text-[#6C7A82] dark:text-[#7D8AA6] leading-relaxed">
                3 أحجار نرد داخل الكأس
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Quick Couple Reactions */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {GAME_REACTIONS.map((msg) => (
          <button
            key={msg}
            type="button"
            onClick={() => void sendCheer(`🎲 Six (سيس): ${msg}`)}
            className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-[#181F33] border border-[#E8DCE3] dark:border-[#232D47] text-xs font-semibold whitespace-nowrap hover:border-[#A2185B] transition shrink-0"
          >
            {msg}
          </button>
        ))}
      </div>
    </div>
  );
}
