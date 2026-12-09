/**
 * Six (سيس) Game Engine for Rafeek (2-Player Couple Edition)
 * Authentic 3-Dice Cup ("سيس") rules:
 * 1. Each turn shakes a Dice Cup containing 3 dice (e.g. [4, 1, 6]).
 * 2. Entering the board from base requires rolling a 1 (progress -1 -> 0).
 * 3. Outer track (progress 0..50) moves normally by rolled die (cannot overshoot 50).
 * 4. Entering & finishing the Home Stretch (last 6 steps) must follow exact sequence:
 *    50 -> 51 (needs 1), 51 -> 52 (needs 2), 52 -> 53 (needs 3),
 *    53 -> 54 (needs 4), 54 -> 55 (needs 5), 55 -> 56 Finish/Exit (needs 6).
 * 5. Capture (Kill) rules:
 *    - Cannot capture an opponent if the attacking player has only 1 active piece on the board.
 *    - A piece that performs a capture is LOCKED for the rest of the same 3-dice roll.
 * 6. Bonus roll: If any of the 3 rolled dice is a 6 (سيس) — or on capture / reaching finish —
 *    the same player rolls the cup again after finishing the roll; otherwise turn passes.
 */

export type LudoPlayer = 0 | 1; // 0 = Partner 1 (Berry, bottom-right), 1 = Partner 2 (Sky Blue, top-left)
export type LudoMode = 'pass_and_play' | 'vs_ai' | 'online';
export type LudoVariant = 'quick' | 'classic'; // quick = 2 tokens, classic = 4 tokens

export type AvatarShape = 'circle' | 'rounded' | 'hex' | 'shield';
export type AvatarColorId = 'berry' | 'sky' | 'gold' | 'emerald' | 'purple' | 'amber';

export interface PlayerAvatarConfig {
  emoji: string;
  shape: AvatarShape;
  color: AvatarColorId;
}

export const DEFAULT_AVATARS: [PlayerAvatarConfig, PlayerAvatarConfig] = [
  { emoji: '🤴', shape: 'circle', color: 'berry' },
  { emoji: '👸', shape: 'circle', color: 'sky' },
];

export interface LudoToken {
  id: number; // 0..3
  player: LudoPlayer;
  /**
   * Progress along player's own path:
   * -1 = in Home Base (needs 1 to enter at 0)
   * 0..50 = on the 52-cell main track (50 is the gate before Home Stretch)
   * 51..55 = on player's 5-cell colored home stretch (needs exact 1->2->3->4->5)
   * 56 = Finished / Exited (needs exact 6 from 55)
   */
  progress: number;
}

export interface LudoGameState {
  mode: LudoMode;
  variant: LudoVariant;
  tokens: LudoToken[];
  currentTurn: LudoPlayer;
  /** 3 dice values from the Dice Cup (e.g. [4, 1, 6]) */
  diceValues: number[];
  /** Which of the 3 dice have been used in this turn */
  usedDice: boolean[];
  /** Currently selected unused die index (0..2) */
  selectedDieIndex: number | null;
  /** Token IDs of currentTurn that captured a piece during this roll and cannot move again this roll */
  lockedTokenIdsThisRoll: number[];
  /** Whether the current 3-dice roll contained at least one 6 (سيس) */
  rollHadSix: boolean;
  /** Whether player earned a bonus roll this turn (had 6, captured, or finished a piece) */
  earnedBonusRoll: boolean;
  /** Legacy compatibility field (currently selected die value) */
  diceValue: number | null;
  hasRolled: boolean;
  consecutiveSixes: number;
  winner: LudoPlayer | null;
  lastEvent: string;
  /** Synced player avatars (seat 0 & seat 1) */
  avatars?: [PlayerAvatarConfig, PlayerAvatarConfig];
  /** Monotonic timestamp/version for reliable real-time sync ordering */
  syncVersion?: number;
  /** 6-character invite code for joining this online room via WhatsApp */
  roomCode?: string | null;
  /** User ID of the spouse who created the room invite */
  roomHostId?: string | null;
}

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(length = 6): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
  }
  return code;
}

