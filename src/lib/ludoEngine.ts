/**
 * Six (سيس) Game Engine for Rafeek (2-Player Couple Edition)
 * Classic 15x15 Ludo board geometry with 3-Dice Cup ("سيس") rules:
 * - Each turn shakes a Dice Cup containing 3 dice (e.g. [4, 1, 6]).
 * - Player uses each of the 3 dice one by one in any order they choose.
 * - A 6 brings a piece out from home base OR moves an active piece 6 steps.
 * - If at least one of the 3 rolled dice is a 6 (سيس) — or player captures / reaches home —
 *   the player gets another roll after finishing their 3 dice!
 * - If none of the 3 dice is a 6 (and no capture/home), turn passes after using the dice.
 */

export type LudoPlayer = 0 | 1; // 0 = Partner 1 (Berry, bottom-right), 1 = Partner 2 (Sky Blue, top-left)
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
  /** 3 dice values from the Dice Cup (e.g. [4, 1, 6]) */
  diceValues: number[];
  /** Which of the 3 dice have been used in this turn */
  usedDice: boolean[];
  /** Currently selected unused die index (0..2) */
  selectedDieIndex: number | null;
  /** Whether the current 3-dice roll contained at least one 6 (سيس) */
  rollHadSix: boolean;
  /** Whether player earned a bonus roll this turn (had 6, captured, or reached home) */
  earnedBonusRoll: boolean;
  /** Legacy compatibility field (currently selected die value) */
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
  0: 26, // Bottom-Right Berry
  1: 0,  // Top-Left Sky Blue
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
    rollHadSix: false,
    earnedBonusRoll: false,
    diceValue: null,
    hasRolled: false,
    consecutiveSixes: 0,
    winner: null,
    lastEvent: 'ضع يدك على كأس النرد وهزّه لبدء لعبة سيس! 🎲',
  };
}

