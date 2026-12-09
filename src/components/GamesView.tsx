import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Crown,
  Dices,
  Gamepad2,
  Globe,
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
  applyDiceRoll,
  applyTokenMove,
  chooseBestAiMove,
  createInitialLudoState,
  getMovableTokenIds,
  getTokenCoords,
  HOME_STRETCH_COORDS,
  MAIN_TRACK_COORDS,
  SAFE_TRACK_INDICES,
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

const LUDO_SCORE_KEY = 'rafeek_ludo_scores_v1';

interface LudoScores {
  player0: number;
  player1: number;
}

const GAME_REACTIONS = [
  'يا سلام! 🎯',
  'انتظر دوري 😄',
  'رمية أسطورية 🔥',
  'بالتوفيق يا رفيقي 💛',
];

function DiceFace({ value, rolling }: { value: number | null; rolling: boolean }) {
  const display = value ?? 6;
  const pipMap: Record<number, number[]> = {
    1: [4],
    2: [2, 6],
    3: [2, 4, 6],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };
  const activePips = pipMap[display] ?? pipMap[6];

  return (
    <div
      className={`w-12 h-12 rounded-xl bg-white dark:bg-[#121820] border-2 border-[#2E7D6B]/30 shadow-inner p-2 grid grid-cols-3 grid-rows-3 gap-0.5 transition-transform ${
        rolling ? 'animate-spin scale-110' : ''
      }`}
    >
      {Array.from({ length: 9 }).map((_, idx) => (
        <span
          key={idx}
          className={`w-2 h-2 rounded-full m-auto transition-opacity ${
            activePips.includes(idx)
              ? 'bg-[#2E7D6B] dark:bg-[#7CD4BE] opacity-100'
              : 'opacity-0'
          }`}
        />
      ))}
    </div>
  );
}