/**
 * 52-cell clockwise outer loop on a 15x15 grid (row, col from 0..14).
 * Index 0 is Player 1's start (top-left arm, row 6, col 1).
 * Index 26 is Player 0's start (bottom-right arm, row 8, col 13).
 */
export const MAIN_TRACK_COORDS: [number, number][] = [
  // Top-left arm moving right (0..4)
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  // Top arm moving up (5..10)
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  // Top middle turn (11..12)
  [0, 7], [0, 8],
  // Top arm moving down (13..17)
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  // Right arm moving right (18..23)
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  // Right middle turn (24..25)
  [7, 14], [8, 14],
  // Right arm moving left (26..30) — Player 0 starts at 26!
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  // Bottom arm moving down (31..36)
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  // Bottom middle turn (37..38)
  [14, 7], [14, 6],
  // Bottom arm moving up (39..43)
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  // Left arm moving left (44..49)
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  // Left middle turn (50..51)
  [7, 0], [6, 0],
];

/** Starting index on MAIN_TRACK_COORDS for each player */
export const PLAYER_START_INDEX: Record<LudoPlayer, number> = {
  0: 26, // Bottom-Right Berry
  1: 0,  // Top-Left Sky Blue
};

/** Safe star indices on MAIN_TRACK_COORDS (start squares + 8 steps ahead of each start) */
export const SAFE_TRACK_INDICES = new Set<number>([0, 8, 13, 21, 26, 34, 39, 47]);

/** Colored home stretch cells (progress 51..55, requiring exact 1..5 then 6 to exit at 56) */
export const HOME_STRETCH_COORDS: Record<LudoPlayer, [number, number][]> = {
  0: [
    [7, 13], // progress 51 (entered with 1)
    [7, 12], // progress 52 (moved with 2)
    [7, 11], // progress 53 (moved with 3)
    [7, 10], // progress 54 (moved with 4)
    [7, 9],  // progress 55 (moved with 5; needs 6 to exit!)
  ],
  1: [
    [7, 1], // progress 51 (entered with 1)
    [7, 2], // progress 52 (moved with 2)
    [7, 3], // progress 53 (moved with 3)
    [7, 4], // progress 54 (moved with 4)
    [7, 5], // progress 55 (moved with 5; needs 6 to exit!)
  ],
};

/** Base slot coordinates inside each player's 6x6 home yard */
export const BASE_SLOT_COORDS: Record<LudoPlayer, [number, number][]> = {
  0: [
    [10, 10],
    [10, 12],
    [12, 10],
    [12, 12],
  ],
  1: [
    [1, 1],
    [1, 3],
    [3, 1],
    [3, 3],
  ],
};

/** Center finish slot coordinates */
export const FINISH_COORDS: Record<LudoPlayer, [number, number]> = {
  0: [7, 8],
  1: [7, 6],
};

export function createInitialLudoState(
  mode: LudoMode = 'pass_and_play',
  variant: LudoVariant = 'classic'
): LudoGameState {
  const count = variant === 'quick' ? 2 : 4;
  const tokens: LudoToken[] = [];
  for (const player of [0, 1] as LudoPlayer[]) {
    for (let i = 0; i < count; i++) {
      tokens.push({
        id: i,
        player,
        progress: variant === 'quick' && i === 0 ? 0 : -1,
      });
    }
  }

  return {
    mode,
    variant,
    tokens,
    currentTurn: 0,
    diceValues: [],
    usedDice: [],
    selectedDieIndex: null,
    lockedTokenIdsThisRoll: [],
    rollHadSix: false,
    earnedBonusRoll: false,
    diceValue: null,
    hasRolled: false,
    consecutiveSixes: 0,
    winner: null,
    lastEvent: 'هزّ كأس النرد لبدء سيس! الدخول بـ 6 والنهاية بالتسلسل 1←6 🎲',
  };
}

