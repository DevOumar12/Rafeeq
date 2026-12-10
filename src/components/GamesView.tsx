import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crown,
  Dices,
  Gamepad2,
  Globe,
  KeyRound,
  Lock,
  MessageCircleHeart,
  Mic,
  MicOff,
  PhoneOff,
  Play,
  Plus,
  Settings,
  Share2,
  Smile,
  Sparkles,
  Star,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { triggerHaptic } from '../lib/hardware';
import {
  isGameSfxMuted,
  playCaptureSound,
  playCupShakeSound,
  playDiceRollSound,
  playHomeReachSound,
  playTokenEnterSound,
  playTokenMoveSound,
  playWinFanfareSound,
  setGameSfxMuted,
  unlockGameAudio,
} from '../lib/gameSounds';
import {
  applyThreeDiceRoll,
  applyTokenMove,
  chooseBestAiMove,
  createInitialLudoState,
  DEFAULT_AVATARS,
  generateRoomCode,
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
  type PlayerAvatarConfig,
} from '../lib/ludoEngine';
import {
  fetchOnlineLudoMatch,
  subscribeOnlineLudoMatch,
  upsertOnlineLudoMatch,
  type OnlineMatchConnection,
} from '../lib/ludoRealtime';
import { offlineDb } from '../lib/offlineDb';
import { isSupabaseConfigured } from '../lib/supabase';
import { CoupleVoiceSession, type VoiceStatus } from '../lib/voiceChat';
import { useRafeekStore } from '../store/useRafeekStore';
import { PlayerAvatar, SixGameSettingsModal } from './SixGameSettingsModal';

const SIX_SCORE_KEY = 'rafeek_six_scores_v1';
const SIX_AVATAR_KEY = 'rafeek_six_my_avatar_v1';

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

const QUICK_EMOJIS = ['😄', '🔥', '👏', '❤️', '😮', '🏆'];

