import { Star } from 'lucide-react';
import {
  BINGO_LETTERS,
  BLACKOUT_COORDS,
  FOUR_CORNERS_COORDS,
  FRAME_PATTERN_COORDS,
  WinPattern,
  X_PATTERN_COORDS,
  getPatternDisplayName,
} from '../utils/bingoEngine';

interface SamplePatternCardProps {
  winPattern: WinPattern;
  customPatternCoords: string[];
  interactive?: boolean;
  size?: 'sm' | 'md';
  onChangePattern?: (pattern: WinPattern, coords: string[]) => void;
}

const SAMPLE_NUMBERS: (number | null)[][] = [
  [4, 18, 33, 51, 64],
  [9, 24, 39, 47, 70],
  [12, 27, null, 55, 68],
  [2, 16, 42, 58, 73],
  [15, 29, 44, 60, 62],
];

const LINE_PREVIEW_COORDS = new Set(['2-0', '2-1', '2-2', '2-3', '2-4']);

function getActiveCoordsSet(
  winPattern: WinPattern,
  customPatternCoords: string[]
): Set<string> {
  if (winPattern === 'four_corners') return new Set(FOUR_CORNERS_COORDS);
  if (winPattern === 'blackout') return new Set(BLACKOUT_COORDS);
  if (winPattern === 'line') return LINE_PREVIEW_COORDS;
  return new Set(customPatternCoords);
}