/** Normalize remote Supabase match state (backwards-compatible) */
export function normalizeGameState(raw: Partial<LudoGameState>, fallbackMode: LudoMode): LudoGameState {
  const base = createInitialLudoState(fallbackMode, raw.variant ?? 'classic');
  const diceValues = Array.isArray(raw.diceValues)
    ? raw.diceValues
    : typeof raw.diceValue === 'number'
      ? [raw.diceValue]
      : [];
  const usedDice =
    Array.isArray(raw.usedDice) && raw.usedDice.length === diceValues.length
      ? raw.usedDice
      : diceValues.map(() => false);
  const selectedDieIndex =
    typeof raw.selectedDieIndex === 'number' &&
    raw.selectedDieIndex >= 0 &&
    raw.selectedDieIndex < diceValues.length &&
    !usedDice[raw.selectedDieIndex]
      ? raw.selectedDieIndex
      : null;

  const lockedTokenIdsThisRoll = Array.isArray(raw.lockedTokenIdsThisRoll)
    ? raw.lockedTokenIdsThisRoll
    : [];
  const tokens = Array.isArray(raw.tokens) && raw.tokens.length > 0 ? raw.tokens : base.tokens;
  const currentTurn: LudoPlayer = raw.currentTurn === 1 ? 1 : 0;
  let hasRolled = Boolean(raw.hasRolled);

  // Self-healing anti-lock safeguard: if hasRolled is true, guarantee selectedDieIndex points to a playable die
  let validSelectedIdx = selectedDieIndex;
  if (hasRolled && raw.winner === null) {
    const currentDiePlayable =
      validSelectedIdx !== null &&
      !usedDice[validSelectedIdx] &&
      getMovableTokenIdsForDie(tokens, currentTurn, diceValues[validSelectedIdx], lockedTokenIdsThisRoll)
        .length > 0;
    if (!currentDiePlayable) {
      validSelectedIdx = findNextPlayableDieIndex(
        tokens,
        currentTurn,
        diceValues,
        usedDice,
        lockedTokenIdsThisRoll
      );
      if (validSelectedIdx === null) {
        // No playable dice left at all — unlock the Dice Cup!
        hasRolled = false;
      }
    }
  }

  return {
    ...base,
    ...raw,
    mode: fallbackMode,
    tokens,
    currentTurn,
    diceValues,
    usedDice,
    selectedDieIndex: validSelectedIdx,
    lockedTokenIdsThisRoll: hasRolled ? lockedTokenIdsThisRoll : [],
    rollHadSix: Boolean(raw.rollHadSix ?? diceValues.includes(6)),
    earnedBonusRoll: Boolean(raw.earnedBonusRoll ?? raw.rollHadSix ?? diceValues.includes(6)),
    diceValue: validSelectedIdx !== null ? diceValues[validSelectedIdx] : null,
    hasRolled,
    syncVersion: typeof raw.syncVersion === 'number' ? raw.syncVersion : 0,
  };
}

export function rollThreeDice(): [number, number, number] {
  return [
    Math.floor(Math.random() * 6) + 1,
    Math.floor(Math.random() * 6) + 1,
    Math.floor(Math.random() * 6) + 1,
  ];
}

export function getGlobalTrackIndex(player: LudoPlayer, progress: number): number | null {
  if (progress < 0 || progress > 50) return null;
  return (PLAYER_START_INDEX[player] + progress) % 52;
}

export function getTokenCoords(token: LudoToken): [number, number] {
  if (token.progress === -1) {
    return BASE_SLOT_COORDS[token.player][token.id];
  }
  if (token.progress >= 0 && token.progress <= 50) {
    const idx = getGlobalTrackIndex(token.player, token.progress)!;
    return MAIN_TRACK_COORDS[idx];
  }
  if (token.progress >= 51 && token.progress <= 55) {
    return HOME_STRETCH_COORDS[token.player][token.progress - 51];
  }
  return FINISH_COORDS[token.player];
}

