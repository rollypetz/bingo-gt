import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  BingoCardData,
  WinPattern,
  WinResult,
  checkCardWin,
  formatElapsedSeconds,
  getLetterForNumber,
  getPatternDisplayName,
} from '../utils/bingoEngine';
import { BingoBall } from './BingoBall';
import { BingoCard } from './BingoCard';
import { SamplePatternCard } from './SamplePatternCard';

export interface PlayerWinSummary {
  playerId: string;
  playerName: string;
  cardId: string;
  cardNumber: number;
  patternLabel: string;
  winningCoords: string[];
}

export interface PlayerRoomState {
  roomCode: string;
  status: 'PLAYING' | 'PAUSED' | 'GAME_OVER';
  winPattern: WinPattern;
  customPatternCoords: string[];
  autoDaub: boolean;
  playerId: string;
  playerName: string;
  calledNumbers: number[];
  elapsedSeconds: number;
  cards: BingoCardData[];
  winResult: PlayerWinSummary | null;
}

interface PlayerViewProps {
  state: PlayerRoomState;
  feedbackMessage: string | null;
  shakingCellKey: string | null;
  onCellClick: (cardId: string, row: number, col: number) => void;
  onClaimBingo: () => void;
}

export function PlayerView({
  state,
  feedbackMessage,
  shakingCellKey,
  onCellClick,
  onClaimBingo,
}: PlayerViewProps) {
  const [dismissedWinRoundKey, setDismissedWinRoundKey] = useState<string | null>(null);

  const calledSet = useMemo(() => new Set(state.calledNumbers), [state.calledNumbers]);
  const lastCalled =
    state.calledNumbers.length > 0
      ? state.calledNumbers[state.calledNumbers.length - 1]
      : null;

  const readyWin = useMemo<WinResult | null>(() => {
    for (const card of state.cards) {
      const result = checkCardWin(
        card,
        state.winPattern,
        calledSet,
        state.customPatternCoords
      );
      if (result) return result;
    }
    return null;
  }, [state.cards, state.winPattern, state.customPatternCoords, calledSet]);

  const cardWinResult: WinResult | null = useMemo(() => {
    if (!state.winResult || state.winResult.playerId !== state.playerId) return null;
    return {
      cardId: state.winResult.cardId,
      cardNumber: state.winResult.cardNumber,
      patternLabel: state.winResult.patternLabel,
      winningCoords: new Set(state.winResult.winningCoords),
    };
  }, [state.winResult, state.playerId]);

  const winKey = state.winResult
    ? `${state.winResult.cardId}-${state.calledNumbers.length}`
    : null;
  const showWinModal = Boolean(state.winResult && winKey !== dismissedWinRoundKey);
  const didIWin = state.winResult?.playerId === state.playerId;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Compact Player Status & Latest Call Bar */}
      <section
        aria-label="Current Call and Card Status"
        className="bg-[#082B1C]/90 border border-white/15 rounded-2xl px-4 py-3.5 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg"
      >
        <div className="flex items-center gap-4 min-w-0">
          <BingoBall number={lastCalled} size="sm" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-100/75 mb-0.5">
              <span className="font-semibold text-white">{state.playerName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">Room {state.roomCode}</span>
              <span aria-hidden="true">·</span>
              <span>{getPatternDisplayName(state.winPattern)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {state.calledNumbers.length} / 75 balls
              </span>
            </div>
            <div className="font-display text-lg font-bold text-white">
              {lastCalled === null
                ? 'Waiting for Host to draw a ball'
                : `Latest Call: ${getLetterForNumber(lastCalled)} – ${lastCalled}`}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {state.autoDaub && (
            <span className="text-xs font-medium text-emerald-200/85 whitespace-nowrap">
              Auto-Daub On
            </span>
          )}
          <button
            type="button"
            disabled={state.status !== 'PLAYING'}
            onClick={onClaimBingo}
            className={`px-5 py-2.5 text-sm font-bold rounded-xl transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-45 disabled:cursor-not-allowed ${
              readyWin
                ? 'bg-[#F59E0B] text-zinc-950 hover:bg-amber-400 shadow-md'
                : 'bg-[#DC2626] text-white hover:bg-red-500'
            }`}
          >
            Call Bingo
          </button>
        </div>
      </section>

      {/* Inline Feedback */}
      {feedbackMessage && (
        <div
          role="status"
          aria-live="polite"
          className="text-xs font-medium text-amber-200 bg-amber-950/70 border border-amber-400/35 rounded-xl px-4 py-2.5"
        >
          {feedbackMessage}
        </div>
      )}

      {/* Paused Banner */}
      {state.status === 'PAUSED' && (
        <div className="bg-[#082B1C] border border-amber-400/40 rounded-2xl p-4 text-center">
          <p className="font-display text-lg font-bold text-white">Game Paused by Host</p>
          <p className="text-xs text-emerald-100/75 mt-0.5">
            Waiting for the Host to resume the round.
          </p>
        </div>
      )}

      {/* Player Cards + Read-Only Target Winning Pattern */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-9">
          <div
            className={
              state.cards.length === 1
                ? 'max-w-[460px] mx-auto w-full'
                : 'grid grid-cols-1 md:grid-cols-2 gap-5'
            }
          >
            {state.cards.map((card) => (
              <BingoCard
                key={card.id}
                card={card}
                calledSet={calledSet}
                lastCalled={lastCalled}
                pattern={state.winPattern}
                customPatternCoords={state.customPatternCoords}
                winResult={cardWinResult}
                shakingCellKey={shakingCellKey}
                compact={state.cards.length > 1}
                onCellClick={onCellClick}
              />
            ))}
          </div>
        </div>

        <aside className="lg:col-span-3">
          <div className="bg-[#082B1C]/90 border border-white/15 rounded-2xl p-4 space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-white">Target Pattern</h2>
              <p className="text-xs text-emerald-100/70">Set by Host</p>
            </div>
            <SamplePatternCard
              winPattern={state.winPattern}
              customPatternCoords={state.customPatternCoords}
              interactive={false}
              size="sm"
            />
          </div>
        </aside>
      </div>

      {/* Round Result Modal */}
      {showWinModal && state.winResult && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="player-win-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
        >
          <div className="bg-[#FDFCF8] text-zinc-900 rounded-2xl border border-black/15 shadow-2xl max-w-md w-full p-6 sm:p-7">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <p className="text-xs font-semibold text-[#B45309] uppercase tracking-wider mb-1">
                  Round Complete
                </p>
                <h2 id="player-win-title" className="font-display text-3xl font-bold text-zinc-900">
                  {didIWin ? 'You Got Bingo!' : `${state.winResult.playerName} Won!`}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Inspect cards"
                onClick={() => setDismissedWinRoundKey(winKey)}
                className="p-2 text-zinc-500 hover:text-zinc-900 rounded-lg hover:bg-zinc-100 cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <p className="text-sm text-zinc-700 mb-6">
              {didIWin ? 'Your ' : `${state.winResult.playerName}'s `}Card{' '}
              {String(state.winResult.cardNumber).padStart(2, '0')} completed{' '}
              <span className="font-semibold text-zinc-900">{state.winResult.patternLabel}</span>{' '}
              in {state.calledNumbers.length} balls ({formatElapsedSeconds(state.elapsedSeconds)}).
            </p>

            <div className="flex items-center justify-between gap-4 pt-4 border-t border-zinc-200">
              <span className="text-xs text-zinc-500">
                Waiting for Host to deal the next round.
              </span>
              <button
                type="button"
                onClick={() => setDismissedWinRoundKey(winKey)}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#0F5132] hover:bg-[#0B3B26] rounded-xl whitespace-nowrap cursor-pointer"
              >
                View Cards
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
