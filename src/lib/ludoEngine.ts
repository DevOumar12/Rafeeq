/**
 * Ludo Star Game Engine for Rafeek (2-Player Couple Edition)
 * Classic 15x15 Ludo board geometry with 52-cell outer track,
 * 5-cell home stretch per player, safe star squares, captures,
 * bonus rolls (on 6, capture, or reaching home), and smart AI.
 */

export type LudoPlayer = 0 | 1; // 0 = Partner 1 (Emerald, bottom-right), 1 = Partner 2 (Gold, top-left)
export type LudoMode = 'pass_and_play' | 'vs_ai' | 'online';
export type LudoVariant = 'quick' | 'classic'; // quick = 2 tokens, classic = 4 tokens

export interface LudoToken {
  id: number; // 0..3
  player: LudoPlayer;
  /**
   * Progress along player's own path:
   * -1 = in Home Base
   * 0..50 = on the 52-cell main track (relative to player's start square)
   * 51..55 = on player's 5-cell colored home stretch
   * 56 = Finished (in Center Home)
   */
  progress: number;
}

export interface LudoGameState {
  mode: LudoMode;
  variant: LudoVariant;
  tokens: LudoToken[];
  currentTurn: LudoPlayer;
  diceValue: number | null;
  hasRolled: boolean;
  consecutiveSixes: number;
  winner: LudoPlayer | null;
  lastEvent: string;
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
  0: 26, // Bottom-Right Emerald
  1: 0,  // Top-Left Gold
};

/** Safe star indices on MAIN_TRACK_COORDS (start squares + 8 steps ahead of each start) */
export const SAFE_TRACK_INDICES = new Set<number>([0, 8, 13, 21, 26, 34, 39, 47]);