/**
 * Exact Six (سيس) movement rules:
 * - In Base (-1): can ONLY enter the board with dice === 1 (moves to progress 0).
 * - On outer track (0..49): moves normally by dice, up to 50 (cannot overshoot 50).
 * - At Home Stretch gate & cells (50..55): MUST advance 1 step at a time with exact sequence:
 *   50 -> 51 requires 1
 *   51 -> 52 requires 2
 *   52 -> 53 requires 3
 *   53 -> 54 requires 4
 *   54 -> 55 requires 5
 *   55 -> 56 (Exit/Win) requires 6
 */
export function getRequiredExactDieForHomeStretch(progress: number): number | null {
  if (progress >= 50 && progress <= 55) {
    return progress - 49; // 50->1, 51->2, 52->3, 53->4, 54->5, 55->6
  }
  return null;
}

export function getNextProgressForMove(token: LudoToken, dice: number): number | null {
  if (token.progress === 56) return null;

  // Enter board from base ONLY with 6
  if (token.progress === -1) {
    return dice === 6 ? 0 : null;
  }

  // Last 6 steps (Home Stretch & Exit): exact sequential 1 -> 2 -> 3 -> 4 -> 5 -> 6
  if (token.progress >= 50) {
    const needed = getRequiredExactDieForHomeStretch(token.progress);
    return dice === needed ? token.progress + 1 : null;
  }

  // Outer track (0..49): normal movement up to gate 50
  if (token.progress + dice <= 50) {
    return token.progress + dice;
  }
  return null;
}

export function canTokenMove(
  token: LudoToken,
  dice: number,
  lockedTokenIds: number[] = []
): boolean {
  if (lockedTokenIds.includes(token.id)) return false;
  return getNextProgressForMove(token, dice) !== null;
}

export function getMovableTokenIdsForDie(
  tokens: LudoToken[],
  player: LudoPlayer,
  dice: number,
  lockedTokenIds: number[] = []
): number[] {
  return tokens
    .filter((t) => t.player === player && canTokenMove(t, dice, lockedTokenIds))
    .map((t) => t.id);
}

/**
 * Find the best unused die index that has at least one legal move:
 * - Prefers 1 first when player has pieces in base (so they can enter & unlock moves for the other dice!)
 * - Otherwise picks the first playable unused die.
 */
export function findNextPlayableDieIndex(
  tokens: LudoToken[],
  player: LudoPlayer,
  diceValues: number[],
  usedDice: boolean[],
  lockedTokenIds: number[] = []
): number | null {
  const playable: number[] = [];
  for (let i = 0; i < diceValues.length; i++) {
    if (usedDice[i]) continue;
    if (getMovableTokenIdsForDie(tokens, player, diceValues[i], lockedTokenIds).length > 0) {
      playable.push(i);
    }
  }
  if (playable.length === 0) return null;

  const hasBaseToken = tokens.some((t) => t.player === player && t.progress === -1);
  if (hasBaseToken) {
    const sixIdx = playable.find((i) => diceValues[i] === 6);
    if (sixIdx !== undefined) return sixIdx;
  }
  return playable[0];
}

export function getMovableTokenIds(state: LudoGameState): number[] {
  if (!state.hasRolled || state.selectedDieIndex === null || state.winner !== null) {
    return [];
  }
  const dice = state.diceValues[state.selectedDieIndex];
  if (dice === undefined || state.usedDice[state.selectedDieIndex]) return [];
  return getMovableTokenIdsForDie(
    state.tokens,
    state.currentTurn,
    dice,
    state.lockedTokenIdsThisRoll
  );
}

