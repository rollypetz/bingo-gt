export type BingoLetter = 'B' | 'I' | 'N' | 'G' | 'O';

export type WinPattern = 'line' | 'four_corners' | 'blackout' | 'custom';

export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type AutoSpeed = 'slow' | 'normal' | 'fast';

export interface BingoCell {
  row: number;
  col: number;
  letter: BingoLetter;
  value: number | null;
  isFree: boolean;
  marked: boolean;
}

export interface BingoCardData {
  id: string;
  cardNumber: number;
  grid: BingoCell[][]; // 5 rows x 5 cols
}

export interface WinResult {
  cardId: string;
  cardNumber: number;
  patternLabel: string;
  winningCoords: Set<string>; // "row-col"
}

export const BINGO_LETTERS: BingoLetter[] = ['B', 'I', 'N', 'G', 'O'];

export const COLUMN_RANGES: Record<BingoLetter, [number, number]> = {
  B: [1, 15],
  I: [16, 30],
  N: [31, 45],
  G: [46, 60],
  O: [61, 75],
};

export const AUTO_SPEED_MS: Record<AutoSpeed, number> = {
  slow: 4000,
  normal: 2500,
  fast: 1200,
};

export const FOUR_CORNERS_COORDS = ['0-0', '0-4', '4-0', '4-4'];

export const X_PATTERN_COORDS = [
  '0-0',
  '1-1',
  '2-2',
  '3-3',
  '4-4',
  '0-4',
  '1-3',
  '3-1',
  '4-0',
];

export const FRAME_PATTERN_COORDS = [
  '0-0', '0-1', '0-2', '0-3', '0-4',
  '1-0', '1-4',
  '2-0', '2-4',
  '3-0', '3-4',
  '4-0', '4-1', '4-2', '4-3', '4-4',
];

export const BLACKOUT_COORDS: string[] = Array.from({ length: 25 }, (_, i) => {
  const r = Math.floor(i / 5);
  const c = i % 5;
  return `${r}-${c}`;
});

export function sanitizePatternCoords(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const valid = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && /^[0-4]-[0-4]$/.test(item)) {
      valid.add(item);
    }
    if (valid.size >= 25) break;
  }
  return Array.from(valid).sort();
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function getLetterForNumber(num: number): BingoLetter {
  if (num <= 15) return 'B';
  if (num <= 30) return 'I';
  if (num <= 45) return 'N';
  if (num <= 60) return 'G';
  return 'O';
}

export function getPatternDisplayName(pattern: WinPattern): string {
  switch (pattern) {
    case 'line':
      return 'Standard Line';
    case 'four_corners':
      return 'Four Corners';
    case 'blackout':
      return 'Blackout';
    case 'custom':
      return 'Custom Pattern';
  }
}

export function createShuffledBallPool(): number[] {
  const pool: number[] = [];
  for (let n = 1; n <= 75; n++) {
    pool.push(n);
  }
  return shuffleArray(pool);
}

export function generateBingoCard(cardNumber: number): BingoCardData {
  const columns: number[][] = BINGO_LETTERS.map((letter) => {
    const [min, max] = COLUMN_RANGES[letter];
    const nums: number[] = [];
    for (let n = min; n <= max; n++) {
      nums.push(n);
    }
    return shuffleArray(nums).slice(0, 5);
  });

  const grid: BingoCell[][] = [];
  for (let row = 0; row < 5; row++) {
    const rowCells: BingoCell[] = [];
    for (let col = 0; col < 5; col++) {
      const isFree = row === 2 && col === 2;
      rowCells.push({
        row,
        col,
        letter: BINGO_LETTERS[col],
        value: isFree ? null : columns[col][row],
        isFree,
        marked: isFree,
      });
    }
    grid.push(rowCells);
  }

  return {
    id: `card-${cardNumber}-${Math.random().toString(36).slice(2, 7)}`,
    cardNumber,
    grid,
  };
}

function isCellValidlyMarked(cell: BingoCell, calledSet: Set<number>): boolean {
  if (!cell.marked) return false;
  if (cell.isFree) return true;
  return cell.value !== null && calledSet.has(cell.value);
}

