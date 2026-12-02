import { BingoLetter, getLetterForNumber } from '../utils/bingoEngine';

interface BingoBallProps {
  number: number | null;
  size?: 'sm' | 'lg';
}

const LETTER_STYLES: Record<
  BingoLetter,
  { ring: string; badgeText: string }
> = {
  B: {
    ring: 'bg-[#1D4ED8] border-[#1E40AF]',
    badgeText: 'text-[#1D4ED8]',
  },
  I: {
    ring: 'bg-[#DC2626] border-[#B91C1C]',
    badgeText: 'text-[#DC2626]',
  },
  N: {
    ring: 'bg-[#334155] border-[#1E293B]',
    badgeText: 'text-[#334155]',
  },
  G: {
    ring: 'bg-[#15803D] border-[#166534]',
    badgeText: 'text-[#15803D]',
  },
  O: {
    ring: 'bg-[#D97706] border-[#B45309]',
    badgeText: 'text-[#B45309]',
  },
};

export function BingoBall({ number, size = 'lg' }: BingoBallProps) {
  if (number === null) {
    return (
      <div
        className={
          size === 'lg'
            ? 'w-24 h-24 rounded-full border-2 border-dashed border-white/25 bg-black/20 flex flex-col items-center justify-center text-white/60 select-none'
            : 'w-11 h-11 rounded-full border border-dashed border-white/20 bg-black/15 flex items-center justify-center text-white/40 text-xs select-none'
        }
        aria-label="No ball drawn yet"
      >
        <span className="font-mono text-xs tracking-wide">--</span>
      </div>
    );
  }

  const letter = getLetterForNumber(number);
  const style = LETTER_STYLES[letter];

  if (size === 'sm') {
    return (
      <div
        key={number}
        className={`w-11 h-11 rounded-full ${style.ring} border-2 p-1 shadow-sm flex items-center justify-center animate-ball-drop shrink-0 select-none`}
        aria-label={`${letter} ${number}`}
      >
        <div className="w-full h-full rounded-full bg-[#FDFCF8] flex flex-col items-center justify-center leading-none">
          <span className={`text-[9px] font-bold tracking-wider ${style.badgeText}`}>
            {letter}
          </span>
          <span className="font-mono text-xs font-bold text-zinc-900 tabular-nums">
            {number}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      key={number}
      className={`w-24 h-24 rounded-full ${style.ring} border-[3px] p-2 shadow-lg flex items-center justify-center animate-ball-drop shrink-0 select-none`}
      aria-live="polite"
      aria-label={`Current ball ${letter} ${number}`}
    >
      <div className="w-full h-full rounded-full bg-[#FDFCF8] shadow-inner flex flex-col items-center justify-center leading-none">
        <span className={`text-xs font-bold tracking-widest mb-0.5 ${style.badgeText}`}>
          {letter}
        </span>
        <span className="font-mono text-3xl font-bold text-zinc-900 tabular-nums">
          {number}
        </span>
      </div>
    </div>
  );
}