export function selectDieIndex(state: LudoGameState, index: number): LudoGameState {
  if (
    !state.hasRolled ||
    state.winner !== null ||
    index < 0 ||
    index >= state.diceValues.length ||
    state.usedDice[index]
  ) {
    return state;
  }
  const dice = state.diceValues[index];
  if (
    getMovableTokenIdsForDie(
      state.tokens,
      state.currentTurn,
      dice,
      state.lockedTokenIdsThisRoll
    ).length === 0
  ) {
    return state;
  }
  return {
    ...state,
    selectedDieIndex: index,
    diceValue: dice,
  };
}

export function applyThreeDiceRoll(
  state: LudoGameState,
  rolledValues: [number, number, number],
  playerNames: [string, string]
): { nextState: LudoGameState; skippedTurn: boolean } {
  if (state.winner !== null || state.hasRolled) {
    return { nextState: state, skippedTurn: false };
  }

  const usedDice = [false, false, false];
  const rollHadSix = rolledValues.includes(6);
  const firstPlayable = findNextPlayableDieIndex(
    state.tokens,
    state.currentTurn,
    rolledValues,
    usedDice,
    []
  );
  const diceSummary = rolledValues.join(' • ');

  if (firstPlayable === null) {
    const nextTurn: LudoPlayer = rollHadSix
      ? state.currentTurn
      : state.currentTurn === 0
        ? 1
        : 0;
    return {
      nextState: {
        ...state,
        diceValues: rolledValues,
        usedDice: [true, true, true],
        selectedDieIndex: null,
        lockedTokenIdsThisRoll: [],
        rollHadSix,
        earnedBonusRoll: rollHadSix,
        diceValue: null,
        hasRolled: false,
        currentTurn: nextTurn,
        lastEvent: rollHadSix
          ? `${playerNames[state.currentTurn]} رمى (${diceSummary}) — ظهر 6 (سيس) لكن لا حركة متاحة، ارمِ مجدداً 🎲`
          : `${playerNames[state.currentTurn]} رمى (${diceSummary}) — لا توجد حركة متاحة (الدخول بـ 6)، الدور لـ ${playerNames[nextTurn]}`,
      },
      skippedTurn: true,
    };
  }

  return {
    nextState: {
      ...state,
      diceValues: rolledValues,
      usedDice,
      selectedDieIndex: firstPlayable,
      lockedTokenIdsThisRoll: [],
      rollHadSix,
      earnedBonusRoll: rollHadSix,
      diceValue: rolledValues[firstPlayable],
      hasRolled: true,
      lastEvent: rollHadSix
        ? `✨ ${playerNames[state.currentTurn]} رمى (${diceSummary}) — ظهر 6 (سيس)! حرّك قطعك ولك رمية إضافية`
        : `${playerNames[state.currentTurn]} رمى (${diceSummary}) — اختر النرد وحرّك قطعك`,
    },
    skippedTurn: false,
  };
}