export function checkCardWin(
  card: BingoCardData,
  pattern: WinPattern,
  calledSet: Set<number>,
  customPatternCoords: string[] = []
): WinResult | null {
  const { grid } = card;

  if (pattern === 'custom') {
    if (customPatternCoords.length === 0) return null;
    for (const coord of customPatternCoords) {
      const [rStr, cStr] = coord.split('-');
      const r = Number(rStr);
      const c = Number(cStr);
      const cell = grid[r]?.[c];
      if (!cell || !isCellValidlyMarked(cell, calledSet)) {
        return null;
      }
    }
    return {
      cardId: card.id,
      cardNumber: card.cardNumber,
      patternLabel: `Custom Pattern (${customPatternCoords.length} squares)`,
      winningCoords: new Set(customPatternCoords),
    };
  }

  if (pattern === 'line') {
    // Check rows
    for (let r = 0; r < 5; r++) {
      if (grid[r].every((cell) => isCellValidlyMarked(cell, calledSet))) {
        return {
          cardId: card.id,
          cardNumber: card.cardNumber,
          patternLabel: `Row ${r + 1}`,
          winningCoords: new Set(grid[r].map((c) => `${c.row}-${c.col}`)),
        };
      }
    }

    // Check columns
    for (let c = 0; c < 5; c++) {
      const colCells = [grid[0][c], grid[1][c], grid[2][c], grid[3][c], grid[4][c]];
      if (colCells.every((cell) => isCellValidlyMarked(cell, calledSet))) {
        return {
          cardId: card.id,
          cardNumber: card.cardNumber,
          patternLabel: `Column ${BINGO_LETTERS[c]}`,
          winningCoords: new Set(colCells.map((cell) => `${cell.row}-${cell.col}`)),
        };
      }
    }

    // Main diagonal
    const diag1 = [grid[0][0], grid[1][1], grid[2][2], grid[3][3], grid[4][4]];
    if (diag1.every((cell) => isCellValidlyMarked(cell, calledSet))) {
      return {
        cardId: card.id,
        cardNumber: card.cardNumber,
        patternLabel: 'Diagonal',
        winningCoords: new Set(diag1.map((cell) => `${cell.row}-${cell.col}`)),
      };
    }

    // Anti-diagonal
    const diag2 = [grid[0][4], grid[1][3], grid[2][2], grid[3][1], grid[4][0]];
    if (diag2.every((cell) => isCellValidlyMarked(cell, calledSet))) {
      return {
        cardId: card.id,
        cardNumber: card.cardNumber,
        patternLabel: 'Diagonal',
        winningCoords: new Set(diag2.map((cell) => `${cell.row}-${cell.col}`)),
      };
    }

    return null;
  }

  if (pattern === 'four_corners') {
    const corners = [grid[0][0], grid[0][4], grid[4][0], grid[4][4]];
    if (corners.every((cell) => isCellValidlyMarked(cell, calledSet))) {
      return {
        cardId: card.id,
        cardNumber: card.cardNumber,
        patternLabel: 'Four Corners',
        winningCoords: new Set(corners.map((cell) => `${cell.row}-${cell.col}`)),
      };
    }
    return null;
  }

  // Blackout
  const allCells = grid.flat();
  if (allCells.every((cell) => isCellValidlyMarked(cell, calledSet))) {
    return {
      cardId: card.id,
      cardNumber: card.cardNumber,
      patternLabel: 'Full Blackout',
      winningCoords: new Set(allCells.map((cell) => `${cell.row}-${cell.col}`)),
    };
  }

  return null;
}

export function getRemainingToWin(
  card: BingoCardData,
  pattern: WinPattern,
  customPatternCoords: string[] = []
): number {
  const { grid } = card;

  if (pattern === 'custom') {
    if (customPatternCoords.length === 0) return 25;
    let remaining = 0;
    for (const coord of customPatternCoords) {
      const [rStr, cStr] = coord.split('-');
      const r = Number(rStr);
      const c = Number(cStr);
      if (!grid[r]?.[c]?.marked) {
        remaining++;
      }
    }
    return remaining;
  }

  if (pattern === 'line') {
    let minNeeded = 5;
    for (let r = 0; r < 5; r++) {
      const needed = grid[r].filter((c) => !c.marked).length;
      minNeeded = Math.min(minNeeded, needed);
    }
    for (let c = 0; c < 5; c++) {
      let needed = 0;
      for (let r = 0; r < 5; r++) {
        if (!grid[r][c].marked) needed++;
      }
      minNeeded = Math.min(minNeeded, needed);
    }
    let d1 = 0;
    let d2 = 0;
    for (let i = 0; i < 5; i++) {
      if (!grid[i][i].marked) d1++;
      if (!grid[i][4 - i].marked) d2++;
    }
    return Math.min(minNeeded, d1, d2);
  }

  if (pattern === 'four_corners') {
    const corners = [grid[0][0], grid[0][4], grid[4][0], grid[4][4]];
    return corners.filter((c) => !c.marked).length;
  }

  return grid.flat().filter((c) => !c.marked).length;
}

export function formatElapsedSeconds(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