export function SamplePatternCard({
  winPattern,
  customPatternCoords,
  interactive = false,
  size = 'md',
  onChangePattern,
}: SamplePatternCardProps) {
  const activeSet = getActiveCoordsSet(winPattern, customPatternCoords);

  const handleCellToggle = (coord: string) => {
    if (!interactive || !onChangePattern) return;

    // If currently on a preset, start custom pattern from that preset's visible cells (or empty for line)
    const baseSet =
      winPattern === 'custom'
        ? new Set(customPatternCoords)
        : winPattern === 'four_corners'
        ? new Set(FOUR_CORNERS_COORDS)
        : winPattern === 'blackout'
        ? new Set(BLACKOUT_COORDS)
        : new Set<string>();

    if (baseSet.has(coord)) {
      baseSet.delete(coord);
    } else {
      baseSet.add(coord);
    }

    onChangePattern('custom', Array.from(baseSet).sort());
  };

  const isSmall = size === 'sm';

  return (
    <div className="space-y-3">
      {interactive && onChangePattern && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangePattern('line', [])}
            className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              winPattern === 'line'
                ? 'bg-[#0F5132] text-white'
                : 'bg-zinc-200/80 text-zinc-700 hover:bg-zinc-300/80'
            }`}
          >
            Any Line
          </button>
          <button
            type="button"
            onClick={() => onChangePattern('four_corners', FOUR_CORNERS_COORDS)}
            className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              winPattern === 'four_corners'
                ? 'bg-[#0F5132] text-white'
                : 'bg-zinc-200/80 text-zinc-700 hover:bg-zinc-300/80'
            }`}
          >
            Four Corners
          </button>
          <button
            type="button"
            onClick={() => onChangePattern('custom', X_PATTERN_COORDS)}
            className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              winPattern === 'custom' &&
              customPatternCoords.length === X_PATTERN_COORDS.length &&
              X_PATTERN_COORDS.every((c) => customPatternCoords.includes(c))
                ? 'bg-[#0F5132] text-white'
                : 'bg-zinc-200/80 text-zinc-700 hover:bg-zinc-300/80'
            }`}
          >
            X-Pattern
          </button>
          <button
            type="button"
            onClick={() => onChangePattern('custom', FRAME_PATTERN_COORDS)}
            className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              winPattern === 'custom' &&
              customPatternCoords.length === FRAME_PATTERN_COORDS.length &&
              FRAME_PATTERN_COORDS.every((c) => customPatternCoords.includes(c))
                ? 'bg-[#0F5132] text-white'
                : 'bg-zinc-200/80 text-zinc-700 hover:bg-zinc-300/80'
            }`}
          >
            Frame
          </button>
          <button
            type="button"
            onClick={() => onChangePattern('blackout', BLACKOUT_COORDS)}
            className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              winPattern === 'blackout'
                ? 'bg-[#0F5132] text-white'
                : 'bg-zinc-200/80 text-zinc-700 hover:bg-zinc-300/80'
            }`}
          >
            Blackout
          </button>
          <button
            type="button"
            onClick={() => onChangePattern('custom', [])}
            className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-zinc-100 text-zinc-600 hover:bg-zinc-200 transition-colors whitespace-nowrap cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}

      {/* Sample 5x5 Card */}
      <div
        className={`bg-[#FDFCF8] text-zinc-900 rounded-xl border border-black/15 shadow-sm ${
          isSmall ? 'p-2.5 max-w-[200px]' : 'p-3 max-w-[270px]'
        }`}
      >
        <div className="flex items-baseline justify-between gap-2 mb-2 text-[11px] text-zinc-500">
          <span className="font-semibold text-zinc-800">
            {getPatternDisplayName(winPattern)}
          </span>
          <span className="font-mono tabular-nums">
            {winPattern === 'line'
              ? 'Any 5'
              : winPattern === 'custom'
              ? `${customPatternCoords.length} sq`
              : `${activeSet.size} sq`}
          </span>
        </div>

        <div className="grid grid-cols-5 gap-1 mb-1">
          {BINGO_LETTERS.map((letter) => (
            <div
              key={letter}
              className={`${
                isSmall ? 'h-5 text-[10px]' : 'h-6 text-xs'
              } rounded bg-[#0F5132] text-[#FDFCF8] font-display font-bold flex items-center justify-center select-none`}
            >
              {letter}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-5 gap-1">
          {SAMPLE_NUMBERS.map((rowVals, r) =>
            rowVals.map((val, c) => {
              const coord = `${r}-${c}`;
              const isSelected = activeSet.has(coord);
              const isFree = r === 2 && c === 2;

              if (interactive) {
                return (
                  <button
                    key={coord}
                    type="button"
                    onClick={() => handleCellToggle(coord)}
                    aria-pressed={isSelected}
                    aria-label={`Row ${r + 1} Column ${BINGO_LETTERS[c]}${
                      isFree ? ' Free' : ''
                    }${isSelected ? ', selected' : ''}`}
                    className={`aspect-square rounded border flex items-center justify-center select-none transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0F5132] ${
                      isSelected
                        ? 'bg-[#B91C1C] border-[#991B1B] text-white'
                        : 'bg-white border-zinc-200 text-zinc-500 hover:bg-zinc-100'
                    }`}
                  >
                    {isFree ? (
                      <Star
                        className={`${isSmall ? 'w-3 h-3' : 'w-3.5 h-3.5'} ${
                          isSelected ? 'fill-white text-white' : 'text-[#0F5132]'
                        }`}
                        aria-hidden="true"
                      />
                    ) : (
                      <span
                        className={`font-mono font-bold tabular-nums ${
                          isSmall ? 'text-[10px]' : 'text-xs'
                        }`}
                      >
                        {val}
                      </span>
                    )}
                  </button>
                );
              }

              return (
                <div
                  key={coord}
                  className={`aspect-square rounded border flex items-center justify-center select-none ${
                    isSelected
                      ? 'bg-[#B91C1C] border-[#991B1B] text-white'
                      : 'bg-white border-zinc-200 text-zinc-400'
                  }`}
                >
                  {isFree ? (
                    <Star
                      className={`${isSmall ? 'w-2.5 h-2.5' : 'w-3 h-3'} ${
                        isSelected ? 'fill-white text-white' : 'text-[#0F5132]'
                      }`}
                      aria-hidden="true"
                    />
                  ) : (
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        isSmall ? 'text-[9px]' : 'text-[11px]'
                      }`}
                    >
                      {val}
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {interactive && (
        <p className="text-xs text-zinc-500">
          {winPattern === 'line'
            ? 'Any row, column, or diagonal wins. Click squares on the sample card to draw a custom pattern.'
            : winPattern === 'custom' && customPatternCoords.length === 0
            ? 'Select at least 1 square on the sample card.'
            : 'Click any square on the sample card to customize the winning pattern.'}
        </p>
      )}
    </div>
  );
}