/** Colored home stretch cells (progress 51..55) */
export const HOME_STRETCH_COORDS: Record<LudoPlayer, [number, number][]> = {
  0: [
    [7, 13],
    [7, 12],
    [7, 11],
    [7, 10],
    [7, 9],
  ],
  1: [
    [7, 1],
    [7, 2],
    [7, 3],
    [7, 4],
    [7, 5],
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
  variant: LudoVariant = 'quick'
): LudoGameState {
  const count = variant === 'quick' ? 2 : 4;
  const tokens: LudoToken[] = [];
  for (const player of [0, 1] as LudoPlayer[]) {
    for (let i = 0; i < count; i++) {
      // In quick mode, start 1 token already on start square for immediate action!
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
    diceValue: null,
    hasRolled: false,
    consecutiveSixes: 0,
    winner: null,
    lastEvent: 'ارمِ النرد لبدء المباراة! 🎲',
  };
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

export function canTokenMove(token: LudoToken, dice: number): boolean {
  if (token.progress === 56) return false;
  if (token.progress === -1) return dice === 6;
  return token.progress + dice <= 56;
}

export function getMovableTokenIds(state: LudoGameState): number[] {
  if (!state.hasRolled || state.diceValue === null || state.winner !== null) return [];
  const dice = state.diceValue;
  return state.tokens
    .filter((t) => t.player === state.currentTurn && canTokenMove(t, dice))
    .map((t) => t.id);
}

export function applyDiceRoll(
  state: LudoGameState,
  rolledValue: number,
  playerNames: [string, string]
): { nextState: LudoGameState; skippedTurn: boolean; tripleSix: boolean } {
  if (state.winner !== null || state.hasRolled) {
    return { nextState: state, skippedTurn: false, tripleSix: false };
  }

  const nextSixes = rolledValue === 6 ? state.consecutiveSixes + 1 : 0;

  // Classic Ludo Star rule: three 6s in a row forfeits the turn
  if (nextSixes >= 3) {
    const nextTurn: LudoPlayer = state.currentTurn === 0 ? 1 : 0;
    return {
      nextState: {
        ...state,
        diceValue: rolledValue,
        hasRolled: false,
        consecutiveSixes: 0,
        currentTurn: nextTurn,
        lastEvent: `ثلاث ستّات متتالية! انتقل الدور إلى ${playerNames[nextTurn]} 🎲`,
      },
      skippedTurn: true,
      tripleSix: true,
    };
  }

  const candidateState: LudoGameState = {
    ...state,
    diceValue: rolledValue,
    hasRolled: true,
    consecutiveSixes: nextSixes,
  };

  const movable = getMovableTokenIds(candidateState);
  if (movable.length === 0) {
    const nextTurn: LudoPlayer = state.currentTurn === 0 ? 1 : 0;
    return {
      nextState: {
        ...candidateState,
        hasRolled: false,
        consecutiveSixes: 0,
        currentTurn: nextTurn,
        lastEvent: `${playerNames[state.currentTurn]} رمى ${rolledValue} — لا توجد حركة متاحة، الدور لـ ${playerNames[nextTurn]}`,
      },
      skippedTurn: true,
      tripleSix: false,
    };
  }

  return {
    nextState: {
      ...candidateState,
      lastEvent: `${playerNames[state.currentTurn]} رمى ${rolledValue}! اختر قطعة للتحريك`,
    },
    skippedTurn: false,
    tripleSix: false,
  };
}

export function applyTokenMove(
  state: LudoGameState,
  tokenId: number,
  playerNames: [string, string]
): {
  nextState: LudoGameState;
  captured: boolean;
  reachedHome: boolean;
  bonusRoll: boolean;
} {
  if (!state.hasRolled || state.diceValue === null || state.winner !== null) {
    return { nextState: state, captured: false, reachedHome: false, bonusRoll: false };
  }

  const dice = state.diceValue;
  const player = state.currentTurn;
  const target = state.tokens.find((t) => t.player === player && t.id === tokenId);
  if (!target || !canTokenMove(target, dice)) {
    return { nextState: state, captured: false, reachedHome: false, bonusRoll: false };
  }

  const nextProgress = target.progress === -1 ? 0 : target.progress + dice;
  const newGlobalIdx = getGlobalTrackIndex(player, nextProgress);

  let captured = false;
  const updatedTokens = state.tokens.map((t) => {
    if (t.player === player && t.id === tokenId) {
      return { ...t, progress: nextProgress };
    }
    // Check capture on opponent token if landing on non-safe track square
    if (
      t.player !== player &&
      newGlobalIdx !== null &&
      !SAFE_TRACK_INDICES.has(newGlobalIdx)
    ) {
      const oppIdx = getGlobalTrackIndex(t.player, t.progress);
      if (oppIdx === newGlobalIdx) {
        captured = true;
        return { ...t, progress: -1 };
      }
    }
    return t;
  });

  const reachedHome = nextProgress === 56;
  const playerTokens = updatedTokens.filter((t) => t.player === player);
  const won = playerTokens.every((t) => t.progress === 56);

  if (won) {
    return {
      nextState: {
        ...state,
        tokens: updatedTokens,
        hasRolled: false,
        winner: player,
        lastEvent: `🏆 مبروك! فاز ${playerNames[player]} بالمباراة!`,
      },
      captured,
      reachedHome,
      bonusRoll: false,
    };
  }

  // Bonus roll on rolling 6, capturing opponent, or getting a token home
  const bonusRoll = dice === 6 || captured || reachedHome;
  const nextTurn: LudoPlayer = bonusRoll ? player : player === 0 ? 1 : 0;

  let lastEvent = `تحركت قطعة ${playerNames[player]} — الدور الآن لـ ${playerNames[nextTurn]}`;
  if (captured) {
    lastEvent = `💥 اقتناص رائع من ${playerNames[player]}! رمية إضافية 🎲`;
  } else if (reachedHome) {
    lastEvent = `🌟 وصلت قطعة ${playerNames[player]} إلى البيت! رمية إضافية 🎲`;
  } else if (dice === 6) {
    lastEvent = `✨ رمية 6 لـ ${playerNames[player]}! رمية إضافية 🎲`;
  }

  return {
    nextState: {
      ...state,
      tokens: updatedTokens,
      hasRolled: false,
      currentTurn: nextTurn,
      consecutiveSixes: bonusRoll ? state.consecutiveSixes : 0,
      lastEvent,
    },
    captured,
    reachedHome,
    bonusRoll,
  };
}

/**
 * Smart AI picker for Player 1 in vs_ai mode:
 * Priority: 1) Capture opponent, 2) Reach Home (56), 3) Leave base on 6,
 * 4) Land on safe star square, 5) Advance furthest token.
 */
export function chooseBestAiMove(state: LudoGameState): number | null {
  const movable = getMovableTokenIds(state);
  if (movable.length === 0 || state.diceValue === null) return null;
  if (movable.length === 1) return movable[0];

  const dice = state.diceValue;
  let bestId = movable[0];
  let bestScore = -Infinity;

  for (const id of movable) {
    const token = state.tokens.find((t) => t.player === 1 && t.id === id)!;
    const nextProg = token.progress === -1 ? 0 : token.progress + dice;
    let score = nextProg;

    if (nextProg === 56) score += 200; // Finish token
    if (token.progress === -1 && dice === 6) score += 120; // Bring out of base

    const nextGlobal = getGlobalTrackIndex(1, nextProg);
    if (nextGlobal !== null) {
      if (SAFE_TRACK_INDICES.has(nextGlobal)) score += 60;
      const canCapture = state.tokens.some(
        (t) =>
          t.player === 0 &&
          !SAFE_TRACK_INDICES.has(nextGlobal) &&
          getGlobalTrackIndex(0, t.progress) === nextGlobal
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