export function applyTokenMove(
  state: LudoGameState,
  tokenId: number,
  playerNames: [string, string]
): {
  nextState: LudoGameState;
  captured: boolean;
  blockedSinglePieceCapture: boolean;
  reachedHome: boolean;
  bonusRoll: boolean;
  turnEnded: boolean;
} {
  if (!state.hasRolled || state.selectedDieIndex === null || state.winner !== null) {
    return {
      nextState: state,
      captured: false,
      blockedSinglePieceCapture: false,
      reachedHome: false,
      bonusRoll: false,
      turnEnded: false,
    };
  }

  const dieIdx = state.selectedDieIndex;
  const dice = state.diceValues[dieIdx];
  if (dice === undefined || state.usedDice[dieIdx]) {
    return {
      nextState: state,
      captured: false,
      blockedSinglePieceCapture: false,
      reachedHome: false,
      bonusRoll: false,
      turnEnded: false,
    };
  }

  const player = state.currentTurn;
  const target = state.tokens.find((t) => t.player === player && t.id === tokenId);
  if (!target || !canTokenMove(target, dice, state.lockedTokenIdsThisRoll)) {
    return {
      nextState: state,
      captured: false,
      blockedSinglePieceCapture: false,
      reachedHome: false,
      bonusRoll: false,
      turnEnded: false,
    };
  }

  const nextProgress = getNextProgressForMove(target, dice);
  if (nextProgress === null) {
    return {
      nextState: state,
      captured: false,
      blockedSinglePieceCapture: false,
      reachedHome: false,
      bonusRoll: false,
      turnEnded: false,
    };
  }

  const newGlobalIdx = getGlobalTrackIndex(player, nextProgress);

  // Count how many pieces the attacking player will have active on the board (0..55)
  const activePiecesCount = state.tokens.filter((t) => {
    if (t.player !== player) return false;
    const prog = t.id === tokenId ? nextProgress : t.progress;
    return prog >= 0 && prog <= 55;
  }).length;
  const canCaptureByPieceCount = activePiecesCount >= 2;

  let captured = false;
  let blockedSinglePieceCapture = false;

  const updatedTokens = state.tokens.map((t) => {
    if (t.player === player && t.id === tokenId) {
      return { ...t, progress: nextProgress };
    }
    if (
      t.player !== player &&
      newGlobalIdx !== null &&
      !SAFE_TRACK_INDICES.has(newGlobalIdx)
    ) {
      const oppIdx = getGlobalTrackIndex(t.player, t.progress);
      if (oppIdx === newGlobalIdx) {
        if (canCaptureByPieceCount) {
          captured = true;
          return { ...t, progress: -1 };
        } else {
          blockedSinglePieceCapture = true;
        }
      }
    }
    return t;
  });

  // Rule: If this piece captured an opponent, lock it for the rest of THIS roll!
  const nextLockedTokens = captured
    ? [...state.lockedTokenIdsThisRoll, tokenId]
    : state.lockedTokenIdsThisRoll;

  const reachedHome = nextProgress === 56;
  const nextUsedDice = state.usedDice.map((u, i) => (i === dieIdx ? true : u));
  const nextEarnedBonus = state.earnedBonusRoll || captured || reachedHome;

  const playerTokens = updatedTokens.filter((t) => t.player === player);
  const won = playerTokens.every((t) => t.progress === 56);

  if (won) {
    return {
      nextState: {
        ...state,
        tokens: updatedTokens,
        usedDice: nextUsedDice,
        selectedDieIndex: null,
        lockedTokenIdsThisRoll: [],
        diceValue: null,
        hasRolled: false,
        winner: player,
        lastEvent: `🏆 مبروك! فاز ${playerNames[player]} في لعبة سيس!`,
      },
      captured,
      blockedSinglePieceCapture,
      reachedHome,
      bonusRoll: false,
      turnEnded: true,
    };
  }

  // Check if any remaining unused dice can still be played (respecting locked capturing piece!)
  const nextPlayable = findNextPlayableDieIndex(
    updatedTokens,
    player,
    state.diceValues,
    nextUsedDice,
    nextLockedTokens
  );

  if (nextPlayable !== null) {
    const remainingCount = nextUsedDice.filter((u) => !u).length;
    let eventMsg = `أحسنت! تبقّى ${remainingCount} نرد — اختر القطعة لتحريك ${state.diceValues[nextPlayable]}`;
    if (captured) {
      eventMsg = `💥 قتلة رائعة! القطعة ${tokenId + 1} مقفلة لبقية الرمية • تبقّى ${remainingCount} نرد`;
    } else if (blockedSinglePieceCapture) {
      eventMsg = `🛡️ لديك قطعة واحدة فقط على اللوحة فلا تتم القتلة • تبقّى ${remainingCount} نرد`;
    } else if (reachedHome) {
      eventMsg = `🌟 أخرجت القطعة بـ 6 إلى الفوز! تبقّى ${remainingCount} نرد`;
    }

    return {
      nextState: {
        ...state,
        tokens: updatedTokens,
        usedDice: nextUsedDice,
        selectedDieIndex: nextPlayable,
        lockedTokenIdsThisRoll: nextLockedTokens,
        diceValue: state.diceValues[nextPlayable],
        earnedBonusRoll: nextEarnedBonus,
        hasRolled: true,
        lastEvent: eventMsg,
      },
      captured,
      blockedSinglePieceCapture,
      reachedHome,
      bonusRoll: false,
      turnEnded: false,
    };
  }

  // All playable dice from this 3-dice cup roll are finished!
  const bonusRoll = nextEarnedBonus;
  const nextTurn: LudoPlayer = bonusRoll ? player : player === 0 ? 1 : 0;

  let lastEvent = `انتهت رمية ${playerNames[player]} — الدور الآن لـ ${playerNames[nextTurn]}`;
  if (captured) {
    lastEvent = `💥 قتلة رائعة من ${playerNames[player]}! هزّ الكأس لرمية إضافية 🎲`;
  } else if (reachedHome) {
    lastEvent = `🌟 أخرج ${playerNames[player]} قطعة بـ 6! هزّ الكأس مجدداً 🎲`;
  } else if (state.rollHadSix) {
    lastEvent = `✨ لأن الرمية فيها 6 (سيس) — دورك مجدداً يا ${playerNames[player]} 🎲`;
  } else if (blockedSinglePieceCapture) {
    lastEvent = `🛡️ قطعة واحدة لا تقتل — الدور الآن لـ ${playerNames[nextTurn]}`;
  }

  return {
    nextState: {
      ...state,
      tokens: updatedTokens,
      usedDice: [true, true, true],
      selectedDieIndex: null,
      lockedTokenIdsThisRoll: [],
      diceValue: null,
      hasRolled: false,
      currentTurn: nextTurn,
      rollHadSix: false,
      earnedBonusRoll: false,
      lastEvent,
    },
    captured,
    blockedSinglePieceCapture,
    reachedHome,
    bonusRoll,
    turnEnded: true,
  };
}