/** Normalize remote Supabase match state (backwards-compatible with older 1-die saves) */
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

  return {
    ...base,
    ...raw,
    mode: fallbackMode,
    diceValues,
    usedDice,
    selectedDieIndex,
    rollHadSix: Boolean(raw.rollHadSix ?? diceValues.includes(6)),
    earnedBonusRoll: Boolean(raw.earnedBonusRoll ?? raw.rollHadSix ?? diceValues.includes(6)),
    diceValue: selectedDieIndex !== null ? diceValues[selectedDieIndex] : raw.diceValue ?? null,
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

export function canTokenMove(token: LudoToken, dice: number): boolean {
  if (token.progress === 56) return false;
  if (token.progress === -1) return dice === 6;
  return token.progress + dice <= 56;
}

export function getMovableTokenIdsForDie(
  tokens: LudoToken[],
  player: LudoPlayer,
  dice: number
): number[] {
  return tokens
    .filter((t) => t.player === player && canTokenMove(t, dice))
    .map((t) => t.id);
}

/** Find the best unused die index that has at least one legal move (prefers 6 first so base pieces can exit!) */
export function findNextPlayableDieIndex(
  tokens: LudoToken[],
  player: LudoPlayer,
  diceValues: number[],
  usedDice: boolean[]
): number | null {
  const playable: number[] = [];
  for (let i = 0; i < diceValues.length; i++) {
    if (usedDice[i]) continue;
    if (getMovableTokenIdsForDie(tokens, player, diceValues[i]).length > 0) {
      playable.push(i);
    }
  }
  if (playable.length === 0) return null;
  // Prefer a 6 first so player can exit base and immediately unlock moves for the other 2 dice!
  const sixIdx = playable.find((i) => diceValues[i] === 6);
  return sixIdx !== undefined ? sixIdx : playable[0];
}

export function getMovableTokenIds(state: LudoGameState): number[] {
  if (
    !state.hasRolled ||
    state.selectedDieIndex === null ||
    state.winner !== null
  ) {
    return [];
  }
  const dice = state.diceValues[state.selectedDieIndex];
  if (dice === undefined || state.usedDice[state.selectedDieIndex]) return [];
  return getMovableTokenIdsForDie(state.tokens, state.currentTurn, dice);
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
  if (getMovableTokenIdsForDie(state.tokens, state.currentTurn, dice).length === 0) {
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
    usedDice
  );
  const diceSummary = rolledValues.join(' • ');

  if (firstPlayable === null) {
    // No legal moves with any of the 3 dice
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
        rollHadSix,
        earnedBonusRoll: rollHadSix,
        diceValue: null,
        hasRolled: false,
        currentTurn: nextTurn,
        lastEvent: rollHadSix
          ? `${playerNames[state.currentTurn]} رمى (${diceSummary}) — ظهر 6 (سيس) لكن لا حركة متاحة، ارمِ مجدداً 🎲`
          : `${playerNames[state.currentTurn]} رمى (${diceSummary}) — لا توجد حركة متاحة، انتقل الدور لـ ${playerNames[nextTurn]}`,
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
  reachedHome: boolean;
  bonusRoll: boolean;
  turnEnded: boolean;
} {
  if (!state.hasRolled || state.selectedDieIndex === null || state.winner !== null) {
    return {
      nextState: state,
      captured: false,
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
      reachedHome: false,
      bonusRoll: false,
      turnEnded: false,
    };
  }

  const player = state.currentTurn;
  const target = state.tokens.find((t) => t.player === player && t.id === tokenId);
  if (!target || !canTokenMove(target, dice)) {
    return {
      nextState: state,
      captured: false,
      reachedHome: false,
      bonusRoll: false,
      turnEnded: false,
    };
  }

  const nextProgress = target.progress === -1 ? 0 : target.progress + dice;
  const newGlobalIdx = getGlobalTrackIndex(player, nextProgress);

  let captured = false;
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
        captured = true;
        return { ...t, progress: -1 };
      }
    }
    return t;
  });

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
        diceValue: null,
        hasRolled: false,
        winner: player,
        lastEvent: `🏆 مبروك! فاز ${playerNames[player]} في لعبة سيس!`,
      },
      captured,
      reachedHome,
      bonusRoll: false,
      turnEnded: true,
    };
  }

  // Check if any remaining unused dice can still be played in this same roll
  const nextPlayable = findNextPlayableDieIndex(
    updatedTokens,
    player,
    state.diceValues,
    nextUsedDice
  );

  if (nextPlayable !== null) {
    const remainingCount = nextUsedDice.filter((u) => !u).length;
    let eventMsg = `أحسنت! تبقّى ${remainingCount} نرد — اختر القطعة لتحريك ${state.diceValues[nextPlayable]}`;
    if (captured) eventMsg = `💥 اقتناص رائع! تبقّى ${remainingCount} نرد في دورك`;
    else if (reachedHome) eventMsg = `🌟 وصلت قطعة للبيت! تبقّى ${remainingCount} نرد في دورك`;

    return {
      nextState: {
        ...state,
        tokens: updatedTokens,
        usedDice: nextUsedDice,
        selectedDieIndex: nextPlayable,
        diceValue: state.diceValues[nextPlayable],
        earnedBonusRoll: nextEarnedBonus,
        hasRolled: true,
        lastEvent: eventMsg,
      },
      captured,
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
    lastEvent = `💥 اقتناص رائع من ${playerNames[player]}! هزّ الكأس لرمية إضافية 🎲`;
  } else if (reachedHome) {
    lastEvent = `🌟 وصلت قطعة ${playerNames[player]} للبيت! هزّ الكأس مجدداً 🎲`;
  } else if (state.rollHadSix) {
    lastEvent = `✨ لأن الرمية فيها 6 (سيس) — دورك مجدداً يا ${playerNames[player]} 🎲`;
  }

  return {
    nextState: {
      ...state,
      tokens: updatedTokens,
      usedDice: [true, true, true],
      selectedDieIndex: null,
      diceValue: null,
      hasRolled: false,
      currentTurn: nextTurn,
      rollHadSix: false,
      earnedBonusRoll: false,
      lastEvent,
    },
    captured,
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
  let bestId = movable[0];
  let bestScore = -Infinity;

  for (const id of movable) {
    const token = state.tokens.find((t) => t.player === 1 && t.id === id)!;
    const nextProg = token.progress === -1 ? 0 : token.progress + dice;
    let score = nextProg;

    if (nextProg === 56) score += 200;
    if (token.progress === -1 && dice === 6) score += 140;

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
