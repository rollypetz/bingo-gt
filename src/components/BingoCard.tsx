import { Star } from 'lucide-react';
import {
  BINGO_LETTERS,
  BingoCardData,
  WinPattern,
  WinResult,
  getRemainingToWin,
} from '../utils/bingoEngine';

interface BingoCardProps {
  card: BingoCardData;
  calledSet: Set<number>;
  lastCalled: number | null;
  pattern: WinPattern;
  customPatternCoords?: string[];
  winResult: WinResult | null;
  shakingCellKey: string | null;
  compact?: boolean;
  onCellClick: (cardId: string, row: number, col: number) => void;
}

export function BingoCard({
  card,
  calledSet,
  lastCalled,
  pattern,
  customPatternCoords = [],
  winResult,
  shakingCellKey,
  compact = false,
  onCellClick,
}: BingoCardProps) {
  const remaining = getRemainingToWin(card, pattern, customPatternCoords);
  const isWinningCard = winResult?.cardId === card.id;

  return (
    <section
      aria-label={`Bingo Card ${card.cardNumber}`}
      className={`bg-[#FDFCF8] text-zinc-900 rounded-2xl border transition-shadow duration-200 ${
        isWinningCard
          ? 'border-[#D97706] ring-2 ring-[#F59E0B] shadow-xl'
          : 'border-black/15 shadow-lg'
      } ${compact ? 'p-3.5 sm:p-4' : 'p-4 sm:p-5'}`}
    >
      {/* Card Header */}
      <div className="flex items-baseline justify-between gap-4 mb-3">
        <div className="flex items-baseline gap-2 text-xs text-zinc-500">
          <span className="font-semibold text-zinc-900">
            Card {String(card.cardNumber).padStart(2, '0')}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {isWinningCard
              ? `${winResult.patternLabel}`
              : remaining === 0
              ? 'Bingo Ready'
              : `${remaining} to go`}
          </span>
        </div>
        {isWinningCard && (
          <span className="text-xs font-bold text-[#B45309] tracking-wide whitespace-nowrap shrink-0">
            Winner
          </span>
        )}
      </div>

      {/* B I N G O Column Headers */}
      <div className="grid grid-cols-5 gap-1.5 mb-1.5" role="row">
        {BINGO_LETTERS.map((letter) => (
          <div
            key={letter}
            className="h-9 rounded-lg bg-[#0F5132] text-[#FDFCF8] font-display font-bold text-lg flex items-center justify-center select-none"
          >
            {letter}
          </div>
        ))}
      </div>

      {/* 5x5 Number Grid */}
      <div className="grid grid-cols-5 gap-1.5" role="grid">
        {card.grid.map((rowCells) =>
          rowCells.map((cell) => {
            const coordKey = `${cell.row}-${cell.col}`;
            const fullKey = `${card.id}:${coordKey}`;
            const isWinningCell = winResult?.winningCoords.has(coordKey) ?? false;
            const isShaking = shakingCellKey === fullKey;
            const isJustCalled =
              cell.value !== null && cell.value === lastCalled && !cell.marked;
            const isCalled = cell.value !== null && calledSet.has(cell.value);

            return (
              <button
                key={coordKey}
                type="button"
                disabled={cell.isFree}
                onClick={() => onCellClick(card.id, cell.row, cell.col)}
                aria-label={
                  cell.isFree
                    ? 'Free space, marked'
                    : `${cell.letter} ${cell.value}${cell.marked ? ', daubed' : ''}`
                }
                aria-pressed={cell.marked}
                className={`relative aspect-square min-h-[44px] w-full rounded-lg border flex items-center justify-center select-none transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5132] ${
                  isShaking ? 'animate-cell-shake' : ''
                } ${
                  isWinningCell
                    ? 'bg-amber-50 border-[#D97706] text-zinc-900'
                    : cell.isFree
                    ? 'bg-emerald-50/70 border-emerald-800/20 text-[#0F5132] cursor-default'
                    : isJustCalled
                    ? 'bg-amber-50/90 border-amber-500 text-zinc-900 hover:bg-amber-100/80 cursor-pointer'
                    : 'bg-white border-zinc-200 text-zinc-900 hover:bg-zinc-50 cursor-pointer'
                }`}
              >
                {cell.isFree ? (
                  <div className="flex flex-col items-center justify-center">
                    <Star
                      className="w-4 h-4 fill-[#0F5132] text-[#0F5132] mb-0.5"
                      aria-hidden="true"
                    />
                    <span className="text-[10px] font-bold tracking-wider uppercase text-[#0F5132]">
                      Free
                    </span>
                  </div>
                ) : (
                  <span
                    className={`font-mono font-bold tabular-nums relative z-10 ${
                      compact ? 'text-base sm:text-lg' : 'text-lg sm:text-xl'
                    } ${cell.marked ? 'text-white' : isCalled ? 'text-zinc-900' : 'text-zinc-800'}`}
                  >
                    {cell.value}
                  </span>
                )}

                {/* Tactile Dauber Stamp */}
                {cell.marked && !cell.isFree && (
                  <span
                    aria-hidden="true"
                    className={`absolute inset-1.5 rounded-full pointer-events-none animate-daub-pop ${
                      isWinningCell
                        ? 'bg-[#B45309]/92 ring-2 ring-[#F59E0B]/60'
                        : 'bg-[#B91C1C]/92'
                    }`}
                  />
                )}
              </button>
            );
          })
        )}
      </div>
    </section>
  );
}