/**
 * Smart AI picker for Player 1 in vs_ai mode across the currently selected die.
 */
export function chooseBestAiMove(state: LudoGameState): number | null {
  const movable = getMovableTokenIds(state);
  if (movable.length === 0 || state.selectedDieIndex === null) return null;
  if (movable.length === 1) return movable[0];

  const dice = state.diceValues[state.selectedDieIndex];
  const aiActiveCount = state.tokens.filter(
    (t) => t.player === 1 && t.progress >= 0 && t.progress <= 55
  ).length;

  let bestId = movable[0];
  let bestScore = -Infinity;

  for (const id of movable) {
    const token = state.tokens.find((t) => t.player === 1 && t.id === id)!;
    const nextProg = getNextProgressForMove(token, dice);
    if (nextProg === null) continue;

    let score = nextProg;

    if (nextProg === 56) score += 260; // Exit & win piece with 6
    if (nextProg >= 51) score += 160;  // Advance sequential 1..5 home stretch
    if (token.progress === -1 && dice === 6) score += 150; // Enter board with 6

    const nextGlobal = getGlobalTrackIndex(1, nextProg);
    if (nextGlobal !== null) {
      if (SAFE_TRACK_INDICES.has(nextGlobal)) score += 60;
      const canCapture =
        aiActiveCount >= 2 &&
        !SAFE_TRACK_INDICES.has(nextGlobal) &&
        state.tokens.some(
          (t) => t.player === 0 && getGlobalTrackIndex(0, t.progress) === nextGlobal
        );
      if (canCapture) score += 300;
    }

    if (score > bestScore) {
      bestScore = score;
      bestId = id;
    }
  }

  return bestId;
}