const CONFETTI_PIECES = [
  { left: '8%', delay: '0s', color: '#A2185B', size: 'w-2.5 h-2.5' },
  { left: '16%', delay: '0.35s', color: '#2DAAE1', size: 'w-2 h-3' },
  { left: '25%', delay: '0.7s', color: '#F59E0B', size: 'w-2.5 h-2.5' },
  { left: '34%', delay: '0.15s', color: '#34C759', size: 'w-2 h-3' },
  { left: '44%', delay: '0.55s', color: '#F279B2', size: 'w-3 h-2' },
  { left: '54%', delay: '0.25s', color: '#2DAAE1', size: 'w-2.5 h-2.5' },
  { left: '63%', delay: '0.85s', color: '#F59E0B', size: 'w-2 h-3' },
  { left: '72%', delay: '0.45s', color: '#34C759', size: 'w-2.5 h-2.5' },
  { left: '82%', delay: '0.1s', color: '#A2185B', size: 'w-3 h-2' },
  { left: '91%', delay: '0.6s', color: '#7AD2F6', size: 'w-2.5 h-2.5' },
  { left: '20%', delay: '1.1s', color: '#F279B2', size: 'w-2 h-2' },
  { left: '48%', delay: '1.25s', color: '#F59E0B', size: 'w-2.5 h-2.5' },
  { left: '76%', delay: '1.0s', color: '#A2185B', size: 'w-2 h-3' },
  { left: '88%', delay: '1.4s', color: '#34C759', size: 'w-2 h-2' },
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
      className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded-xl p-1.5 grid grid-cols-3 grid-rows-3 gap-0.5 transition-all animate-dice-pop ${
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

function DiceCupIcon({ cupState, compact = false }: { cupState: 'idle' | 'shaking' | 'tipping'; compact?: boolean }) {
  return (
    <div
      className={`relative ${compact ? 'w-11 h-11' : 'w-14 h-14'} flex items-center justify-center select-none ${
        cupState === 'shaking'
          ? 'animate-cup-shake'
          : cupState === 'tipping'
            ? 'animate-cup-tip'
            : ''
      }`}
    >
      <svg viewBox="0 0 64 64" className={`${compact ? 'w-10 h-10' : 'w-13 h-13'} drop-shadow-md`}>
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
        <path
          d="M14 14 L50 14 L44 54 C43.5 57.5 40.5 59 32 59 C23.5 59 20.5 57.5 20 54 Z"
          fill="url(#cupBody)"
          stroke="#F279B2"
          strokeWidth="1.5"
        />
        <path d="M16.5 26 L47.5 26" stroke="url(#cupRim)" strokeWidth="2.5" strokeLinecap="round" />
        <ellipse cx="32" cy="14" rx="18" ry="5" fill="#181F33" stroke="url(#cupRim)" strokeWidth="2" />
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

  // 3-step pro flow: 'hub' (Games list) -> 'lobby' (Pre-game setup) -> 'playing' (Clean Arena)
  const [screen, setScreen] = useState<'hub' | 'lobby' | 'playing'>('hub');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const [emojiTrayOpen, setEmojiTrayOpen] = useState(false);
  const [tableCodeModalOpen, setTableCodeModalOpen] = useState(false);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [joinModalOpen, setJoinModalOpen] = useState(false);

  const canUseCloudRealtime = isSupabaseConfigured && !isDemoMode && Boolean(couple?.id && user?.id);

  // Seat assignment for online mode: partner_1 is Seat 0 (Berry), partner_2 is Seat 1 (Sky Blue)
  const myOnlineSeat: LudoPlayer = useMemo(() => {
    if (!couple || !user) return 0;
    return couple.partner1Id === user.id ? 0 : 1;
  }, [couple, user]);

  // Pre-game lobby selections
  const [selectedMode, setSelectedMode] = useState<LudoMode>(
    canUseCloudRealtime ? 'online' : 'pass_and_play'
  );
  const [selectedVariant, setSelectedVariant] = useState<LudoVariant>('classic');

  // My persisted Avatar (emoji + shape + color)
  const [myAvatar, setMyAvatar] = useState<PlayerAvatarConfig>(() => {
    try {
      const raw = localStorage.getItem(SIX_AVATAR_KEY);
      if (raw) return JSON.parse(raw) as PlayerAvatarConfig;
    } catch {
      // ignore
    }
    return myOnlineSeat === 0 ? DEFAULT_AVATARS[0] : DEFAULT_AVATARS[1];
  });

  const [game, setGame] = useState<LudoGameState>(() =>
    createInitialLudoState(canUseCloudRealtime ? 'online' : 'pass_and_play', 'classic')
  );
  const [cupState, setCupState] = useState<'idle' | 'shaking' | 'tipping'>('idle');
  const [scores, setScores] = useState<SixScores>({ player0: 0, player1: 0 });
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [partnerOnline, setPartnerOnline] = useState(false);
  const [syncingOnline, setSyncingOnline] = useState(false);

  // WhatsApp Room Invite Code state
  const [createdRoomCode, setCreatedRoomCode] = useState<string | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joinCodeError, setJoinCodeError] = useState<string | null>(null);
  const [roomBusy, setRoomBusy] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);

  // Game SFX & visual action burst banner
  const [sfxMuted, setSfxMutedState] = useState<boolean>(() => isGameSfxMuted());
  const [fxBanner, setFxBanner] = useState<{ id: number; text: string } | null>(null);
  const fxTimerRef = useRef<number | null>(null);

  const triggerFxBanner = useCallback((text: string) => {
    const id = Date.now();
    setFxBanner({ id, text });
    if (fxTimerRef.current !== null) window.clearTimeout(fxTimerRef.current);
    fxTimerRef.current = window.setTimeout(() => {
      setFxBanner((curr) => (curr?.id === id ? null : curr));
    }, 1500);
  }, []);

  const handleToggleSfx = () => {
    const next = !sfxMuted;
    setSfxMutedState(next);
    setGameSfxMuted(next);
    triggerHaptic(10);
    if (!next) {
      playTokenMoveSound();
    }
  };

  // Pick up pending WhatsApp deep-link join code (?joinGame=XXXXXX)
  useEffect(() => {
    try {
      const pending = sessionStorage.getItem('rafeek_pending_join_code');
      if (pending) {
        sessionStorage.removeItem('rafeek_pending_join_code');
        setJoinCodeInput(pending);
        setSelectedMode('online');
        setScreen('lobby');
        setJoinModalOpen(true);
      }
    } catch {
      // ignore
    }
  }, []);

  // Integrated Voice Chat (WebRTC Mic right beside Avatar!)
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>('idle');
  const [voiceDetail, setVoiceDetail] = useState<string>('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const speakerMutedRef = useRef(false);
  speakerMutedRef.current = speakerMuted;
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [localSpeaking, setLocalSpeaking] = useState(false);
  const [remoteSpeaking, setRemoteSpeaking] = useState(false);
  const [partnerMuted, setPartnerMuted] = useState(false);
  const voiceSessionRef = useRef<CoupleVoiceSession | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const aiTimerRef = useRef<number | null>(null);
  const holdStartRef = useRef<number>(0);
  const shakeHapticRef = useRef<number | null>(null);
  const lastRecordedWinnerRef = useRef<string | null>(null);
  const realtimeConnRef = useRef<OnlineMatchConnection | null>(null);
  const lastSyncVersionRef = useRef<number>(0);
  const cupPhaseRef = useRef<'idle' | 'shaking' | 'tipping'>('idle');
  const gameRef = useRef<LudoGameState>(game);
  gameRef.current = game;

  // Clean up voice session on unmount or leaving playing screen
  useEffect(() => {
    if (screen !== 'playing' && voiceSessionRef.current) {
      voiceSessionRef.current.stop();
      voiceSessionRef.current = null;
      setVoiceStatus('idle');
      setIsMuted(false);
      setPartnerMuted(false);
    }
  }, [screen]);

  useEffect(() => {
    return () => {
      voiceSessionRef.current?.stop();
      voiceSessionRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = speakerMuted;
    }
  }, [speakerMuted]);

  const handleJoinVoice = async () => {
    if (!user || !couple) return;
    triggerHaptic(16);
    setVoiceError(null);
    setAudioBlocked(false);
    setIsMuted(false);

    // Clean up any existing session before starting a new one
    if (voiceSessionRef.current) {
      voiceSessionRef.current.stop();
      voiceSessionRef.current = null;
    }

    // Prime remote <audio> element inside user gesture for mobile Safari/Chrome autoplay policies
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = speakerMuted;
      remoteAudioRef.current.volume = 1;
    }

    const session = new CoupleVoiceSession({
      coupleId: couple.id,
      userId: user.id,
      isInitiator: couple.partner1Id === user.id,
      callbacks: {
        onStatusChange: (nextStatus, err) => {
          setVoiceStatus(nextStatus);
          if (err !== undefined) setVoiceError(err);
        },
        onDetailChange: (detail) => {
          setVoiceDetail(detail);
        },
        onRemoteStream: (stream) => {
          const audioEl = remoteAudioRef.current;
          if (!audioEl) return;
          audioEl.srcObject = stream;
          if (stream) {
            audioEl.muted = speakerMutedRef.current;
            audioEl.volume = 1;
            void audioEl
              .play()
              .then(() => setAudioBlocked(false))
              .catch(() => setAudioBlocked(true));
          } else {
            setAudioBlocked(false);
          }
        },
        onLocalSpeaking: setLocalSpeaking,
        onRemoteSpeaking: setRemoteSpeaking,
        onPartnerMuted: setPartnerMuted,
      },
    });
    voiceSessionRef.current = session;
    await session.start(canUseCloudRealtime);
  };

  const handleUnlockAudio = () => {
    const audioEl = remoteAudioRef.current;
    if (!audioEl) return;
    setSpeakerMuted(false);
    audioEl.muted = false;
    audioEl.volume = 1;
    void audioEl
      .play()
      .then(() => setAudioBlocked(false))
      .catch(() => setAudioBlocked(true));
  };

  const handleLeaveVoice = () => {
    triggerHaptic(14);
    voiceSessionRef.current?.stop();
    voiceSessionRef.current = null;
    setVoiceStatus('idle');
    setIsMuted(false);
    setPartnerMuted(false);
    setAudioBlocked(false);
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    voiceSessionRef.current?.setMuted(next);
    triggerHaptic(12);
  };

  const voiceActive =
    voiceStatus === 'connecting' || voiceStatus === 'connected' || voiceStatus === 'local_preview';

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

  // Which seat is at the bottom (YOU) and which is at the top (OPPONENT)
  const bottomSeat: LudoPlayer = game.mode === 'online' ? myOnlineSeat : 0;
  const topSeat: LudoPlayer = bottomSeat === 0 ? 1 : 0;

  // Resolve avatars for both seats
  const seatAvatars: [PlayerAvatarConfig, PlayerAvatarConfig] = useMemo(() => {
    const synced = game.avatars ?? DEFAULT_AVATARS;
    const p0 = bottomSeat === 0 ? myAvatar : synced[0];
    const p1 =
      game.mode === 'vs_ai'
        ? { emoji: '🤖', shape: 'hex' as const, color: 'sky' as const }
        : bottomSeat === 1
          ? myAvatar
          : synced[1];
    return [p0, p1];
  }, [game.avatars, game.mode, bottomSeat, myAvatar]);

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

  const playerNamesRef = useRef(playerNames);
  playerNamesRef.current = playerNames;
  const myAvatarRef = useRef(myAvatar);
  myAvatarRef.current = myAvatar;
  const recordWinRef = useRef(recordWin);
  recordWinRef.current = recordWin;
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  const pushOnlineState = useCallback(
    async (nextState: LudoGameState) => {
      if (nextState.mode !== 'online' || !canUseCloudRealtime || !couple || !user) return;
      const version = Math.max((nextState.syncVersion ?? 0) + 1, lastSyncVersionRef.current + 1);
      lastSyncVersionRef.current = version;
      const stamped: LudoGameState = { ...nextState, syncVersion: version };

      // 1. Instant WebSocket Broadcast (<50ms to partner's device!)
      realtimeConnRef.current?.broadcastState(stamped, user.id);

      // 2. Durable DB persistence in Supabase ludo_matches
      const isUuid = (val: string | null | undefined): val is string =>
        Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));
      const p0 = isUuid(couple.partner1Id)
        ? couple.partner1Id
        : isUuid(partner?.id)
          ? partner.id
          : user.id;
      const p1 = isUuid(couple.partner2Id)
        ? couple.partner2Id
        : isUuid(partner?.id)
          ? partner.id
          : user.id;
      await upsertOnlineLudoMatch({
        coupleId: couple.id,
        player0Id: p0,
        player1Id: p1,
        state: stamped,
        updatedBy: user.id,
      });
    },
    [canUseCloudRealtime, couple, user, partner?.id]
  );

  const pushOnlineStateRef = useRef(pushOnlineState);
  pushOnlineStateRef.current = pushOnlineState;

  const handleChangeMyAvatar = (next: PlayerAvatarConfig) => {
    setMyAvatar(next);
    try {
      localStorage.setItem(SIX_AVATAR_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    // Sync avatar immediately if currently in an online match
    if (screen === 'playing') {
      setGame((prev) => {
        const currentAvatars: [PlayerAvatarConfig, PlayerAvatarConfig] = prev.avatars
          ? ([...prev.avatars] as [PlayerAvatarConfig, PlayerAvatarConfig])
          : ([...DEFAULT_AVATARS] as [PlayerAvatarConfig, PlayerAvatarConfig]);
        currentAvatars[bottomSeat] = next;
        const updated: LudoGameState = { ...prev, avatars: currentAvatars };
        if (prev.mode === 'online') {
          void pushOnlineState(updated);
        }
        return updated;
      });
    }
  };

  // Subscribe to Supabase Realtime (Broadcast + Postgres Changes + Presence) when playing Online
  // Stable dependency list so changing avatar/names never tears down the WebSocket!
  useEffect(() => {
    if (screen !== 'playing' || game.mode !== 'online' || !canUseCloudRealtime || !couple?.id || !user?.id) {
      setRealtimeConnected(false);
      setPartnerOnline(false);
      realtimeConnRef.current = null;
      return;
    }

    let active = true;
    const coupleId = couple.id;
    const userId = user.id;
    setSyncingOnline(true);

    const conn = subscribeOnlineLudoMatch({
      coupleId,
      userId,
      onStatusChange: (connected) => {
        if (active) setRealtimeConnected(connected);
      },
      onPresenceChange: (present) => {
        if (active) setPartnerOnline(present);
      },
      onRemoteState: (remoteState, updatedBy) => {
        if (!active) return;
        const incomingVersion = typeof remoteState.syncVersion === 'number' ? remoteState.syncVersion : 0;
        if (incomingVersion > 0 && incomingVersion < lastSyncVersionRef.current) {
          return; // Ignore older out-of-order DB echo
        }
        if (incomingVersion > lastSyncVersionRef.current) {
          lastSyncVersionRef.current = incomingVersion;
        }

        const prevGame = gameRef.current;
        const normalized = normalizeGameState(remoteState, 'online');
        // Never leave local cup stuck when partner's update arrives
        cupPhaseRef.current = 'idle';
        setCupState('idle');
        setGame(normalized);

        if (updatedBy && updatedBy !== userId) {
          triggerHaptic(12);
          if (normalized.winner !== null && prevGame.winner === null) {
            triggerHaptic([40, 50, 40, 50, 80]);
            playWinFanfareSound();
            recordWinRef.current(normalized.winner, `${normalized.winner}-${normalized.lastEvent}`);
            showToastRef.current(`🏆 فاز ${playerNamesRef.current[normalized.winner]} في لعبة Six (سيس)!`, 'warm');
          } else {
            // Detect what changed so the partner hears live dice/move/capture/home sounds!
            let capturedAny = false;
            let reachedHomeAny = false;
            let enteredAny = false;
            let movedAny = false;

            for (const nextT of normalized.tokens) {
              const prevT = prevGame.tokens.find(
                (t) => t.player === nextT.player && t.id === nextT.id
              );
              if (!prevT || prevT.progress === nextT.progress) continue;
              movedAny = true;
              if (prevT.progress >= 0 && nextT.progress === -1) capturedAny = true;
              else if (prevT.progress < 56 && nextT.progress === 56) reachedHomeAny = true;
              else if (prevT.progress === -1 && nextT.progress === 0) enteredAny = true;
            }

            if (capturedAny) {
              playCaptureSound();
              triggerFxBanner('قتل قطعة! 💥');
            } else if (reachedHomeAny) {
              playHomeReachSound();
              triggerFxBanner('وصلت للبيت! 🏠');
            } else if (enteredAny) {
              playTokenEnterSound();
            } else if (movedAny) {
              playTokenMoveSound();
            } else if (normalized.hasRolled && !prevGame.hasRolled) {
              playDiceRollSound(normalized.rollHadSix);
              if (normalized.rollHadSix) triggerFxBanner('سيس! 6 ✨');
            }
          }
        }
      },
    });
    realtimeConnRef.current = conn;

    // Fetch existing online match (or create one only if none exists yet!)
    void fetchOnlineLudoMatch(coupleId).then((row) => {
      if (!active) return;
      setSyncingOnline(false);
      if (row?.state) {
        const normalized = normalizeGameState(row.state, 'online');
        const rowVersion = normalized.syncVersion ?? 0;
        if (rowVersion >= lastSyncVersionRef.current) {
          lastSyncVersionRef.current = rowVersion;
          const currentAvatars: [PlayerAvatarConfig, PlayerAvatarConfig] = normalized.avatars
            ? ([...normalized.avatars] as [PlayerAvatarConfig, PlayerAvatarConfig])
            : ([...DEFAULT_AVATARS] as [PlayerAvatarConfig, PlayerAvatarConfig]);
          const myCurr = currentAvatars[myOnlineSeat];
          const myDesired = myAvatarRef.current;
          const avatarChanged =
            !myCurr ||
            myCurr.emoji !== myDesired.emoji ||
            myCurr.shape !== myDesired.shape ||
            myCurr.color !== myDesired.color;

          if (avatarChanged) {
            currentAvatars[myOnlineSeat] = myDesired;
            const withMyAvatar = { ...normalized, avatars: currentAvatars };
            setGame(withMyAvatar);
            void pushOnlineStateRef.current(withMyAvatar);
          } else {
            setGame(normalized);
          }
        }
      } else {
        const fresh = createInitialLudoState('online', selectedVariant);
        const initAvatars: [PlayerAvatarConfig, PlayerAvatarConfig] = [...DEFAULT_AVATARS] as [
          PlayerAvatarConfig,
          PlayerAvatarConfig,
        ];
        initAvatars[myOnlineSeat] = myAvatarRef.current;
        const withAvatars = { ...fresh, avatars: initAvatars };
        setGame(withAvatars);
        void pushOnlineStateRef.current(withAvatars);
      }
    });

    return () => {
      active = false;
      conn.unsubscribe();
      realtimeConnRef.current = null;
    };
  }, [
    screen,
    game.mode,
    canUseCloudRealtime,
    couple?.id,
    user?.id,
    myOnlineSeat,
    selectedVariant,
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
    if (cupPhaseRef.current === 'tipping') return;
    stopShakeHaptics();
    cupPhaseRef.current = 'tipping';
    setCupState('tipping');
    triggerHaptic([18, 30, 22]);

    window.setTimeout(() => {
      const latestGame = gameRef.current;
      const rolled = rollThreeDice();
      const hasSix = rolled.includes(6);
      playDiceRollSound(hasSix);
      if (hasSix) triggerFxBanner('سيس! 6 ✨');
      const { nextState } = applyThreeDiceRoll(latestGame, rolled, playerNamesRef.current);
      cupPhaseRef.current = 'idle';
      setCupState('idle');
      setGame(nextState);
      void pushOnlineState(nextState);
    }, 380);
  };

  const handleCupPointerDown = () => {
    unlockGameAudio();
    const latest = gameRef.current;
    if (cupPhaseRef.current !== 'idle' || latest.hasRolled || !isMyTurn) return;
    holdStartRef.current = Date.now();
    cupPhaseRef.current = 'shaking';
    setCupState('shaking');
    triggerHaptic(15);
    playCupShakeSound();
    stopShakeHaptics();
    shakeHapticRef.current = window.setInterval(() => {
      triggerHaptic(10);
      playCupShakeSound();
    }, 150);
  };

  const handleCupPointerUp = () => {
    if (cupPhaseRef.current !== 'shaking') return;
    const heldMs = Date.now() - holdStartRef.current;
    const minShakeMs = 340;
    if (heldMs < minShakeMs) {
      // Transition to tipping guard immediately so pointerLeave cannot double-fire!
      cupPhaseRef.current = 'tipping';
      window.setTimeout(() => {
        cupPhaseRef.current = 'shaking';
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
    unlockGameAudio();
    if (!isMyTurn) return;
    const prevToken = game.tokens.find(
      (t) => t.player === game.currentTurn && t.id === tokenId
    );
    const wasInBase = prevToken?.progress === -1;
    const { nextState, captured, reachedHome } = applyTokenMove(game, tokenId, playerNames);
    if (nextState === game) return;

    triggerHaptic(captured ? [30, 40, 30] : reachedHome ? [20, 30, 20] : 15);
    if (nextState.winner !== null) {
      playWinFanfareSound();
    } else if (captured) {
      playCaptureSound();
      triggerFxBanner('قتل قطعة! 💥');
    } else if (reachedHome) {
      playHomeReachSound();
      triggerFxBanner('وصلت للبيت! 🏠');
    } else if (wasInBase) {
      playTokenEnterSound();
    } else {
      playTokenMoveSound();
    }

    setGame(nextState);
    void pushOnlineState(nextState);

    if (nextState.winner !== null) {
      triggerHaptic([40, 50, 40, 50, 80]);
      recordWin(nextState.winner, `${nextState.winner}-${Date.now()}`);
      showToast(`🏆 فاز ${playerNames[nextState.winner]} في لعبة Six (سيس)!`, 'warm');
    }
  };

  // AI Turn Automation in vs_ai mode
  useEffect(() => {
    if (screen !== 'playing' || game.mode !== 'vs_ai' || game.currentTurn !== 1 || game.winner !== null) {
      return;
    }

    if (!game.hasRolled && cupState === 'idle') {
      aiTimerRef.current = window.setTimeout(() => {
        cupPhaseRef.current = 'shaking';
        setCupState('shaking');
        playCupShakeSound();
        window.setTimeout(() => {
          cupPhaseRef.current = 'tipping';
          setCupState('tipping');
          window.setTimeout(() => {
            const rolled = rollThreeDice();
            playDiceRollSound(rolled.includes(6));
            cupPhaseRef.current = 'idle';
            setCupState('idle');
            setGame((curr) => {
              if (curr.currentTurn !== 1 || curr.hasRolled) return curr;
              return applyThreeDiceRoll(curr, rolled, playerNamesRef.current).nextState;
            });
          }, 380);
        }, 420);
      }, 650);
    } else if (game.hasRolled) {
      aiTimerRef.current = window.setTimeout(() => {
        setGame((curr) => {
          const aiMove = chooseBestAiMove(curr);
          if (aiMove === null) return curr;
          const prevT = curr.tokens.find((t) => t.player === curr.currentTurn && t.id === aiMove);
          const res = applyTokenMove(curr, aiMove, playerNamesRef.current);
          if (res.nextState.winner !== null) {
            playWinFanfareSound();
            recordWinRef.current(res.nextState.winner, `${res.nextState.winner}-${Date.now()}`);
            showToastRef.current(`🏆 فاز ${playerNamesRef.current[res.nextState.winner]} في لعبة Six (سيس)!`, 'warm');
          } else if (res.captured) {
            playCaptureSound();
            triggerFxBanner('قتل قطعة! 💥');
          } else if (res.reachedHome) {
            playHomeReachSound();
            triggerFxBanner('وصلت للبيت! 🏠');
          } else if (prevT?.progress === -1) {
            playTokenEnterSound();
          } else {
            playTokenMoveSound();
          }
          return res.nextState;
        });
      }, 650);
    }

    return () => {
      if (aiTimerRef.current) window.clearTimeout(aiTimerRef.current);
    };
  }, [screen, game, cupState]);

  const enterOrStartMatch = (mode: LudoMode, variant: LudoVariant, forceReset: boolean) => {
    if (aiTimerRef.current) window.clearTimeout(aiTimerRef.current);
    stopShakeHaptics();
    lastRecordedWinnerRef.current = null;
    cupPhaseRef.current = 'idle';
    setCupState('idle');

    // In Online mode from Lobby (forceReset = false): join existing live match cleanly without overwriting partner!
    if (mode === 'online' && !forceReset && canUseCloudRealtime) {
      lastSyncVersionRef.current = 0;
      setGame((prev) => ({ ...prev, mode: 'online', variant }));
      setScreen('playing');
      return;
    }

    const fresh = createInitialLudoState(mode, variant);
    const initAvatars: [PlayerAvatarConfig, PlayerAvatarConfig] = [...DEFAULT_AVATARS] as [
      PlayerAvatarConfig,
      PlayerAvatarConfig,
    ];
    const mySeat: LudoPlayer = mode === 'online' ? myOnlineSeat : 0;
    initAvatars[mySeat] = myAvatar;
    const withAvatars = { ...fresh, avatars: initAvatars };

    setGame(withAvatars);
    setScreen('playing');
    if (mode === 'online') {
      void pushOnlineState(withAvatars);
    }
  };

  const handleCreateRoomInvite = async () => {
    if (!canUseCloudRealtime || !couple || !user) return;
    triggerHaptic(16);
    setRoomBusy(true);
    setJoinCodeError(null);

    const code = generateRoomCode(6);
    const fresh = createInitialLudoState('online', selectedVariant);
    const initAvatars: [PlayerAvatarConfig, PlayerAvatarConfig] = [...DEFAULT_AVATARS] as [
      PlayerAvatarConfig,
      PlayerAvatarConfig,
    ];
    initAvatars[myOnlineSeat] = myAvatar;
    const withRoom: LudoGameState = {
      ...fresh,
      avatars: initAvatars,
      roomCode: code,
      roomHostId: user.id,
    };

    lastSyncVersionRef.current = 0;
    setGame(withRoom);
    setCreatedRoomCode(code);
    await pushOnlineState(withRoom);
    setRoomBusy(false);
    setTableCodeModalOpen(true);
    setScreen('playing');
  };

  const handleCopyRoomCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCodeCopied(true);
      triggerHaptic(10);
      setTimeout(() => setCodeCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleShareWhatsApp = (code: string) => {
    triggerHaptic(14);
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const joinLink = origin ? `${origin}/?joinGame=${encodeURIComponent(code)}` : '';
    const text = [
      `🎲 تعال نلعب Six (سيس) معاً في تطبيق رفيق!`,
      `كود الغرفة: ${code}`,
      joinLink ? `رابط الدخول السريع: ${joinLink}` : '',
      `أدخل الكود في قسم الألعاب للانضمام فوراً 💛`,
    ]
      .filter(Boolean)
      .join('\n');
    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleJoinByRoomCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = joinCodeInput.trim().toUpperCase();
    if (cleaned.length < 4) {
      setJoinCodeError('الرجاء إدخال كود الغرفة المكون من 6 خانات.');
      return;
    }
    if (!canUseCloudRealtime || !couple || !user) {
      setJoinCodeError('تأكد من الاتصال بالإنترنت وربط حسابك مع شريكك.');
      return;
    }

    triggerHaptic(16);
    setRoomBusy(true);
    setJoinCodeError(null);

    const row = await fetchOnlineLudoMatch(couple.id);
    const activeCode = row?.state?.roomCode?.trim().toUpperCase();

    if (!row?.state || !activeCode) {
      setRoomBusy(false);
      setJoinCodeError('لا توجد غرفة نشطة حالياً — اطلب من شريكك إنشاء كود غرفة جديد.');
      return;
    }

    if (activeCode !== cleaned) {
      setRoomBusy(false);
      setJoinCodeError('كود الغرفة غير صحيح — تأكد من الكود المرسل من شريكك.');
      return;
    }

    const normalized = normalizeGameState(row.state, 'online');
    lastSyncVersionRef.current = normalized.syncVersion ?? 0;
    setGame(normalized);
    setCreatedRoomCode(activeCode);
    setRoomBusy(false);
    setJoinModalOpen(false);
    setTableCodeModalOpen(false);
    setScreen('playing');
    showToast('تم الانضمام للغرفة بنجاح 🎲 بالتوفيق!', 'success');
  };

  // Board lookup maps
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
  // SCREEN 1: GAMES HUB LIST
  // ============================================================================
  if (screen === 'hub') {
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

        <button
          type="button"
          onClick={() => {
            triggerHaptic(12);
            setScreen('lobby');
          }}
          className="w-full text-right rounded-3xl p-5 bg-white dark:bg-[#181F33] border border-[#E8DCE3] dark:border-[#232D47] shadow-md hover:border-[#A2185B]/50 active:scale-[0.99] transition space-y-4"
        >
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
                الدخول بـ 6، الفوز بالتسلسل 1←6، و6 يمنحك رمية إضافية!
              </p>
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
              <span>تخصيص الأفاتار</span>
            </span>
          </div>

          <div className="pt-2 border-t border-[#EFE5EB] dark:border-[#232D47] flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5C6B73] dark:text-[#8E9BB5]">
              النتيجة: {scores.player0} — {scores.player1}
            </span>
            <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#A2185B] text-white text-xs font-bold">
              <span>إعداد المباراة</span>
              <ChevronLeft className="w-4 h-4" />
            </span>
          </div>
        </button>
      </div>
    );
  }

  // ============================================================================
  // SCREEN 2: PRE-GAME LOBBY (Choose Mode, Variant & Customize Avatar BEFORE Playing)
  // ============================================================================
  if (screen === 'lobby') {
    const modeOptions: { id: LudoMode; title: string; desc: string; icon: typeof Globe }[] = [
      {
        id: 'online',
        title: 'أونلاين مع شريكك',
        desc: 'مزامنة لحظية + مايك صوتي مباشر',
        icon: Globe,
      },
      {
        id: 'pass_and_play',
        title: 'نفس الجهاز',
        desc: 'العبوا معاً بالتناوب على هاتف واحد',
        icon: Users,
      },
      {
        id: 'vs_ai',
        title: 'ضد الذكاء الاصطناعي',
        desc: 'تحدَّ رفيق الذكي في جولة ممتعة',
        icon: Bot,
      },
    ];

    return (
      <div className="space-y-5">
        {/* Lobby Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setScreen('hub')}
              className="w-10 h-10 rounded-xl bg-white dark:bg-[#181F33] border border-[#E8DCE3] dark:border-[#232D47] flex items-center justify-center"
              aria-label="رجوع لقائمة الألعاب"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
            <div>
              <h2 className="text-base font-bold">إعداد لعبة Six (سيس)</h2>
              <p className="text-[11px] text-[#5C6B73] dark:text-[#8E9BB5]">
                اختر نوع اللعب وأفاتارك قبل البدء
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="w-10 h-10 rounded-xl bg-white dark:bg-[#181F33] border border-[#E8DCE3] dark:border-[#232D47] flex items-center justify-center text-[#A2185B] dark:text-[#F279B2]"
            aria-label="إعدادات الأفاتار"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>

        {/* My Avatar Preview Card */}
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="w-full rounded-2xl p-4 bg-white dark:bg-[#181F33] border border-[#E8DCE3] dark:border-[#232D47] flex items-center justify-between gap-3 hover:border-[#A2185B]/40 transition text-right"
        >
          <div className="flex items-center gap-3.5">
            <PlayerAvatar config={myAvatar} size="md" activeTurn />
            <div>
              <p className="text-sm font-bold text-[#1C252C] dark:text-white">
                {user?.fullName ?? 'أنت'}
              </p>
              <p className="text-xs text-[#5C6B73] dark:text-[#8E9BB5]">
                اضغط لتغيير الأفاتار وشكله ولونه
              </p>
            </div>
          </div>
          <span className="px-3 py-1.5 rounded-xl bg-[#A2185B]/10 text-[#A2185B] dark:text-[#F279B2] text-xs font-bold">
            تخصيص
          </span>
        </button>

        {/* Step 1: Choose Mode */}
        <div className="space-y-2.5">
          <p className="text-xs font-bold text-[#5C6B73] dark:text-[#96A2BC] px-1">
            1. اختر وضع اللعب
          </p>
          <div className="space-y-2">
            {modeOptions.map(({ id, title, desc, icon: Icon }) => {
              const active = selectedMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(10);
                    setSelectedMode(id);
                  }}
                  className={`w-full p-3.5 rounded-2xl border-2 flex items-center justify-between gap-3 text-right transition ${
                    active
                      ? 'bg-[#A2185B]/10 border-[#A2185B]'
                      : 'bg-white dark:bg-[#181F33] border-[#E8DCE3] dark:border-[#232D47]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        active
                          ? 'bg-[#A2185B] text-white'
                          : 'bg-[#FAF7F9] dark:bg-[#0F1423] text-[#5C6B73] dark:text-[#8E9BB5]'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-[#1C252C] dark:text-white">{title}</p>
                      <p className="text-[11px] text-[#5C6B73] dark:text-[#8E9BB5]">{desc}</p>
                    </div>
                  </div>
                  <span
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                      active ? 'border-[#A2185B] bg-[#A2185B] text-white' : 'border-[#CBD5E1] dark:border-[#2C3757]'
                    }`}
                  >
                    {active && <Check className="w-3 h-3 stroke-[3]" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 2: Choose Variation (Circular Icon Chips — Ludo-style UX in Rafeek theme) */}
        <div className="bg-white dark:bg-[#181F33] rounded-[26px] p-4 shadow-[0_6px_24px_rgba(15,23,42,0.05)] border border-[#ECEFF4] dark:border-[#232D47] space-y-3">
          <p className="text-xs font-bold text-[#5C6B73] dark:text-[#96A2BC] text-center">
            اختر نوع الجولة
          </p>
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                ['classic', 'كلاسيك', '4 قطع لكل لاعب', Star],
                ['quick', 'سريع', 'قطعتان لكل لاعب', Zap],
              ] as [LudoVariant, string, string, typeof Star][]
            ).map(([id, title, subtitle, Icon]) => {
              const active = selectedVariant === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(10);
                    setSelectedVariant(id);
                  }}
                  className={`p-3.5 rounded-2xl border-2 flex flex-col items-center text-center gap-2 transition ${
                    active
                      ? 'bg-[#A2185B]/[0.06] border-[#A2185B]'
                      : 'bg-[#F6F8FB] dark:bg-[#0F1423] border-transparent'
                  }`}
                >
                  <span
                    className={`w-14 h-14 rounded-full flex items-center justify-center transition ${
                      active
                        ? 'bg-gradient-to-br from-[#A2185B] to-[#C42573] text-white shadow-md shadow-[#A2185B]/30 ring-4 ring-[#A2185B]/15'
                        : 'bg-[#E2E8F0]/80 dark:bg-[#1E293B] text-[#64748B] dark:text-[#94A3B8]'
                    }`}
                  >
                    <Icon className="w-6 h-6" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-[#1C252C] dark:text-white">{title}</p>
                    <p className="text-[11px] text-[#64748B] dark:text-[#8E9BB5]">{subtitle}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary START CTA */}
        <div className="space-y-2">
          <button
            type="button"
            disabled={roomBusy}
            onClick={() => {
              triggerHaptic(18);
              if (selectedMode === 'online' && canUseCloudRealtime) {
                void handleCreateRoomInvite();
              } else {
                enterOrStartMatch(selectedMode, selectedVariant, false);
              }
            }}
            className="w-full min-h-[54px] rounded-2xl bg-gradient-to-l from-[#A2185B] to-[#87134B] hover:opacity-95 disabled:opacity-60 text-white text-base font-bold shadow-lg shadow-[#A2185B]/25 flex items-center justify-center gap-2 active:scale-[0.99] transition"
          >
            <Play className="w-5 h-5 fill-current" />
            <span>
              {roomBusy
                ? 'جاري تجهيز الغرفة...'
                : selectedMode === 'online'
                  ? 'ابدأ غرفة خاصة (كود دعوة)'
                  : 'ابدأ المباراة الآن'}
            </span>
          </button>

          {selectedMode === 'online' && canUseCloudRealtime && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(12);
                setTableCodeModalOpen(false);
                enterOrStartMatch('online', selectedVariant, false);
              }}
              className="w-full min-h-[42px] rounded-xl text-xs font-bold text-[#5C6B73] dark:text-[#96A2BC] hover:text-[#A2185B] transition"
            >
              متابعة المباراة الجارية دون كود جديد
            </button>
          )}
        </div>

        {/* Bottom "Have a Private Table Code? [Join]" Bar (Image 4 UX in Rafeek style) */}
        {selectedMode === 'online' && canUseCloudRealtime && (
          <div className="rounded-[22px] p-3.5 bg-white dark:bg-[#181F33] border border-[#ECEFF4] dark:border-[#232D47] shadow-[0_6px_24px_rgba(15,23,42,0.05)] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-[#2DAAE1]/12 text-[#2DAAE1] flex items-center justify-center shrink-0">
                <KeyRound className="w-4 h-4" />
              </span>
              <p className="text-xs font-bold text-[#1C252C] dark:text-white leading-snug">
                لديك كود غرفة من شريكك؟
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic(12);
                setJoinCodeError(null);
                setJoinModalOpen(true);
              }}
              className="min-h-[42px] px-5 rounded-xl bg-[#2DAAE1] hover:bg-[#2292C4] text-white text-xs font-bold shrink-0 shadow-sm shadow-[#2DAAE1]/25 active:scale-95 transition"
            >
              انضمام
            </button>
          </div>
        )}

        {/* Centered Join-by-Code Popup Modal */}
        {joinModalOpen && (
          <div
            className="fixed inset-0 z-50 bg-[#0F1423]/70 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setJoinModalOpen(false)}
          >
            <form
              onSubmit={(e) => void handleJoinByRoomCode(e)}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs bg-white dark:bg-[#171E2E] rounded-[26px] p-5 shadow-2xl border border-[#ECEFF4] dark:border-[#232D47] space-y-4 animate-winner-pop"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-9 h-9 rounded-xl bg-[#2DAAE1]/12 text-[#2DAAE1] flex items-center justify-center">
                    <KeyRound className="w-4 h-4" />
                  </span>
                  <h3 className="text-sm font-bold text-[#1C252C] dark:text-white">
                    انضمام بكود الغرفة
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setJoinModalOpen(false)}
                  className="w-8 h-8 rounded-xl bg-[#F4F6FA] dark:bg-[#101624] flex items-center justify-center text-[#64748B]"
                  aria-label="إغلاق"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <input
                type="text"
                autoFocus
                maxLength={8}
                value={joinCodeInput}
                onChange={(e) => {
                  setJoinCodeInput(e.target.value.toUpperCase());
                  if (joinCodeError) setJoinCodeError(null);
                }}
                placeholder="أدخل الكود (مثال: K7M4P9)"
                className="w-full min-h-[50px] px-4 rounded-2xl bg-[#F4F6FA] dark:bg-[#101624] border-2 border-[#E2E8F0] dark:border-[#2A3550] text-center text-lg font-bold tracking-[0.22em] uppercase focus:outline-none focus:border-[#2DAAE1]"
              />

              {joinCodeError && (
                <p className="text-[11px] text-[#B55447] dark:text-[#F09A8E] bg-[#B55447]/10 px-3 py-2 rounded-xl text-center">
                  {joinCodeError}
                </p>
              )}

              <button
                type="submit"
                disabled={roomBusy || joinCodeInput.trim().length < 4}
                className="w-full min-h-[48px] rounded-2xl bg-[#2DAAE1] hover:bg-[#2292C4] disabled:opacity-50 text-white text-sm font-bold transition"
              >
                {roomBusy ? 'جاري التحقق...' : 'دخول الغرفة الآن'}
              </button>
            </form>
          </div>
        )}

        <SixGameSettingsModal
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          avatar={myAvatar}
          onChangeAvatar={handleChangeMyAvatar}
          inMatch={false}
        />
      </div>
    );
  }

  // ============================================================================
  // SCREEN 3: PRO FULL-SCREEN ZERO-SCROLL ARENA (100dvh, Fits Everything Cleanly)
  // ============================================================================
  const totalPerPlayer = game.variant === 'quick' ? 2 : 4;
  const homeCountFor = (seat: LudoPlayer) =>
    game.tokens.filter((t) => t.player === seat && t.progress === 56).length;
  const scoreFor = (seat: LudoPlayer) => (seat === 0 ? scores.player0 : scores.player1);

  return (
    <div className="fixed inset-0 z-40 h-[100dvh] w-full overflow-hidden bg-[#FAF7F9] dark:bg-[#0F1423]">
      {/* Visible 1x1 audio element (opacity 0.01 avoids mobile browser suppression of hidden/clipped audio) */}
      <audio
        ref={remoteAudioRef}
        autoPlay
        playsInline
        style={{ position: 'fixed', width: 1, height: 1, opacity: 0.01, pointerEvents: 'none' }}
      />

      <div className="h-full max-w-lg mx-auto flex flex-col justify-between px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] gap-1.5">
        {/* 1. Ultra-Slim Top Arena Bar */}
        <div className="flex items-center justify-between gap-2 shrink-0 h-9">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                setExitConfirmOpen(true);
              }}
              className="w-8 h-8 rounded-xl bg-white dark:bg-[#181F33] border border-[#E8DCE3] dark:border-[#232D47] flex items-center justify-center shrink-0"
              aria-label="الخروج من المباراة"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <h2 className="text-xs font-bold shrink-0">Six (سيس)</h2>
            {game.mode === 'online' && canUseCloudRealtime ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white dark:bg-[#181F33] border border-[#E8DCE3] dark:border-[#232D47] text-[10px] font-bold truncate">
                {realtimeConnected ? (
                  <Wifi className="w-3 h-3 text-[#34C759] shrink-0" />
                ) : (
                  <WifiOff className="w-3 h-3 text-[#F59E0B] shrink-0" />
                )}
                <span className="truncate">
                  {syncingOnline ? 'مزامنة...' : partnerOnline ? 'متصل 🟢' : 'بانتظار الشريك'}
                </span>
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full bg-[#2DAAE1]/15 text-[#1B7EA8] dark:text-[#7AD2F6] text-[10px] font-bold">
                {game.mode === 'vs_ai' ? 'ضد AI' : 'نفس الجهاز'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleSfx}
              className={`w-8 h-8 rounded-xl border flex items-center justify-center transition ${
                sfxMuted
                  ? 'bg-[#FAF7F9] dark:bg-[#0F1423] border-[#E8DCE3] dark:border-[#232D47] text-[#8E9BB5]'
                  : 'bg-white dark:bg-[#181F33] border-[#E8DCE3] dark:border-[#232D47] text-[#2DAAE1]'
              }`}
              title={sfxMuted ? 'تشغيل مؤثرات اللعبة الصوتية' : 'كتم مؤثرات اللعبة الصوتية'}
              aria-label={sfxMuted ? 'تشغيل صوت اللعبة' : 'كتم صوت اللعبة'}
            >
              {sfxMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setReactionsOpen((v) => !v)}
              className={`w-8 h-8 rounded-xl border flex items-center justify-center transition ${
                reactionsOpen
                  ? 'bg-[#A2185B] border-[#A2185B] text-white'
                  : 'bg-white dark:bg-[#181F33] border-[#E8DCE3] dark:border-[#232D47] text-[#A2185B] dark:text-[#F279B2]'
              }`}
              title="رسائل سريعة للشريك"
              aria-label="رسائل سريعة"
            >
              <MessageCircleHeart className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="h-8 px-2.5 rounded-xl bg-white dark:bg-[#181F33] border border-[#E8DCE3] dark:border-[#232D47] text-[11px] font-bold text-[#1C252C] dark:text-white inline-flex items-center gap-1"
              aria-label="إعدادات اللعبة والأفاتار"
            >
              <Settings className="w-3.5 h-3.5 text-[#A2185B] dark:text-[#F279B2]" />
              <span>الإعدادات</span>
            </button>
          </div>
        </div>

        {/* Floating Quick Reactions Tray (overlays without pushing layout!) */}
        {reactionsOpen && (
          <div className="fixed top-12 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-1.5rem)] max-w-md bg-white/95 dark:bg-[#181F33]/95 backdrop-blur-md rounded-2xl p-2 shadow-xl border border-[#E8DCE3] dark:border-[#232D47] flex items-center gap-1.5 overflow-x-auto">
            {GAME_REACTIONS.map((msg) => (
              <button
                key={msg}
                type="button"
                onClick={() => {
                  void sendCheer(`🎲 Six (سيس): ${msg}`);
                  setReactionsOpen(false);
                }}
                className="min-h-[34px] px-3 rounded-xl bg-[#FAF7F9] dark:bg-[#0F1423] border border-[#E8DCE3] dark:border-[#232D47] text-[11px] font-semibold whitespace-nowrap hover:border-[#A2185B] transition shrink-0"
              >
                {msg}
              </button>
            ))}
          </div>
        )}

        {/* 2. TOP PLAYER HUD (OPPONENT — Compact Avatar or "+ Invite" Slot + Voice Status) */}
        <div
          className={`shrink-0 rounded-2xl px-3 py-1.5 border-2 flex items-center justify-between gap-2 transition ${
            game.currentTurn === topSeat && game.winner === null
              ? topSeat === 0
                ? 'bg-[#A2185B]/10 border-[#A2185B] shadow-xs'
                : 'bg-[#2DAAE1]/15 border-[#2DAAE1] shadow-xs'
              : 'bg-white dark:bg-[#181F33] border-[#E8DCE3] dark:border-[#232D47]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {game.mode === 'online' && !partnerOnline ? (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(12);
                  setTableCodeModalOpen(true);
                }}
                className="w-9 h-9 rounded-full border-2 border-dashed border-[#2DAAE1] bg-[#2DAAE1]/10 text-[#2DAAE1] flex items-center justify-center shrink-0 active:scale-95 transition"
                title="دعوة الشريك بكود الغرفة"
                aria-label="دعوة الشريك"
              >
                <Plus className="w-4 h-4 stroke-[2.6]" />
              </button>
            ) : (
              <PlayerAvatar
                config={seatAvatars[topSeat]}
                size="sm"
                activeTurn={game.currentTurn === topSeat && game.winner === null}
                speaking={remoteSpeaking}
              />
            )}

            {game.mode === 'online' && (
              <button
                type="button"
                onClick={() => setSpeakerMuted((s) => !s)}
                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition ${
                  speakerMuted
                    ? 'bg-[#E11D48]/15 text-[#E11D48]'
                    : remoteSpeaking
                      ? 'bg-[#2DAAE1] text-white ring-3 ring-[#2DAAE1]/30'
                      : voiceActive
                        ? 'bg-[#2DAAE1]/15 text-[#2DAAE1]'
                        : 'bg-[#FAF7F9] dark:bg-[#0F1423] text-[#8E9BB5]'
                }`}
                title={speakerMuted ? 'تشغيل صوت الشريك' : 'كتم صوت الشريك'}
                aria-label="صوت الشريك"
              >
                {speakerMuted ? (
                  <VolumeX className="w-3.5 h-3.5" />
                ) : partnerMuted ? (
                  <MicOff className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
              </button>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    topSeat === 0 ? 'bg-[#A2185B]' : 'bg-[#2DAAE1]'
                  }`}
                />
                <span className="text-xs font-bold truncate">{playerNames[topSeat]}</span>
              </div>
              <p className="text-[10px] text-[#5C6B73] dark:text-[#8E9BB5] leading-tight">
                في البيت: {homeCountFor(topSeat)}/{totalPerPlayer}
                {game.currentTurn === topSeat && game.winner === null ? ' • دوره الآن' : ''}
              </p>
            </div>
          </div>

          <span className="px-2 py-0.5 rounded-lg bg-[#FAF7F9] dark:bg-[#0F1423] text-[11px] font-bold inline-flex items-center gap-1 shrink-0">
            <Trophy className="w-3 h-3 text-[#D4A373]" />
            <span>{scoreFor(topSeat)}</span>
          </span>
        </div>

        {/* 3. CENTER RESPONSIVE SQUARE BOARD (Auto-fits remaining viewport height!) */}
        <div className="flex-1 min-h-0 flex items-center justify-center">
          <div
            dir="ltr"
            style={{ width: 'min(100%, 420px, calc(100dvh - 270px))' }}
            className="aspect-square bg-white dark:bg-[#141B2D] rounded-2xl p-1 shadow-md border-2 border-[#E8DCE3] dark:border-[#232D47] relative"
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
                      <Star className="w-2.5 h-2.5 text-[#8C98A0]/70 fill-current" />
                    )}

                    {stretchStepNum !== undefined && cellTokens.length === 0 && (
                      <span className="text-[8px] font-bold text-[#1C252C]/55 dark:text-white/55 select-none">
                        {stretchStepNum}
                      </span>
                    )}

                    {r === 7 && c === 7 && (
                      <div className="flex flex-col items-center justify-center leading-none">
                        <Crown className="w-3 h-3 text-[#2DAAE1] fill-[#2DAAE1]/30" />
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
                          className={`relative z-10 w-[86%] h-[86%] rounded-full p-[2px] shadow-[0_2px_5px_rgba(0,0,0,0.35)] flex items-center justify-center transition-transform ${offsetClass} ${
                            token.player === 0
                              ? 'bg-gradient-to-b from-[#F9D77E] via-[#D49B35] to-[#8C5B10]'
                              : 'bg-gradient-to-b from-[#E0F2FE] via-[#7DD3FC] to-[#0284C7]'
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
                          <span
                            className={`w-full h-full rounded-full border border-white/85 flex items-center justify-center text-[8px] font-bold text-white shadow-inner ${
                              token.player === 0
                                ? 'bg-gradient-to-b from-[#C42573] to-[#7D0E45]'
                                : 'bg-gradient-to-b from-[#38BDF8] to-[#0369A1]'
                            }`}
                          >
                            {isLockedThisRoll ? <Lock className="w-2.5 h-2.5" /> : token.id + 1}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {/* Floating Action Burst Banner (Six! / Capture! / Home!) */}
            {fxBanner && game.winner === null && (
              <div
                key={fxBanner.id}
                dir="rtl"
                className="pointer-events-none absolute top-3 left-1/2 z-20 animate-fx-banner"
              >
                <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-gradient-to-l from-[#A2185B] to-[#2DAAE1] text-white text-xs font-bold shadow-lg whitespace-nowrap">
                  {fxBanner.text}
                </span>
              </div>
            )}

            {/* Centered TABLE CODE Floating Overlay over the Board (Image 1 UX in Rafeek style) */}
            {tableCodeModalOpen && game.mode === 'online' && game.winner === null && (
              <div
                dir="rtl"
                className="absolute inset-0 bg-[#0F1423]/72 backdrop-blur-xs rounded-2xl flex items-center justify-center p-4 z-30"
              >
                <div className="w-full max-w-[270px] bg-white dark:bg-[#171E2E] rounded-[24px] p-5 shadow-2xl border-2 border-[#A2185B]/35 text-center space-y-3.5 animate-winner-pop">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8]">
                      كود الغرفة الخاصة
                    </span>
                    <button
                      type="button"
                      onClick={() => setTableCodeModalOpen(false)}
                      className="w-7 h-7 rounded-lg bg-[#F4F6FA] dark:bg-[#101624] text-[#64748B] flex items-center justify-center"
                      aria-label="إغلاق"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Big Bold Code + Copy Icon */}
                  <div className="flex items-center justify-center gap-2.5 bg-[#F4F6FA] dark:bg-[#101624] rounded-2xl py-3 px-4 border border-dashed border-[#A2185B]/45">
                    <span className="text-2xl font-extrabold tracking-[0.22em] text-[#A2185B] dark:text-[#F279B2] select-all">
                      {game.roomCode ?? createdRoomCode ?? '------'}
                    </span>
                    {(game.roomCode ?? createdRoomCode) && (
                      <button
                        type="button"
                        onClick={() => void handleCopyRoomCode((game.roomCode ?? createdRoomCode)!)}
                        className="w-9 h-9 rounded-xl bg-white dark:bg-[#171E2E] border border-[#E2E8F0] dark:border-[#232D47] flex items-center justify-center text-[#1C252C] dark:text-white active:scale-95 transition"
                        aria-label="نسخ كود الغرفة"
                      >
                        {codeCopied ? (
                          <Check className="w-4 h-4 text-[#16A34A]" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                    )}
                  </div>

                  {/* Live Partner Presence Status */}
                  <p className="text-[11px] font-semibold text-[#5C6B73] dark:text-[#96A2BC]">
                    {partnerOnline
                      ? `✅ انضم ${partner?.fullName ?? 'شريكك'} للغرفة — يمكنكما البدء الآن!`
                      : 'بانتظار انضمام شريكك عبر الكود...'}
                  </p>

                  {/* Green WhatsApp Share Button */}
                  {(game.roomCode ?? createdRoomCode) && (
                    <button
                      type="button"
                      onClick={() => handleShareWhatsApp((game.roomCode ?? createdRoomCode)!)}
                      className="w-full min-h-[44px] rounded-2xl bg-[#25D366] hover:bg-[#1FB858] text-white text-xs font-bold flex items-center justify-center gap-2 shadow-md shadow-[#25D366]/25 active:scale-[0.98] transition"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>مشاركة الكود عبر واتساب</span>
                    </button>
                  )}

                  {/* Start / Enter Board Button */}
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(14);
                      setTableCodeModalOpen(false);
                    }}
                    className={`w-full min-h-[44px] rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                      partnerOnline
                        ? 'bg-gradient-to-l from-[#A2185B] to-[#C42573] text-white shadow-md shadow-[#A2185B]/30'
                        : 'bg-[#F1F5F9] dark:bg-[#1E293B] text-[#334155] dark:text-[#E2E8F0]'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>{partnerOnline ? 'ابدأ اللعب الآن' : 'الانتظار على الرقعة'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Centered EXIT? Confirmation Popup over the Board (Image 2 UX in Rafeek style) */}
            {exitConfirmOpen && (
              <div
                dir="rtl"
                className="absolute inset-0 bg-[#0F1423]/76 backdrop-blur-xs rounded-2xl flex items-center justify-center p-4 z-40"
              >
                <div className="w-full max-w-[270px] bg-white dark:bg-[#171E2E] rounded-[24px] p-5 shadow-2xl border border-[#ECEFF4] dark:border-[#232D47] text-center space-y-4 animate-winner-pop">
                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-[#1C252C] dark:text-white">
                      الخروج من المباراة؟
                    </h3>
                    <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                      هل أنت متأكد من رغبتك في مغادرة الجولة الحالية؟
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(14);
                        setExitConfirmOpen(false);
                        setTableCodeModalOpen(false);
                        setScreen('lobby');
                      }}
                      className="min-h-[44px] rounded-2xl bg-[#E11D48] hover:bg-[#BE123C] text-white text-xs font-bold shadow-sm transition"
                    >
                      نعم، خروج
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(10);
                        setExitConfirmOpen(false);
                      }}
                      className="min-h-[44px] rounded-2xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold shadow-sm transition"
                    >
                      لا، متابعة
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Winner Celebration Overlay with Animated Confetti */}
            {game.winner !== null && (
              <div
                dir="rtl"
                className="absolute inset-0 bg-[#0F1423]/86 backdrop-blur-sm rounded-2xl flex flex-col items-center justify-center p-5 text-center text-white z-30 overflow-hidden"
              >
                {/* Falling Confetti Particles */}
                <div className="pointer-events-none absolute inset-0 overflow-hidden">
                  {CONFETTI_PIECES.map((piece, idx) => (
                    <span
                      key={idx}
                      style={{
                        left: piece.left,
                        backgroundColor: piece.color,
                        animationDelay: piece.delay,
                      }}
                      className={`absolute -top-3 ${piece.size} rounded-xs animate-confetti-fall`}
                    />
                  ))}
                </div>

                <div className="relative z-10 flex flex-col items-center animate-winner-pop">
                  <div className="mb-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F59E0B]/20 border border-[#F59E0B]/50 text-[#FDE68A] text-[11px] font-bold">
                    <Trophy className="w-3.5 h-3.5 text-[#FBBF24]" />
                    <span>بطل الجولة!</span>
                  </div>
                  <div className="relative">
                    <div className="absolute -inset-2 rounded-full bg-[#A2185B]/40 blur-md animate-pulse" />
                    <div className="relative">
                      <PlayerAvatar config={seatAvatars[game.winner]} size="lg" activeTurn />
                    </div>
                  </div>
                  <h3 className="text-xl font-bold mt-3 mb-1">
                    مبروك {playerNames[game.winner]}! 🎉🏆
                  </h3>
                  <p className="text-xs text-white/85 mb-4">
                    فوز مستحق وممتع في لعبة Six (سيس) ✨
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => enterOrStartMatch(game.mode, game.variant, true)}
                      className="min-h-[44px] px-5 rounded-xl bg-gradient-to-l from-[#A2185B] to-[#C42573] hover:opacity-95 text-white text-xs font-bold shadow-lg shadow-[#A2185B]/40"
                    >
                      جولة جديدة 🎲
                    </button>
                    <button
                      type="button"
                      onClick={() => setScreen('lobby')}
                      className="min-h-[44px] px-4 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold"
                    >
                      اللوبي
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 4. BOTTOM PLAYER HUD (YOU — Compact Avatar + Live Mic Right Beside It) */}
        <div
          className={`shrink-0 rounded-2xl px-3 py-1.5 border-2 flex items-center justify-between gap-2 transition ${
            game.currentTurn === bottomSeat && game.winner === null
              ? bottomSeat === 0
                ? 'bg-[#A2185B]/10 border-[#A2185B] shadow-xs'
                : 'bg-[#2DAAE1]/15 border-[#2DAAE1] shadow-xs'
              : 'bg-white dark:bg-[#181F33] border-[#E8DCE3] dark:border-[#232D47]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <PlayerAvatar
              config={seatAvatars[bottomSeat]}
              size="sm"
              activeTurn={game.currentTurn === bottomSeat && game.winner === null}
              speaking={localSpeaking}
              onClick={() => setSettingsOpen(true)}
            />

            {/* Quick Emoji & Mic Buttons RIGHT NEXT TO YOUR AVATAR (Image 1 UX) */}
            <div className="flex items-center gap-1 shrink-0 relative">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(10);
                  setEmojiTrayOpen((v) => !v);
                }}
                className={`w-8 h-8 rounded-full flex items-center justify-center transition ${
                  emojiTrayOpen
                    ? 'bg-[#2DAAE1] text-white'
                    : 'bg-[#F4F6FA] dark:bg-[#0F1423] text-[#5C6B73] dark:text-[#96A2BC]'
                }`}
                title="إرسال إيموجي سريع"
                aria-label="إيموجي سريع"
              >
                <Smile className="w-3.5 h-3.5" />
              </button>

              {emojiTrayOpen && (
                <div className="absolute bottom-10 right-0 z-50 bg-white dark:bg-[#171E2E] rounded-2xl p-1.5 shadow-xl border border-[#ECEFF4] dark:border-[#232D47] flex items-center gap-1">
                  {QUICK_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        triggerHaptic(10);
                        setEmojiTrayOpen(false);
                        triggerFxBanner(`${em}`);
                        void sendCheer(`🎲 ${em}`);
                      }}
                      className="w-8 h-8 rounded-xl hover:bg-[#F4F6FA] dark:hover:bg-[#101624] text-base flex items-center justify-center active:scale-90 transition"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}

              {!voiceActive ? (
                <button
                  type="button"
                  onClick={() => void handleJoinVoice()}
                  className="w-8 h-8 rounded-full bg-[#A2185B] hover:bg-[#87134B] text-white flex items-center justify-center shadow-xs active:scale-95 transition"
                  title="فتح المايك للتحدث مع شريكك"
                  aria-label="فتح المايك"
                >
                  <Mic className="w-3.5 h-3.5" />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    className={`w-8 h-8 rounded-full flex items-center justify-center transition ${
                      isMuted
                        ? 'bg-[#2DAAE1]/20 text-[#2DAAE1]'
                        : localSpeaking
                          ? 'bg-[#34C759] text-white ring-3 ring-[#34C759]/30'
                          : 'bg-[#A2185B] text-white'
                    }`}
                    title={isMuted ? 'إلغاء كتم المايك' : 'كتم المايك'}
                    aria-label="كتم المايك"
                  >
                    {isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={handleLeaveVoice}
                    className="w-7 h-7 rounded-full bg-[#E11D48]/15 text-[#E11D48] flex items-center justify-center transition"
                    title="إغلاق المايك"
                    aria-label="إغلاق المايك"
                  >
                    <PhoneOff className="w-3 h-3" />
                  </button>
                </>
              )}
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    bottomSeat === 0 ? 'bg-[#A2185B]' : 'bg-[#2DAAE1]'
                  }`}
                />
                <span className="text-xs font-bold truncate">{playerNames[bottomSeat]}</span>
              </div>
              <p className="text-[10px] text-[#5C6B73] dark:text-[#8E9BB5] leading-tight truncate">
                في البيت: {homeCountFor(bottomSeat)}/{totalPerPlayer}
                {voiceError
                  ? ` • ${voiceError}`
                  : voiceActive
                    ? isMuted
                      ? ' • مكتوم'
                      : voiceDetail
                        ? ` • ${voiceDetail}`
                        : voiceStatus === 'connected'
                          ? ' • متصل صوتياً 🟢'
                          : voiceStatus === 'local_preview'
                            ? ' • معاينة محلية'
                            : ' • بانتظار صوت الشريك...'
                    : ''}
              </p>
              {audioBlocked && voiceActive && (
                <button
                  type="button"
                  onClick={handleUnlockAudio}
                  className="mt-0.5 text-[10px] font-bold text-[#A2185B] dark:text-[#F279B2] underline"
                >
                  اضغط لتشغيل صوت الشريك 🔊
                </button>
              )}
            </div>
          </div>

          <span className="px-2 py-0.5 rounded-lg bg-[#FAF7F9] dark:bg-[#0F1423] text-[11px] font-bold inline-flex items-center gap-1 shrink-0">
            <Trophy className="w-3 h-3 text-[#D4A373]" />
            <span>{scoreFor(bottomSeat)}</span>
          </span>
        </div>

        {/* 5. COMPACT DICE CUP & 3-DICE CONTROL BAR */}
        <div className="shrink-0 bg-white dark:bg-[#181F33] rounded-2xl px-3 py-2 shadow-sm border border-[#E8DCE3] dark:border-[#232D47] space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] text-[#5C6B73] dark:text-[#96A2BC] truncate flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-[#A2185B] dark:text-[#F279B2] shrink-0" />
              <span className="truncate">{game.lastEvent}</span>
            </p>
            {game.hasRolled && game.rollHadSix && (
              <span className="px-2 py-0.5 rounded-full bg-[#A2185B]/15 text-[#A2185B] dark:text-[#F279B2] text-[10px] font-bold shrink-0">
                رمية إضافية ✨
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onPointerDown={handleCupPointerDown}
              onPointerUp={handleCupPointerUp}
              onPointerLeave={handleCupPointerUp}
              onPointerCancel={handleCupPointerUp}
              disabled={cupState === 'tipping' || game.hasRolled || !isMyTurn}
              className={`shrink-0 flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-xl border-2 transition select-none touch-none ${
                cupState === 'shaking'
                  ? 'bg-[#A2185B] border-[#F279B2] text-white scale-[0.98] shadow-md'
                  : !game.hasRolled && isMyTurn
                    ? 'bg-gradient-to-l from-[#A2185B] to-[#87134B] border-[#A2185B] text-white shadow-sm active:scale-95'
                    : 'bg-[#FAF7F9] dark:bg-[#0F1423] border-[#E8DCE3] dark:border-[#232D47] text-[#6C7A82] dark:text-[#7D8AA6] opacity-60'
              }`}
            >
              <DiceCupIcon cupState={cupState} compact />
              <div className="text-right leading-tight">
                <span className="block text-xs font-bold">
                  {cupState === 'shaking'
                    ? 'هزّ...'
                    : cupState === 'tipping'
                      ? 'رمي!'
                      : 'كأس النرد'}
                </span>
                <span className="text-[9px] opacity-85 block">
                  {!isMyTurn ? 'انتظر' : game.hasRolled ? 'حرّك' : 'اضغط'}
                </span>
              </div>
            </button>

            <div className="flex-1 flex items-center justify-end gap-1.5">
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
                <span className="text-[11px] text-[#6C7A82] dark:text-[#7D8AA6]">
                  3 أحجار داخل الكأس
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* In-Game Settings & Avatar Customizer Modal */}
      <SixGameSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        avatar={myAvatar}
        onChangeAvatar={handleChangeMyAvatar}
        inMatch
        onRestartMatch={() => enterOrStartMatch(game.mode, game.variant, true)}
        onLeaveToLobby={() => {
          setSettingsOpen(false);
          setExitConfirmOpen(true);
        }}
      />
    </div>
  );
}