export function GamesView() {
  const { user, partner, couple, isDemoMode, sendCheer, showToast } = useRafeekStore();

  const canUseCloudRealtime = isSupabaseConfigured && !isDemoMode && Boolean(couple?.id && user?.id);

  // Seat assignment for online mode: partner_1 is always Seat 0 (Emerald), partner_2 is Seat 1 (Gold)
  const myOnlineSeat: LudoPlayer = useMemo(() => {
    if (!couple || !user) return 0;
    return couple.partner1Id === user.id ? 0 : 1;
  }, [couple, user]);

  const [game, setGame] = useState<LudoGameState>(() =>
    createInitialLudoState(canUseCloudRealtime ? 'online' : 'pass_and_play', 'quick')
  );
  const [rolling, setRolling] = useState(false);
  const [scores, setScores] = useState<LudoScores>({ player0: 0, player1: 0 });
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [partnerOnline, setPartnerOnline] = useState(false);
  const [syncingOnline, setSyncingOnline] = useState(false);

  const aiTimerRef = useRef<number | null>(null);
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

  // Load saved scores from IndexedDB
  useEffect(() => {
    void offlineDb.getKV<LudoScores>(LUDO_SCORE_KEY).then((saved) => {
      if (saved) setScores(saved);
    });
  }, []);

  const recordWin = useCallback((winner: LudoPlayer, signature: string) => {
    if (lastRecordedWinnerRef.current === signature) return;
    lastRecordedWinnerRef.current = signature;
    setScores((prev) => {
      const next: LudoScores = {
        player0: winner === 0 ? prev.player0 + 1 : prev.player0,
        player1: winner === 1 ? prev.player1 + 1 : prev.player1,
      };
      void offlineDb.setKV(LUDO_SCORE_KEY, next);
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

  // Subscribe to Supabase Realtime + Presence when in Online mode
  useEffect(() => {
    if (game.mode !== 'online' || !canUseCloudRealtime || !couple || !user) {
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
        setGame({ ...row.state, mode: 'online' });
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
        const normalized: LudoGameState = { ...remoteState, mode: 'online' };
        setGame(normalized);
        if (updatedBy && updatedBy !== user.id) {
          triggerHaptic(12);
          if (normalized.winner !== null) {
            recordWin(normalized.winner, `${normalized.winner}-${normalized.lastEvent}`);
            showToast(`🏆 فاز ${playerNames[normalized.winner]} في لودو رفيق!`, 'warm');
          }
        }
      },
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [game.mode, canUseCloudRealtime, couple, user, game.variant, pushOnlineState, recordWin, playerNames, showToast]);

  const movableIds = useMemo(() => getMovableTokenIds(game), [game]);

  const isMyTurn = useMemo(() => {
    if (game.winner !== null) return false;
    if (game.mode === 'pass_and_play') return true;
    if (game.mode === 'vs_ai') return game.currentTurn === 0;
    return game.currentTurn === myOnlineSeat;
  }, [game.winner, game.mode, game.currentTurn, myOnlineSeat]);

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
      showToast(`🏆 فاز ${playerNames[nextState.winner]} في لودو رفيق!`, 'warm');
    }
  };

  const handleRollDice = () => {
    if (rolling || game.hasRolled || !isMyTurn) return;

    triggerHaptic(16);
    setRolling(true);

    window.setTimeout(() => {
      const rolled = Math.floor(Math.random() * 6) + 1;
      const { nextState } = applyDiceRoll(game, rolled, playerNames);
      setRolling(false);
      setGame(nextState);
      void pushOnlineState(nextState);

      // Ludo Star convenience: auto-move if exactly 1 legal token can move
      const legal = getMovableTokenIds(nextState);
      if (legal.length === 1 && nextState.winner === null) {
        window.setTimeout(() => {
          setGame((latest) => {
            const check = getMovableTokenIds(latest);
            if (check.length !== 1) return latest;
            const res = applyTokenMove(latest, check[0], playerNames);
            void pushOnlineState(res.nextState);
            if (res.nextState.winner !== null) {
              recordWin(res.nextState.winner, `${res.nextState.winner}-${Date.now()}`);
              showToast(`🏆 فاز ${playerNames[res.nextState.winner]} في لودو رفيق!`, 'warm');
            }
            return res.nextState;
          });
        }, 380);
      }
    }, 320);
  };

  // Demo-only helper to simulate partner's turn in Online mode when Supabase isn't configured
  const simulateDemoPartnerTurn = () => {
    if (game.mode !== 'online' || canUseCloudRealtime || isMyTurn || game.winner !== null) return;
    const rolled = Math.floor(Math.random() * 6) + 1;
    const { nextState } = applyDiceRoll(game, rolled, playerNames);
    setGame(nextState);
    const aiPick = chooseBestAiMove(nextState);
    if (aiPick !== null) {
      window.setTimeout(() => {
        setGame((curr) => {
          const res = applyTokenMove(curr, aiPick, playerNames);
          if (res.nextState.winner !== null) {
            recordWin(res.nextState.winner, `${res.nextState.winner}-${Date.now()}`);
            showToast(`🏆 فاز ${playerNames[res.nextState.winner]} في لودو رفيق!`, 'warm');
          }
          return res.nextState;
        });
      }, 450);
    }
  };

  // AI Turn Automation in vs_ai mode
  useEffect(() => {
    if (game.mode !== 'vs_ai' || game.currentTurn !== 1 || game.winner !== null) {
      return;
    }

    if (!game.hasRolled && !rolling) {
      aiTimerRef.current = window.setTimeout(() => {
        setRolling(true);
        window.setTimeout(() => {
          const rolled = Math.floor(Math.random() * 6) + 1;
          setRolling(false);
          setGame((curr) => {
            if (curr.currentTurn !== 1 || curr.hasRolled) return curr;
            return applyDiceRoll(curr, rolled, playerNames).nextState;
          });
        }, 350);
      }, 650);
    } else if (game.hasRolled) {
      aiTimerRef.current = window.setTimeout(() => {
        setGame((curr) => {
          const aiMove = chooseBestAiMove(curr);
          if (aiMove === null) return curr;
          const res = applyTokenMove(curr, aiMove, playerNames);
          if (res.nextState.winner !== null) {
            recordWin(res.nextState.winner, `${res.nextState.winner}-${Date.now()}`);
            showToast(`🏆 فاز ${playerNames[res.nextState.winner]} في لودو رفيق!`, 'warm');
          }
          return res.nextState;
        });
      }, 550);
    }

    return () => {
      if (aiTimerRef.current) window.clearTimeout(aiTimerRef.current);
    };
  }, [game, rolling, playerNames, showToast, recordWin]);

  const restartGame = (mode: LudoMode = game.mode, variant: LudoVariant = game.variant) => {
    if (aiTimerRef.current) window.clearTimeout(aiTimerRef.current);
    lastRecordedWinnerRef.current = null;
    setRolling(false);
    const fresh = createInitialLudoState(mode, variant);
    setGame(fresh);
    if (mode === 'online') {
      void pushOnlineState(fresh);
    }
  };

  // Precompute lookup maps for fast 15x15 board rendering
  const safeCoordSet = useMemo(() => {
    const s = new Set<string>();
    for (const idx of SAFE_TRACK_INDICES) {
      const [r, c] = MAIN_TRACK_COORDS[idx];
      s.add(`${r},${c}`);
    }
    return s;
  }, []);

  const homeStretchP0 = useMemo(
    () => new Set(HOME_STRETCH_COORDS[0].map(([r, c]) => `${r},${c}`)),
    []
  );
  const homeStretchP1 = useMemo(
    () => new Set(HOME_STRETCH_COORDS[1].map(([r, c]) => `${r},${c}`)),
    []
  );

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

  const p0HomeCount = game.tokens.filter((t) => t.player === 0 && t.progress === 56).length;
  const p1HomeCount = game.tokens.filter((t) => t.player === 1 && t.progress === 56).length;
  const totalPerPlayer = game.variant === 'quick' ? 2 : 4;

  return (
    <div className="space-y-4">
      {/* Games Hub Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-[#2E7D6B]/15 text-[#2E7D6B] dark:text-[#7CD4BE] flex items-center justify-center">
            <Gamepad2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold">لودو رفيق (Ludo Star)</h2>
            <p className="text-xs text-[#5C6B73] dark:text-[#9BA8B4]">
              استراحة ترفيهية ممتعة بين الزوجين
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => restartGame()}
          className="min-w-[44px] min-h-[44px] rounded-xl bg-white dark:bg-[#1B2430] border border-[#E5E0D5] dark:border-[#263241] flex items-center justify-center text-[#5C6B73]"
          title="مباراة جديدة"
          aria-label="إعادة المباراة"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      {/* Mode Switcher (Online Realtime / Pass & Play / vs AI) */}
      <div className="bg-white dark:bg-[#1B2430] p-1 rounded-2xl border border-[#E5E0D5] dark:border-[#263241] grid grid-cols-3 gap-1">
        <button
          type="button"
          onClick={() => restartGame('online', game.variant)}
          className={`min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
            game.mode === 'online'
              ? 'bg-[#2E7D6B] text-white shadow-sm'
              : 'text-[#5C6B73] dark:text-[#9BA8B4]'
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
              ? 'bg-[#2E7D6B] text-white shadow-sm'
              : 'text-[#5C6B73] dark:text-[#9BA8B4]'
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
              ? 'bg-[#2E7D6B] text-white shadow-sm'
              : 'text-[#5C6B73] dark:text-[#9BA8B4]'
          }`}
        >
          <Bot className="w-3.5 h-3.5" />
          <span>ضد AI</span>
        </button>
      </div>

      {/* Variant Switcher */}
      <div className="bg-white dark:bg-[#1B2430] p-1 rounded-xl border border-[#E5E0D5] dark:border-[#263241] grid grid-cols-2 gap-1">
        <button
          type="button"
          onClick={() => restartGame(game.mode, 'quick')}
          className={`min-h-[36px] rounded-lg text-[11px] font-bold transition ${
            game.variant === 'quick'
              ? 'bg-[#D4A373] text-[#1C252C]'
              : 'text-[#5C6B73] dark:text-[#9BA8B4]'
          }`}
        >
          جولة سريعة (قطعتان)
        </button>
        <button
          type="button"
          onClick={() => restartGame(game.mode, 'classic')}
          className={`min-h-[36px] rounded-lg text-[11px] font-bold transition ${
            game.variant === 'classic'
              ? 'bg-[#D4A373] text-[#1C252C]'
              : 'text-[#5C6B73] dark:text-[#9BA8B4]'
          }`}
        >
          لودو كلاسيك (4 قطع)
        </button>
      </div>

      {/* Online Realtime Presence & Status Banner */}
      {game.mode === 'online' && (
        <div className="rounded-2xl px-4 py-3 bg-white dark:bg-[#1B2430] border border-[#2E7D6B]/30 flex items-center justify-between gap-2 text-xs">
          {canUseCloudRealtime ? (
            <>
              <div className="flex items-center gap-2 min-w-0">
                {realtimeConnected ? (
                  <Wifi className="w-4 h-4 text-[#2E7D6B] shrink-0" />
                ) : (
                  <WifiOff className="w-4 h-4 text-[#D4A373] shrink-0" />
                )}
                <span className="truncate font-semibold">
                  {syncingOnline
                    ? 'جاري مزامنة الغرفة...'
                    : partnerOnline
                      ? `${partner?.fullName ?? 'شريكك'} متصل في الغرفة الآن 🟢`
                      : `في انتظار دخول ${partner?.fullName ?? 'شريكك'} إلى الألعاب...`}
                </span>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-[#2E7D6B]/10 text-[#2E7D6B] dark:text-[#7CD4BE] font-bold shrink-0">
                {myOnlineSeat === 0 ? 'لونك: الأخضر' : 'لونك: الذهبي'}
              </span>
            </>
          ) : (
            <div className="w-full space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#8A5A2B] dark:text-[#E6BE94]">
                  وضع أونلاين تجريبي — فعّل Supabase في <code>.env</code> للمزامنة بين جهازين
                </span>
                <span className="px-2 py-0.5 rounded-md bg-[#2E7D6B]/10 text-[#2E7D6B] dark:text-[#7CD4BE] font-bold shrink-0">
                  لونك: الأخضر
                </span>
              </div>
              {!isMyTurn && game.winner === null && (
                <button
                  type="button"
                  onClick={simulateDemoPartnerTurn}
                  className="w-full min-h-[36px] rounded-xl bg-[#D4A373]/20 hover:bg-[#D4A373]/30 text-[#8A5A2B] dark:text-[#E6BE94] font-bold text-xs transition"
                >
                  محاكاة دور {playerNames[1]} الآن 🎲
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Live Voice Chat Bar (WebRTC Mic between Spouses) */}
      <VoiceChatBar />

      {/* Players & Scoreboard */}
      <div className="grid grid-cols-2 gap-2.5">
        {/* Seat 0 (Emerald) */}
        <div
          className={`rounded-2xl p-3 border-2 transition ${
            game.currentTurn === 0 && game.winner === null
              ? 'bg-[#2E7D6B]/10 border-[#2E7D6B] shadow-sm'
              : 'bg-white dark:bg-[#1B2430] border-[#E5E0D5] dark:border-[#263241]'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-3.5 h-3.5 rounded-full bg-[#2E7D6B] shrink-0" />
              <span className="text-xs font-bold truncate">{playerNames[0]}</span>
            </div>
            <span className="text-[11px] font-bold text-[#2E7D6B] dark:text-[#7CD4BE] inline-flex items-center gap-0.5">
              <Trophy className="w-3 h-3" />
              {scores.player0}
            </span>
          </div>
          <p className="text-[11px] text-[#5C6B73] dark:text-[#9BA8B4] mt-1">
            في البيت: {p0HomeCount}/{totalPerPlayer}
          </p>
        </div>

        {/* Seat 1 (Gold) */}
        <div
          className={`rounded-2xl p-3 border-2 transition ${
            game.currentTurn === 1 && game.winner === null
              ? 'bg-[#D4A373]/15 border-[#D4A373] shadow-sm'
              : 'bg-white dark:bg-[#1B2430] border-[#E5E0D5] dark:border-[#263241]'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-3.5 h-3.5 rounded-full bg-[#D4A373] shrink-0" />
              <span className="text-xs font-bold truncate">{playerNames[1]}</span>
            </div>
            <span className="text-[11px] font-bold text-[#B8844E] dark:text-[#E6BE94] inline-flex items-center gap-0.5">
              <Trophy className="w-3 h-3" />
              {scores.player1}
            </span>
          </div>
          <p className="text-[11px] text-[#5C6B73] dark:text-[#9BA8B4] mt-1">
            في البيت: {p1HomeCount}/{totalPerPlayer}
          </p>
        </div>
      </div>

      {/* Ludo 15x15 Interactive Board */}
      <div
        dir="ltr"
        className="w-full max-w-[440px] mx-auto aspect-square bg-white dark:bg-[#161F29] rounded-2xl p-1.5 shadow-md border-2 border-[#E5E0D5] dark:border-[#263241] relative"
      >
        <div className="w-full h-full grid grid-cols-[repeat(15,minmax(0,1fr))] grid-rows-[repeat(15,minmax(0,1fr))] rounded-xl overflow-hidden border border-[#DCD6C8] dark:border-[#2A3747]">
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
            const isP0Stretch = homeStretchP0.has(key);
            const isP1Stretch = homeStretchP1.has(key);

            let cellBg = 'bg-[#FCFBF8] dark:bg-[#1B2430]';
            if (inTopLeft) cellBg = 'bg-[#D4A373]/25 dark:bg-[#D4A373]/20';
            else if (inBottomRight) cellBg = 'bg-[#2E7D6B]/25 dark:bg-[#2E7D6B]/25';
            else if (inTopRight || inBottomLeft) cellBg = 'bg-[#EFECE4]/70 dark:bg-[#121820]/70';
            else if (inCenter) cellBg = 'bg-[#2E7D6B]/15 dark:bg-[#2E7D6B]/25';
            else if (isP0Start || isP0Stretch) cellBg = 'bg-[#2E7D6B]/30 dark:bg-[#2E7D6B]/40';
            else if (isP1Start || isP1Stretch) cellBg = 'bg-[#D4A373]/35 dark:bg-[#D4A373]/40';

            const cellTokens = tokensByCell.get(key) ?? [];

            return (
              <div
                key={key}
                className={`relative flex items-center justify-center ${cellBg} ${
                  inTopLeft || inTopRight || inBottomLeft || inBottomRight || inCenter
                    ? ''
                    : 'border-[0.5px] border-[#E5E0D5] dark:border-[#263241]'
                }`}
              >
                {isSafe && cellTokens.length === 0 && (
                  <Star className="w-3 h-3 text-[#8C98A0]/70 fill-current" />
                )}

                {r === 7 && c === 7 && (
                  <Crown className="w-4 h-4 text-[#D4A373] fill-[#D4A373]/30" />
                )}

                {((r === 1 || r === 3) && (c === 1 || c === 3)) ||
                ((r === 10 || r === 12) && (c === 10 || c === 12)) ? (
                  <span className="w-[78%] h-[78%] rounded-full bg-white/80 dark:bg-[#121820]/70 border border-black/10 absolute" />
                ) : null}

                {cellTokens.map((token, tIdx) => {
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
                        token.player === 0 ? 'bg-[#2E7D6B]' : 'bg-[#C98E55]'
                      } ${
                        isMovable
                          ? 'ring-2 ring-[#D4A373] scale-110 animate-bounce cursor-pointer z-20'
                          : 'cursor-default'
                      }`}
                      aria-label={`قطعة ${token.id + 1}`}
                    >
                      {token.id + 1}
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
            className="absolute inset-0 bg-[#121820]/75 backdrop-blur-xs rounded-2xl flex flex-col items-center justify-center p-6 text-center text-white z-30"
          >
            <div className="w-16 h-16 rounded-full bg-[#D4A373] text-[#1C252C] flex items-center justify-center mb-3 shadow-lg">
              <Trophy className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-bold mb-1">مبروك {playerNames[game.winner]}! 🎉</h3>
            <p className="text-xs text-white/80 mb-5">مباراة رائعة مليئة بالمتعة والتحدي</p>
            <button
              type="button"
              onClick={() => restartGame()}
              className="min-h-[48px] px-6 rounded-xl bg-[#2E7D6B] hover:bg-[#256758] text-white text-sm font-bold"
            >
              العب جولة جديدة 🎲
            </button>
          </div>
        )}
      </div>

      {/* Live Status + Dice Roll Control */}
      <div className="bg-white dark:bg-[#1B2430] rounded-2xl p-4 shadow-sm border border-[#E5E0D5] dark:border-[#263241] flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#2E7D6B] dark:text-[#7CD4BE]">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>دور: {playerNames[game.currentTurn]}</span>
          </div>
          <p className="text-xs text-[#5C6B73] dark:text-[#9BA8B4] mt-1 leading-relaxed">
            {game.lastEvent}
          </p>
        </div>

        <button
          type="button"
          onClick={handleRollDice}
          disabled={rolling || game.hasRolled || !isMyTurn}
          className="shrink-0 flex items-center gap-2.5 pl-4 pr-2 py-2 rounded-2xl bg-[#2E7D6B] hover:bg-[#256758] disabled:opacity-50 text-white font-bold text-xs shadow-sm active:scale-95 transition"
        >
          <DiceFace value={game.diceValue} rolling={rolling} />
          <div className="text-right">
            <span className="block text-sm">ارمِ النرد</span>
            <span className="text-[10px] opacity-80 flex items-center gap-1">
              <Dices className="w-3 h-3" />
              <span>
                {!isMyTurn
                  ? 'انتظر دورك'
                  : game.hasRolled
                    ? 'اختر قطعة'
                    : 'دورك الآن'}
              </span>
            </span>
          </div>
        </button>
      </div>

      {/* Quick In-Game Couple Reactions */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {GAME_REACTIONS.map((msg) => (
          <button
            key={msg}
            type="button"
            onClick={() => void sendCheer(`🎲 لودو رفيق: ${msg}`)}
            className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-[#1B2430] border border-[#E5E0D5] dark:border-[#263241] text-xs font-semibold whitespace-nowrap hover:border-[#2E7D6B] transition shrink-0"
          >
            {msg}
          </button>
        ))}
      </div>
    </div>
  );
}
