import { BINGO_LETTERS, COLUMN_RANGES } from '../utils/bingoEngine';

interface MasterCallBoardProps {
  calledNumbers: number[];
  calledSet: Set<number>;
  lastCalled: number | null;
}

export function MasterCallBoard({
  calledNumbers,
  calledSet,
  lastCalled,
}: MasterCallBoardProps) {
  return (
    <section
      aria-label="Master Call Board"
      className="bg-[#082B1C]/90 border border-white/15 rounded-2xl p-4 text-white"
    >
      <div className="flex items-baseline justify-between gap-4 mb-3">
        <h2 className="text-sm font-semibold text-white">Caller Board</h2>
        <span className="text-xs font-mono text-emerald-200/80 tabular-nums">
          {calledNumbers.length} / 75 called
        </span>
      </div>

      <div className="space-y-1.5">
        {BINGO_LETTERS.map((letter) => {
          const [min, max] = COLUMN_RANGES[letter];
          const nums: number[] = [];
          for (let n = min; n <= max; n++) {
            nums.push(n);
          }

          return (
            <div key={letter} className="flex items-center gap-2">
              <span className="w-6 text-xs font-display font-bold text-amber-300 text-center shrink-0">
                {letter}
              </span>
              <div className="grid grid-cols-5 sm:grid-cols-15 gap-1 flex-1">
                {nums.map((num) => {
                  const isCalled = calledSet.has(num);
                  const isCurrent = num === lastCalled;

                  return (
                    <div
                      key={num}
                      className={`h-6 rounded text-[11px] font-mono tabular-nums flex items-center justify-center select-none transition-colors duration-150 ${
                        isCurrent
                          ? 'bg-[#F59E0B] text-zinc-950 font-bold ring-1 ring-amber-200'
                          : isCalled
                          ? 'bg-emerald-500/30 text-white font-semibold border border-emerald-400/35'
                          : 'bg-white/5 text-white/35'
                      }`}
                    >
                      {num}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
